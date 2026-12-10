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

export default defineConfig({
  base: "./",
  plugins: [mermaidClusters],
  define: { "process.env.IS_PREACT": "false" },
  build: { target: "es2023", reportCompressedSize: false },
});
