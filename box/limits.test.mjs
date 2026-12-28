// node --test box/limits.test.mjs - a boxed step has the memory, processors and processes its task declares, and no more
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CGROUPS, GROUP, cleared, grouped, limitFault, swapHeld } from "./limits.mjs";
import { walled } from "./walls.fixture.mjs";
import { runEntry as started } from "./box.mjs";
import { scratch } from "./scratch.mjs";
import { BOX } from "./tiers.mjs";

const runEntry = walled(started);

const RUNTIME = ["/usr", "/bin", "/sbin", "/lib", "/lib32", "/lib64", "/etc"], ROOMY = { memoryMb: 1024, cpus: 2, processes: 128, diskMb: 100, printKb: 100 };
const groups = () => readdirSync(CGROUPS).filter((name) => name.startsWith(GROUP));
const step = (run, limits, extra = {}) => runEntry(scratch("ev-"), ["PATH", "HOME"], [], { runtime: RUNTIME, measure: true, ...extra })({ run, outputs: [], reads: [], limits }, { timeoutMs: 30000 });
const python = (code) => ["python3", "-c", code];

test("a step that takes more memory than its task declares is ended and named, the same step with room runs through, and the two do not touch each other", { skip: BOX }, async () => {
  const hungry = python("x = bytearray(200 * 1024 * 1024); print(len(x))");
  const [small, roomy] = await Promise.all([step(hungry, { ...ROOMY, memoryMb: 64 }), step(hungry, ROOMY)]);
  assert.equal(roomy.code, 0); assert.equal(roomy.over, undefined);
  assert.notEqual(small.code, 0); assert.equal(small.over, "it went over its memory limit of 64 MB and was ended");
});

test("a step cannot start more processes than its task declares", { skip: BOX }, async () => {
  // counts the threads it could start: each is a process to the kernel
  const many = python("import threading, time\nn = 0\ntry:\n  for _ in range(60): threading.Thread(target=time.sleep, args=(1,), daemon=True).start(); n += 1\nexcept RuntimeError: pass\nraise SystemExit(0 if n == 60 else 9)");
  const [few, roomy] = await Promise.all([step(many, { ...ROOMY, processes: 20 }), step(many, ROOMY)]);
  assert.equal(roomy.code, 0); assert.equal(few.code, 9);
});

test("a step gets no more of the processors than its task declares, and its cost is still measured", { skip: BOX }, async () => {
  const busy = python("x = 0\nfor i in range(6_000_000): x += i");
  const quarter = await step(busy, { ...ROOMY, cpus: 0.25 }), whole = await step(busy, ROOMY);
  const share = (one) => one.cost.cpuMs / one.cost.wallMs;
  assert.ok(share(quarter) < 0.35, `a quarter of one processor: ${JSON.stringify(quarter.cost)}`); assert.ok(share(whole) > 0.5, `room for more: ${JSON.stringify(whole.cost)}`);
});

test("no group stays behind, and one that a killed worker left is ended and cleared, never one whose worker lives", { skip: BOX }, async () => {
  await step(["true"], ROOMY);
  assert.deepEqual(groups().filter((name) => name.startsWith(`${GROUP}${process.pid}-`)), []);
  const gone = spawnSync("true").pid, left = join(CGROUPS, `${GROUP}${gone}-left`), mine = join(CGROUPS, `${GROUP}${process.pid}-mine`);
  mkdirSync(left); mkdirSync(mine);
  const orphan = spawn("sleep", ["60"], { stdio: "ignore" }), ended = new Promise((done) => orphan.on("exit", (code, signal) => done(signal)));
  try {
    writeFileSync(join(left, "cgroup.procs"), String(orphan.pid));
    await cleared();
    assert.equal(await ended, "SIGKILL"); assert.equal(existsSync(left), false); assert.equal(existsSync(mine), true);
  } finally { orphan.kill("SIGKILL"); rmdirSync(mine); if (existsSync(left)) rmdirSync(left); }
});

test("a boxed step without limits, or on a computer where they cannot be set, is refused and never run", { skip: BOX }, async () => {
  const marker = join(scratch("ran-"), "ran"), run = ["touch", marker];
  assert.match((await step(run, undefined)).refused, /declares no limits/);
  assert.match((await step(run, ROOMY, { cgroups: "/no/such/place" })).refused, /limits cannot be set here \(ENOENT\)/);
  assert.equal(existsSync(marker), false);
});

test("limits are numbers in sensible bounds, all three of them, and nothing else", () => {
  assert.equal(limitFault(ROOMY), null);
  for (const bad of [undefined, {}, { ...ROOMY, memoryMb: 0 }, { ...ROOMY, memoryMb: "64" }, { ...ROOMY, cpus: 0 }, { ...ROOMY, cpus: 65 }, { ...ROOMY, processes: 1.5 }, { ...ROOMY, processes: 5000 }, { ...ROOMY, swap: 1 }, { memoryMb: 64, cpus: 1 }]) assert.notEqual(limitFault(bad), null, JSON.stringify(bad));
});

// /proc/swaps: its heading, and a line per active swap
const SWAPS = { none: "Filename\t\t\t\tType\t\tSize\t\tUsed\t\tPriority\n", on: "Filename\t\t\t\tType\t\tSize\t\tUsed\t\tPriority\n/var/swap                               file\t\t102396\t\t0\t\t-2\n" };
const swaps = (text) => { const file = join(scratch("swaps-"), "swaps"); if (text !== null) writeFileSync(file, text); return file; };

test("a step's swap: none where the kernel bounds it; where it cannot, memory.max alone while no swap is active, and refused while one is or nobody can say", () => {
  assert.deepEqual(swapHeld({ offered: true, swaps: swaps(SWAPS.on) }), { set: true, says: "the kernel bounds a step's swap (memory.swap.max): a step gets none" });
  const none = swaps(SWAPS.none), on = swaps(SWAPS.on), lost = swaps(null);
  assert.deepEqual(swapHeld({ offered: false, swaps: none }), { set: false, says: `the kernel offers no memory.swap.max and no swap is active (${none}): memory.max alone holds a step` });
  assert.deepEqual(swapHeld({ offered: false, swaps: on }), { refused: `swap is active (${on}: 1 of them) and the kernel offers no memory.swap.max, so a step's memory could go to swap past its limit: turn swap off, or boot a kernel with swap accounting (INSTALL.md)` });
  assert.deepEqual(swapHeld({ offered: false, swaps: lost }), { refused: `${lost} cannot be read (ENOENT), so nobody can say that no swap is active, and the kernel offers no memory.swap.max` });
});

test("a group where the kernel offers no memory.swap.max: without swap it holds memory.max alone, with swap it is refused, named, and removed again", () => {
  const tree = scratch("tree-"), limits = { memoryMb: 64, cpus: 0.5, processes: 16, diskMb: 1, printKb: 1 }, made = () => readdirSync(tree).filter((name) => name.startsWith(GROUP));
  grouped(limits, tree, { swaps: swaps(SWAPS.none) });
  const [one] = made(); assert.equal(readFileSync(join(tree, one, "memory.max"), "utf8"), String(64 * 1024 * 1024));
  assert.equal(existsSync(join(tree, one, "memory.swap.max")), false, "nothing written where the kernel offers no such file");
  assert.throws(() => grouped(limits, tree, { swaps: swaps(SWAPS.on) }), /^Error: swap is active \(.+: 1 of them\) and the kernel offers no memory\.swap\.max/);
  assert.deepEqual(made(), [one], "the refused group is removed again");
});
