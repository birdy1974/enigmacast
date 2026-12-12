import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { spawn } from "node:child_process";

const projectRoot = process.cwd();
const standaloneRoot = resolve(projectRoot, ".next/standalone");
for (const [source, destination] of [
  [resolve(projectRoot, ".next/static"), resolve(standaloneRoot, ".next/static")],
  [resolve(projectRoot, "public"), resolve(standaloneRoot, "public")],
]) {
  if (!existsSync(source)) continue;
  mkdirSync(dirname(destination), { recursive: true });
  cpSync(source, destination, { recursive: true, force: true });
}

const server = spawn(process.execPath, ["server.js"], {
  cwd: standaloneRoot,
  stdio: "inherit",
  env: { ...process.env, HOSTNAME: "0.0.0.0", PORT: process.env.PORT || "3333" },
});
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => server.kill(signal));
server.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
