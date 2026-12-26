import { spawn } from "node:child_process";
import path from "node:path";

const args = process.argv.slice(2);
const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");

const existingOpts = process.env.NODE_OPTIONS || "";
const dnsFlag = "--dns-result-order=ipv4first";
const nodeOptions = existingOpts.includes(dnsFlag)
  ? existingOpts
  : `${existingOpts} ${dnsFlag}`.trim();

const child = spawn(process.execPath, [nextBin, ...args], {
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_OPTIONS: nodeOptions,
  },
});

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
