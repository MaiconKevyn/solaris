import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { t } from "../desktop/i18n.mjs";
import Preview, { resolveLink } from "./Preview";

function waitForEmbeds(host) {
  return new Promise((resolve, reject) => {
    const observer = new MutationObserver(check);
    const timer = setTimeout(() => {
      observer.disconnect();
      reject(
        new Error(t("Ainda há anexos carregando. Tente exportar novamente.")),
      );
    }, 30000);
    function check() {
      if (
        host.querySelector(
          ".diagram:not(:has(> div > svg, [role=alert])), [data-embed-loading]",
        )
      )
        return;
      observer.disconnect();
      clearTimeout(timer);
      resolve();
    }
    observer.observe(host, {
      childList: true,
      subtree: true,
      attributes: true,
    });
    check();
  });
}

function relativeUrl(target, exportName) {
  const base = exportName.split("/").slice(0, -1),
    parts = target.split("/");
  while (base.length && base[0] === parts[0]) {
    base.shift();
    parts.shift();
  }
  return "../".repeat(base.length) + parts.map(encodeURIComponent).join("/");
}

// The live reading pane can be absent or one deferred update behind the draft.
export async function renderNoteExport({
  body,
  name,
  entries,
  vault,
  exportName,
  format = {},
}) {
  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;top:0;left:-20000px;width:800px;pointer-events:none";
  host.inert = true;
  document.body.append(host);
  const root = createRoot(host);
  try {
    flushSync(() =>
      root.render(
        <Preview
          text={body}
          file={name}
          entries={entries}
          vault={vault}
          dark={false}
          {...format}
        />,
      ),
    );
    await waitForEmbeds(host);
    const copy = host.querySelector("article").cloneNode(true);
    copy
      .querySelectorAll("button,.code-box-head,.diagram figcaption")
      .forEach((el) => el.remove());
    for (const box of copy.querySelectorAll('input[type="checkbox"]')) {
      box.toggleAttribute("checked", box.checked);
      box.disabled = true;
    }
    for (const img of copy.querySelectorAll("img[data-local-image]")) {
      const data = await window.solaris.image(vault, img.dataset.localImage);
      if (!data) {
        img.replaceWith(img.alt);
        continue;
      }
      img.removeAttribute("loading");
      img.removeAttribute("data-local-image");
      img.src = data;
      await img.decode();
    }
    for (const anchor of copy.querySelectorAll("a[href]")) {
      const raw = anchor.getAttribute("href");
      const resolved = resolveLink(raw, name, entries);
      if (!resolved) continue;
      const fragment = raw.startsWith("./__wiki__/")
        ? decodeURIComponent(raw)
        : raw;
      anchor.setAttribute(
        "href",
        relativeUrl(resolved, exportName || name) +
          (fragment.match(/#.*$/)?.[0] || ""),
      );
    }
    return copy.outerHTML;
  } finally {
    root.unmount();
    host.remove();
  }
}
