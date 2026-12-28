// node box/example.mjs FOLDER COMMAND... - one command in the closed box: of your files it reads FOLDER/in/ and writes FOLDER/out/ only.
import { existsSync } from "node:fs";
import { runEntry } from "./box.mjs";

const [folder, ...command] = process.argv.slice(2);
const wrong = !command.length ? "usage: node box/example.mjs FOLDER COMMAND..." : existsSync(folder) ? null : `${folder}: no such folder`;
if (wrong) { console.error(wrong); process.exit(1); }
const run = runEntry(null, ["PATH"], [], { home: folder, runtime: ["/usr", "/bin", "/sbin", "/lib", "/lib64"] });
const result = await run({
  run: command,
  reads: ["in/"],
  outputs: ["out/"],
  limits: { memoryMb: 256, cpus: 1, processes: 32, diskMb: 50, printKb: 64 },
  wall: { room: "closed", lighterBecause: "gVisor, the stronger wall, is not installed here" },
}, { timeoutMs: 10_000 });
console.dir(result, { depth: 3 });   // code, or why it did not run (refused) or was ended (over, timedOut); notPlain: links and pipes it left
process.exitCode = result.refused || result.over ? 1 : result.code ?? 1;
