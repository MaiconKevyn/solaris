import { packager } from "@electron/packager";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

if (process.platform !== "darwin")
  throw new Error("Execute o empacotamento no macOS.");
const stage = await mkdtemp(path.join(tmpdir(), "solaris-package-"));
try {
  const { name, main, version, productName } = JSON.parse(
    await readFile("package.json", "utf8"),
  );
  const electron = JSON.parse(
    await readFile("node_modules/electron/package.json", "utf8"),
  );
  await cp("desktop", path.join(stage, "desktop"), { recursive: true });
  // Bundle desktop dependencies without shipping node_modules.
  const { rolldown } = await import("rolldown");
  for (const input of ["desktop/markdown.mjs", "desktop/linkPreview.mjs"]) {
    const bundle = await rolldown({ input, platform: "node" });
    await bundle.write({ file: path.join(stage, input), format: "es" });
    await bundle.close();
  }
  await cp("dist", path.join(stage, "dist"), { recursive: true });
  await writeFile(
    path.join(stage, "package.json"),
    JSON.stringify({ name, version, main, productName }),
  );
  const [folder] = await packager({
    dir: stage,
    name: productName,
    platform: "darwin",
    arch: process.arch,
    electronVersion: electron.version,
    out: "release",
    overwrite: true,
    asar: true,
    prune: false,
    icon: path.resolve("build/icon.icns"),
    appBundleId: "com.maiconkevyn.solaris",
    appCategoryType: "public.app-category.productivity",
  });
  const bundle = path.join(folder, "Solaris.app");
  if (process.env.SOLARIS_TECTONIC) {
    await cp(process.env.SOLARIS_TECTONIC, path.join(bundle, "Contents/Resources/tectonic"), { dereference: true });
  }
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", bundle], {
    stdio: "inherit",
  });
  console.log(bundle);
} finally {
  await rm(stage, { recursive: true, force: true });
}
