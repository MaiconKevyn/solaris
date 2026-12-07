import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  define: { "process.env.IS_PREACT": "false" },
  build: { target: "es2023", reportCompressedSize: false },
});
