import { extractFile, uncache } from "@electron/asar";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, rmdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import semver from "semver";

const executable = app => join(app, "Contents/MacOS/Solaris");
const resource = (app, file) => join(app, "Contents/Resources", file);
const archive = app => resource(app, "app.asar");
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: "utf8" }).trim();

function inspect(app) {
  if (!lstatSync(app).isDirectory()) throw new Error(`Pacote inválido: ${app}`);
  const plist = key => run("plutil", "-extract", key, "raw", join(app, "Contents/Info.plist"));
  if (plist("CFBundleIdentifier") !== "com.maiconkevyn.solaris" ||
      plist("CFBundleExecutable") !== "Solaris") throw new Error(`Não é o Solaris: ${app}`);
  uncache(archive(app));
  const pkg = JSON.parse(extractFile(archive(app), "package.json"));
  if (pkg.name !== "solaris-notes" || !semver.valid(pkg.version) ||
      pkg.version !== plist("CFBundleShortVersionString"))
    throw new Error(`Versão interna divergente: ${app}`);
  return pkg.version;
}

function verify(app, version) {
  run("codesign", "--verify", "--deep", "--strict", app);
  if (inspect(app) !== version) throw new Error(`Esperava Solaris ${version} em ${app}`);
}

function running(app) {
  return run("ps", "-axo", "comm=").split("\n").some(line => line.trim() === executable(app));
}

async function quit(app) {
  if (!running(app)) return;
  run("osascript", "-e", "on run argv", "-e", "set appPath to item 1 of argv",
    "-e", "tell application appPath to quit", "-e", "end run", app);
  for (let i = 0; i < 80; i++) {
    if (!running(app)) return;
    await wait(250);
  }
  throw new Error("O Solaris não fechou normalmente. Confira se há alterações pendentes.");
}

async function launch(app) {
  run("open", app);
  for (let i = 0; i < 40 && !running(app); i++) await wait(250);
  await wait(2500);
  if (!running(app)) throw new Error(`O Solaris não permaneceu aberto: ${app}`);
  console.log("Em execução:", executable(app));
}

async function smokeTest(app) {
  const { withApp } = await import("../tests/app-fixture.mjs");
  process.env.SOLARIS_BINARY = executable(app);
  await withApp(async c => {
    await c.write("Teste.md", "# Solaris");
    await c.launch();
    await c.open("Teste.md");
  });
}

// Keep the previous bundle until both the isolated check and the normal launch succeed.
export async function install(source, target, version, ops) {
  const work = join(dirname(target), ".solaris-install.noindex");
  const next = join(work, "Solaris.app");
  const previous = join(work, "previous");
  mkdirSync(work, { mode: 0o700 }); // Exclusive. Never overwrite an interrupted update.
  try {
    ops.verify(source, version);
    if (realpathSync(dirname(source)) === realpathSync(dirname(target)))
      throw new Error("A origem do pacote e a instalação precisam ser distintas.");
    const original = lstatSync(source);
    const updating = existsSync(target);
    if (updating && semver.gt(ops.inspect(target), version))
      throw new Error("A versão instalada é mais recente que o pacote.");
    if (updating && existsSync(resource(target, "tectonic")) && !existsSync(resource(source, "tectonic")))
      throw new Error("Gere o pacote com SOLARIS_TECTONIC para preservar o compilador instalado.");
    ops.copy(source, next);
    ops.verify(next, version);
    if (updating) {
      await ops.quit(target);
      renameSync(target, previous);
    }
    try {
      renameSync(next, target);
      ops.verify(target, version);
      ops.compare(source, target);
      await ops.smokeTest(target);
      await ops.launch(target);
    } catch (error) {
      if (!existsSync(next)) {
        await ops.quit(target);
        renameSync(target, next);
      }
      if (updating) {
        renameSync(previous, target);
        await ops.launch(target);
      }
      throw error;
    }
    // Cleanup failures must never roll back an already verified, running application.
    if (updating) rmSync(previous, { recursive: true });
    const current = lstatSync(source);
    if (current.ino !== original.ino || current.dev !== original.dev)
      throw new Error("O pacote mudou durante a instalação. Nova compilação preservada.");
    ops.compare(source, target);
    rmSync(source, { recursive: true });
  } finally {
    if (existsSync(previous)) {
      console.error("Instalação anterior preservada em", previous);
    } else {
      rmSync(next, { recursive: true, force: true });
      rmdirSync(work);
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.platform !== "darwin") throw new Error("Execute a instalação no macOS.");
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  const source = join(process.cwd(), "release", `Solaris-darwin-${process.arch}`, "Solaris.app");
  const target = join(homedir(), "Applications/Solaris.app");
  mkdirSync(dirname(target), { recursive: true });
  if (running(source)) throw new Error("Encerre o teste do pacote antes de instalar.");
  await install(source, target, version, {
    inspect, verify, quit, smokeTest, launch,
    copy: (from, to) => run("ditto", from, to),
    compare: (from, to) => run("cmp", archive(from), archive(to)),
  });
  console.log(`Solaris ${version} instalado e verificado. Cópias temporárias removidas.`);
}
