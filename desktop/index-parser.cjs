const { Worker } = require("node:worker_threads");
const path = require("node:path");

// One bounded queue per vault. The index has at most ten reads in flight.
// Tiny text-only notes require no Markdown parsing and stay local.
class IndexParser {
  constructor(local) {
    this.local = local;
    this.requests = new Map();
    this.next = 0;
    this.processed = 0;
  }

  parse(entry, content) {
    if (this.stopped) throw Error("Index stopped");
    const plain = entry.kind === "latex" || (entry.kind === "note" && !content.includes("["));
    if (this.unavailable || (plain && content.length < 128 * 1024))
      return this.local(entry, content);
    if (!this.worker) {
      try {
        this.start();
      } catch {
        this.unavailable = true;
        return this.local(entry, content);
      }
    }
    this.worker.ref();
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      this.requests.set(id, { resolve, reject });
      try {
        this.worker.postMessage({ id, kind: entry.kind, content });
      } catch (err) {
        this.requests.delete(id);
        reject(err);
      }
    }).catch(error => {
      if (!this.unavailable || this.stopped) throw error;
      return this.local(entry, content);
    });
  }

  start() {
    const worker = new Worker(path.join(__dirname, "index-worker.cjs"));
    this.worker = worker;
    worker.on("message", ({ id, fields, invalid }) => {
      const request = this.requests.get(id);
      if (!request) return;
      this.requests.delete(id);
      if (!this.requests.size) worker.unref();
      this.processed++;
      if (invalid) request.reject(Error("Invalid document"));
      else request.resolve(fields);
    });
    const failed = () => {
      if (worker !== this.worker) return;
      this.unavailable = true;
      this.cancel();
    };
    worker.once("error", failed);
    worker.once("exit", failed);
  }

  cancel() {
    const worker = this.worker;
    this.worker = null;
    worker?.terminate();
    for (const request of this.requests.values()) request.reject(Error("Index stopped"));
    this.requests.clear();
  }

  stop() {
    this.stopped = true;
    this.cancel();
  }
}
module.exports = { IndexParser };
