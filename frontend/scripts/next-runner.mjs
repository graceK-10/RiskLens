import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const cwd = process.cwd();
const wasmDir = path.join(cwd, "node_modules", "@next", "swc-wasm-nodejs");
const nextBin = path.join(cwd, "node_modules", "next", "dist", "bin", "next");

const env = { ...process.env };
if (fs.existsSync(path.join(wasmDir, "wasm.js"))) {
  env.NEXT_TEST_WASM = "1";
  env.NEXT_TEST_WASM_DIR = wasmDir;
}

const child = spawn(process.execPath, [nextBin, ...process.argv.slice(2)], {
  stdio: "inherit",
  env,
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
