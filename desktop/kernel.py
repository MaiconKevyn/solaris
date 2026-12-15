"""One private Jupyter kernel per notebook. JSON lines over the parent pipes."""
import json
import os
import queue
import subprocess
import sys
import tempfile
import threading
import time

from jupyter_client import KernelManager
from jupyter_client.kernelspec import KernelSpec, KernelSpecManager

requests = queue.Queue()
interrupt = threading.Event()
closing = threading.Event()
LIMIT = 8 * 1024 * 1024


class PythonOnly(KernelSpecManager):
    def get_kernel_spec(self, kernel_name):
        return KernelSpec(
            argv=[sys.executable, "-I", "-B", "-m", "ipykernel_launcher", "-f", "{connection_file}"],
            language="python", display_name="Python 3",
        )


def read_requests():
    try:
        for line in sys.stdin:
            msg = json.loads(line)
            if "code" in msg:
                requests.put(msg["code"])
            elif msg.get("interrupt"):
                interrupt.set()
    finally:
        closing.set()
        requests.put(None)


def execute(manager, client, code):
    outputs, displays = [], {}
    size = count = 0
    truncated = clear = False
    last_preview = 0
    request = client.execute(code, allow_stdin=False, stop_on_error=True)
    while not closing.is_set():
        if interrupt.is_set():
            interrupt.clear()
            manager.interrupt_kernel()
        try:
            msg = client.get_iopub_msg(timeout=0.2)
        except queue.Empty:
            if not manager.is_alive():
                raise RuntimeError("Python kernel stopped")
            continue
        if msg["parent_header"].get("msg_id") != request:
            continue
        kind, content = msg["msg_type"], msg["content"]
        if kind == "status" and content["execution_state"] == "idle":
            break
        if kind == "execute_input":
            count = content["execution_count"]
        if kind == "clear_output":
            clear = content.get("wait", False)
            if not clear:
                outputs.clear()
                displays.clear()
            continue
        if kind not in ("stream", "error", "execute_result", "display_data", "update_display_data"):
            continue
        if clear:
            outputs.clear()
            displays.clear()
            clear = False
        if truncated:
            continue
        display_id = content.get("transient", {}).get("display_id")
        data = {key: content[key] for key in (
            "name", "text", "ename", "evalue", "traceback", "data", "metadata", "execution_count"
        ) if key in content}
        size += len(json.dumps(data, ensure_ascii=False).encode()) + 32
        if size > LIMIT or len(outputs) >= 2000:
            truncated = True
            outputs.append(dict(output_type="stream", name="stderr", text="[Solaris: output limit reached]"))
        elif kind == "update_display_data":
            for index in displays.get(display_id, []):
                outputs[index].update(data)
        elif kind == "stream" and outputs and outputs[-1].get("name") == data["name"]:
            outputs[-1]["text"] += data["text"]
        else:
            if display_id:
                displays.setdefault(display_id, []).append(len(outputs))
            outputs.append(dict(output_type=kind, **data))
        # Preview recent stdout while a long cell runs. Persist only final outputs.
        if kind == "stream" and not truncated and time.monotonic() - last_preview > 0.2:
            last_preview = time.monotonic()
            print(json.dumps({"progress": outputs[-1]["text"][-4096:]}), flush=True)
    if closing.is_set():
        return
    deadline = time.monotonic() + 10
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError("Missing kernel reply")
        reply = client.get_shell_msg(timeout=remaining)
        if reply["parent_header"].get("msg_id") == request:
            break
    interrupt.clear()
    return dict(outputs=outputs, execution_count=reply["content"].get("execution_count", count),
                failed=reply["content"]["status"] != "ok")


def main():
    # Short, mode-0700 directory for Darwin's Unix socket length limit.
    with tempfile.TemporaryDirectory(prefix="sol-", dir="/tmp") as private:
        manager = KernelManager(kernel_spec_manager=PythonOnly(), transport="ipc",
                                ip=private + "/k", connection_file=private + "/kernel.json")
        client = None
        try:
            manager.start_kernel(cwd=os.getcwd(), stdout=subprocess.DEVNULL, stdin=subprocess.DEVNULL)
            client = manager.client()
            client.start_channels()
            client.wait_for_ready(timeout=30)
            # Isolated Python skips the working directory. Add project modules
            # after kernel initialization, without consuming a cell number.
            root = sys.argv[1]
            folders = list(dict.fromkeys([os.getcwd(), root, os.path.join(root, "src")]))
            local = [folder for folder in folders if os.path.isdir(folder)]
            client.execute_interactive(
                f"__import__('sys').path[:0] = {local!r}",
                silent=True, store_history=False, timeout=8, allow_stdin=False,
            )
            print(json.dumps({"ready": sys.version.split()[0]}), flush=True)
            threading.Thread(target=read_requests, daemon=True).start()
            while not closing.is_set():
                code = requests.get()
                if code is None:
                    break
                result = execute(manager, client, code)
                if result:
                    print(json.dumps(result, ensure_ascii=False), flush=True)
        finally:
            if client:
                client.stop_channels()
            if manager.has_kernel:
                manager.shutdown_kernel(now=True)


if __name__ == "__main__":
    main()
