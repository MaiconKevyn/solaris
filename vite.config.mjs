import { defineConfig } from "vite";

// Mermaid 11 prefixes cluster IDs with the SVG's ID. The pinned converter
// only looks for the source ID and silently imports an image when it misses.
const mermaidClusters = {
  name: "mermaid-clusters",
  transform(code, id) {
    if (id.endsWith("/@excalidraw/mermaid-to-excalidraw/dist/parser/flowchart.js")) {
      const lookup = "containerEl.querySelector(`[id='${data.id}']`)";
      if (!code.includes(lookup)) this.error("Recheck the Mermaid cluster ID compatibility patch.");
      return code.replace(lookup, `
        containerEl.querySelector("#" + CSS.escape(data.id)) ??
        containerEl.querySelector("#" + CSS.escape(containerEl.querySelector("svg")?.id + "-" + data.id))
      `);
    }
    if (id.endsWith("/@excalidraw/mermaid-to-excalidraw/dist/converter/types/flowchart.js")) {
      // Keep the imported border out of the upstream nodes when a title needs extra width.
      const left = "const x = subGraph.x - (width - subGraph.width) / 2;";
      if (!code.includes(left)) this.error("Recheck the Mermaid cluster width compatibility patch.");
      return code.replace(left, "const x = subGraph.x;");
    }
  },
};

// Excalidraw 0.18 registers layout actions but omits execution from its public
// API. Reuse the editor's handling of groups, bound elements and undo history.
const drawingActions = {
  name: "solaris-drawing-actions",
  transform(code, id) {
    if (!/\/@excalidraw\/excalidraw\/dist\/(dev|prod)\/index\.js$/.test(id)) return;
    // Only the editor UI follows dark mode. Paint original colors in both live
    // layers, including raster images that would otherwise be pre-inverted.
    const paintState = /appState:\s*this\.state,(?=[^{}]{0,240}renderConfig:\s*\{\s*imageCache:\s*this\.imageCache,\s*isExporting:\s*(?:false|!1),\s*renderGrid:)/g;
    if (code.match(paintState)?.length !== 2)
      this.error("Recheck Excalidraw canvas theme integration.");
    code = code.replace(paintState, 'appState:{...this.state,theme:"light"},');
    const anchor = "registerAction:";
    if (code.split(anchor).length !== 2 || !code.includes("this.actionManager.registerAction("))
      this.error("Recheck the Excalidraw action API integration.");
    return code.replace(anchor, `
      runInspectorAction: (name, value) => {
        const manager = this.actionManager;
        manager.executeAction(manager.actions[name], "ui", value);
      },
      registerAction:`);
  },
};

export default defineConfig({
  base: "./",
  plugins: [mermaidClusters, drawingActions],
  define: { "process.env.IS_PREACT": "false" },
  build: { target: "es2023", reportCompressedSize: false },
});
