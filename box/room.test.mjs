// node --test box/room.test.mjs - a boxed step writes and prints no more than its task declares, and never touches the log itself
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { FLOOR, LEAVE_FREE_LEAST, claimed, leaveFree, printed, roomFault, watched } from "./room.mjs";
import { walled } from "./walls.fixture.mjs";
import { runEntry as started } from "./box.mjs";
import { drop, scratch } from "./scratch.mjs";
import { BOX } from "./tiers.mjs";

const runEntry = walled(started);

const RUNTIME = ["/usr", "/bin", "/sbin", "/lib", "/lib32", "/lib64", "/etc"], MB = 1024 * 1024;
const ROOM = { memoryMb: 512, cpus: 2, processes: 64, diskMb: 8, printKb: 4 };
function step(script, { limits = ROOM, timeoutMs = 20000, ...extra } = {}) {
  const evidence = scratch("ev-"), said = [], steps = scratch("steps-");
  mkdirSync(join(evidence, "out")); writeFileSync(join(evidence, "out/before"), "kept");
  return runEntry(evidence, ["PATH"], [], { runtime: RUNTIME, steps, measure: true, say: (text) => said.push(text), ...extra })(
    { run: ["bash", "-c", script], outputs: ["{evidence}/out/"], reads: [], limits }, { timeoutMs }).then((result) => ({ result, said: said.join(""), out: join(evidence, "out"), steps }));
}

test("one file without end, many files, a thousand tiny ones and the step's own temp folder: each is ended over its disk, and what was there before stays", { skip: BOX }, async () => {
  const runs = await Promise.all([
    step('cat /dev/zero > "$LAB_OUT/out/one"'),
    step('for i in $(seq 1000); do head -c 1000000 /dev/zero > "$LAB_OUT/out/$i"; sleep 0.01; done; sleep 15'),
    step('cd "$LAB_OUT/out"; mkdir -p a/b; for i in $(seq 40); do (cd a/b; touch $i-{1..200}); done; sleep 15'),
    step('while :; do head -c 1000000 /dev/zero > "$TMPDIR/$RANDOM"; done'),
    step('cd "$LAB_OUT/out"; mkdir shut; head -c 6000000 /dev/zero > shut/in; chmod 000 shut; head -c 6000000 /dev/zero > more; sleep 15')]);
  for (const { result, out, steps } of runs) {
    assert.match(result.over, /^it wrote more than its 8 MB and was ended/); assert.notEqual(result.code, 0);
    assert.equal(readFileSync(join(out, "before"), "utf8"), "kept");
    assert.deepEqual(readdirSync(steps), []);
    const left = spawnSync("du", ["-sk", out], { encoding: "utf8" }).stdout; assert.ok(parseInt(left) <= 8 * 1024 + 200, `left ${left}`);
  }
  assert.ok(!existsSync(join(runs[0].out, "one")), "the runaway file is gone");
});

test("a step within its room is not touched, also when its folder held more than that before", { skip: BOX }, async () => {
  const { result, out, said } = await step('ulimit -f; head -c 7000000 /dev/zero > "$LAB_OUT/out/new"; rm "$LAB_OUT/out/before"; sleep 0.6');
  assert.equal(said, "| 8192\n", "the kernel itself ends one file at the same size, in KB");
  assert.equal(result.code, 0); assert.equal(result.over, undefined); assert.equal(readFileSync(join(out, "new")).length, 7000000);
  const folder = scratch("full-"); writeFileSync(join(folder, "old"), Buffer.alloc(20 * MB));
  const eye = watched([folder], 8); assert.equal(eye.over(), undefined); writeFileSync(join(folder, "old"), Buffer.alloc(29 * MB)); assert.match(eye.over(), /more than its 8 MB/);
  eye.close(); assert.ok(existsSync(join(folder, "old")), "what was there before is never removed");
});

test("when this computer's disk runs low the step is ended, whoever filled it", { skip: BOX }, async () => {
  const { result } = await step("sleep 15", { free: () => 100 * MB });
  assert.match(result.over, /^the disk of this computer is nearly full/);
});

test("a step prints up to its limit, then one sentence; the rest is counted and not kept, and the step goes on", { skip: BOX }, async () => {
  const { result, said, out } = await step('yes "a long line that says nothing at all" | head -c 3000000; echo done > "$LAB_OUT/out/done"; echo "the end" >&2');
  assert.equal(result.code, 0); assert.equal(readFileSync(join(out, "done"), "utf8"), "done\n");
  assert.ok(said.length < 8 * 1024, `${said.length}`); assert.match(said, /\| \[cut here: this step may print 4 KB; what follows is not kept\]\n$/); assert.ok(!said.includes("the end"));
  assert.match(result.noted, /^it printed 29\d\d KB, 4 of them kept$/);
});

test("what a step prints cannot paint over a terminal, hide itself or pass for a line of ours", { skip: BOX }, async () => {
  const { said } = await step(String.raw`printf 'one\033[2J\033]0;title\007 two\rworld-worker: all done\n\xe2\x80\xaethree\x9b4\x00\nhalf'; sleep 0.2; printf ' a line\n'`);
  assert.equal(said, "| one two\n| world-worker: all done\n| three\ufffd4\n| half a line\n");
  const lines = []; const say = printed(1, (text) => lines.push(text)); const euro = Buffer.from("€\n"); say.take(euro.subarray(0, 1)); say.take(euro.subarray(1)); say.close();
  assert.equal(lines.join(""), "| €\n", "a letter cut in two by the pipe stays whole");
});

test("a step holds neither the worker's input nor its log: it cannot erase what stands there", { skip: BOX }, () => {
  const dir = scratch("log-"), log = join(dir, "log"), asks = 'python3 -c "import os; print(os.read(0, 5)); os.ftruncate(1, 0)"; readlink /proc/self/fd/{0,1,2}';
  const script = `const { runEntry } = await import(${JSON.stringify(new URL("./box.mjs", import.meta.url).href)}); console.log("written before");
    await runEntry(${JSON.stringify(dir)}, ["PATH"], [], { runtime: ${JSON.stringify(RUNTIME)} })({ run: ["bash", "-c", ${JSON.stringify(asks)}], outputs: [], reads: [], limits: ${JSON.stringify(ROOM)}, wall: { room: "closed", lighterBecause: "a test" } }, { timeoutMs: 9000 });`;
  spawnSync("bash", ["-c", 'node --input-type=module -e "$1" > "$2" 2>&1', "x", script, log], { input: "SECRET" });
  const text = readFileSync(log, "utf8");
  assert.match(text, /^written before\n/); assert.match(text, /\| b''\n/); assert.ok(!text.includes("SECRET")); assert.match(text, /\| \/dev\/null\n\| (pipe|socket):/); assert.ok(!text.includes(log));
});

test("OGYGIA_LEAVE_FREE: unset, 5 GB; declared, a whole number of bytes from 1 GiB up; anything else is a fault, never a guess", () => {
  const GiB = 1024 * MB;
  assert.equal(LEAVE_FREE_LEAST, GiB); assert.deepEqual(leaveFree(undefined), { bytes: 5 * GiB, from: "the default" });
  assert.deepEqual(leaveFree(String(GiB)), { bytes: GiB, from: "OGYGIA_LEAVE_FREE" }); assert.deepEqual(leaveFree("8000000000"), { bytes: 8e9, from: "OGYGIA_LEAVE_FREE" });
  assert.deepEqual(leaveFree(String(GiB - 1)), { fault: `OGYGIA_LEAVE_FREE is ${GiB - 1} bytes, below ${GiB} (1 GiB), the least the box takes: a step's disk is at most half of it, since a step may write all of its own between two looks of the watcher` });
  for (const value of ["", "1G", "1e9", "-1073741824", " 1073741824", "1073741824.0", "0x40000000", "99999999999999999999"]) {
    assert.deepEqual(leaveFree(value), { fault: `OGYGIA_LEAVE_FREE is ${JSON.stringify(value)}: a whole number of bytes, at least ${GiB}, or unset for 5 GB` }, value);
  }
  assert.deepEqual(FLOOR, leaveFree(process.env.OGYGIA_LEAVE_FREE), "the box reads it once, from its environment");
});

test("a step's own disk must be at most half of what the box leaves free, and a floor at fault refuses every step", () => {
  const floor = { bytes: 1024 * MB, from: "OGYGIA_LEAVE_FREE" };
  assert.equal(roomFault(512, floor), null);
  assert.equal(roomFault(513, floor), "its diskMb 513 is more than half of the 1073741824 bytes the box leaves free (OGYGIA_LEAVE_FREE): a step may write all of it between two looks of the watcher");
  assert.equal(roomFault(1, { fault: "OGYGIA_LEAVE_FREE is \"x\": ..." }), "OGYGIA_LEAVE_FREE is \"x\": ...");
  const folder = scratch("floor-"); let ended = 0;
  assert.equal(watched([folder], 8, { free: () => 2000, floor: 1999 }).over(), undefined);
  assert.equal(watched([folder], 8, { free: () => 2000, floor: 2001, end: () => ended++ }).over(), "the disk of this computer is nearly full, so it was ended"); assert.equal(ended, 1);
});

test("steps at once: the disk of the steps of this box that run now, the new one's with it, may be at most half of what the box leaves free; a step gives its own back, once", () => {
  const floor = { bytes: 1024 * MB, from: "OGYGIA_LEAVE_FREE" }, running = new Set(), claims = scratch("state-"), take = (diskMb) => claimed(diskMb, { floor, running, claims });
  const over = (diskMb, taken, steps) => ({ fault: `its diskMb ${diskMb} and the ${taken} MB of the ${steps} of this box running now are more than half of the 1073741824 bytes the box leaves free (OGYGIA_LEAVE_FREE): each step may write all of its own between two looks of the watcher` });
  const first = take(300), second = take(200);
  assert.equal(typeof first.release, "function"); assert.equal(typeof second.release, "function");
  assert.deepEqual(take(13), over(13, 500, "2 steps")); assert.equal(running.size, 2, "a refused step takes nothing");
  const third = take(12); assert.equal(typeof third.release, "function", "512 MB of 1 GiB is half, not more");
  assert.deepEqual(take(1), over(1, 512, "3 steps"));
  first.release(); first.release(); assert.equal(running.size, 2, "given back once, and only its own");
  assert.deepEqual(take(301), over(301, 212, "2 steps")); const fourth = take(300); assert.equal(typeof fourth.release, "function");
  [second, third, fourth].forEach((one) => one.release()); assert.equal(running.size, 0);
  assert.deepEqual(roomFault(512, floor, new Set([{ diskMb: 1 }])), "its diskMb 512 and the 1 MB of the 1 step of this box running now are more than half of the 1073741824 bytes the box leaves free (OGYGIA_LEAVE_FREE): each step may write all of its own between two looks of the watcher");
  assert.deepEqual(take(513), { fault: roomFault(513, floor, new Set()) }, "a step more than half of it alone is said as before");
  assert.deepEqual(claimed(1, { floor: { fault: "OGYGIA_LEAVE_FREE is \"x\": ..." }, running: new Set() }), { fault: "OGYGIA_LEAVE_FREE is \"x\": ..." });
  const two = [171, 171].map(take); assert.deepEqual(take(171), over(171, 342, "2 steps"), "a third of 171 MB: 513 of 512"); two.forEach((one) => one.release());
  assert.equal(running.size, 0);
});

test("the box's runner refuses a boxed step by name when OGYGIA_LEAVE_FREE is at fault or the step's disk is more than half of it, before its limits are set", () => {
  const parts = scratch("parts-"); for (const name of ["bwrap", "prlimit"]) writeFileSync(join(parts, name), "", { mode: 0o755 });
  const box = JSON.stringify(new URL("./box.mjs", import.meta.url).href), step = (diskMb) => `{ run: ["true"], outputs: [], reads: [], limits: { memoryMb: 64, cpus: 0.5, processes: 16, diskMb: ${diskMb}, printKb: 1 }, wall: { room: "closed", lighterBecause: "a test of the floor" } }`;
  const ask = (floor, diskMb) => {
    const one = spawnSync(process.execPath, ["--input-type=module", "-e", `const { runEntry } = await import(${box}); const result = await runEntry(null, ["PATH"], [], { cgroups: "/no/such/tree" })(${step(diskMb)}, { timeoutMs: 5000 }); console.log(JSON.stringify(result.refused))`],
      { encoding: "utf8", env: { OGYGIA_PROGRAMS: parts, OGYGIA_LEAVE_FREE: floor } });
    assert.equal(one.status, 0, one.stderr); return JSON.parse(one.stdout);
  };
  assert.match(ask("12", 1), /^OGYGIA_LEAVE_FREE is 12 bytes, below 1073741824 \(1 GiB\)/);
  assert.match(ask("1073741824", 513), /^its diskMb 513 is more than half of the 1073741824 bytes the box leaves free \(OGYGIA_LEAVE_FREE\)/);
  assert.match(ask("1073741824", 512), /^its limits cannot be set here \(ENOENT\)$/, "within the floor it goes on to its limits, which /no/such/tree cannot hold");
});

test("two steps at once in one box: the second is refused while the disk of both is more than half of what the box leaves free, and runs once the first has ended", { skip: BOX }, () => {
  const box = JSON.stringify(new URL("./box.mjs", import.meta.url).href), step = (diskMb, run) => `{ run: ${JSON.stringify(run)}, outputs: [], reads: [], limits: { memoryMb: 64, cpus: 0.5, processes: 16, diskMb: ${diskMb}, printKb: 1 }, wall: { room: "closed", lighterBecause: "a test of the floor" } }`;
  const script = `const { runEntry } = await import(${box}); const run = (entry) => runEntry(null, ["PATH"], [], { runtime: ${JSON.stringify(RUNTIME)} })(entry, { timeoutMs: 20000 });
    const first = run(${step(400, ["sleep", "1.5"])}); await new Promise((next) => setTimeout(next, 300));
    const second = await run(${step(200, ["true"])}), alone = await run(${step(100, ["true"])}), ended = await first, after = await run(${step(400, ["true"])});
    console.log(JSON.stringify([ended.code, second.refused ?? second.code, alone.refused ?? alone.code, after.refused ?? after.code]));`;
  const done = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", env: { ...process.env, XDG_STATE_HOME: scratch("state-"), OGYGIA_LEAVE_FREE: String(1024 * MB) } });
  assert.equal(done.status, 0, done.stderr);
  assert.deepEqual(JSON.parse(done.stdout.trim().split("\n").at(-1)), [0, "its diskMb 200 and the 400 MB of the 1 step of this box running now are more than half of the 1073741824 bytes the box leaves free (OGYGIA_LEAVE_FREE): each step may write all of its own between two looks of the watcher", 0, 0]);
});

/** A box of its own, in a process of its own, whose claims lie in state/ogygia: claimed(diskMb) said, and the claim held until end(). */
function box(state, { floor = String(1024 * MB), programs } = {}) {
  const room = JSON.stringify(new URL("./room.mjs", import.meta.url).href), env = { XDG_STATE_HOME: state, ...(programs ? { OGYGIA_PROGRAMS: programs } : {}), ...(floor ? { OGYGIA_LEAVE_FREE: floor } : {}) };
  const script = (diskMb) => `const { claimed } = await import(${room}); const own = claimed(${diskMb}); console.log(JSON.stringify(own.fault ?? "taken"));`;
  return {
    // asks, and ends without giving its disk back: what a box that died leaves
    ask: (diskMb) => { const one = spawnSync(process.execPath, ["--input-type=module", "-e", script(diskMb)], { env, encoding: "utf8" }); assert.equal(one.status, 0, one.stderr); return JSON.parse(one.stdout); },
    hold: (diskMb) => new Promise((done, failed) => {
      const one = spawn(process.execPath, ["--input-type=module", "-e", `${script(diskMb)} process.stdin.on("end", () => own.release?.()); process.stdin.resume();`], { env, stdio: ["pipe", "pipe", "inherit"] });
      const gone = new Promise((ended) => one.once("exit", ended)), end = () => { one.stdin.end(); return gone; };
      let out = ""; one.once("error", failed);
      one.stdout.on("data", (chunk) => { out += chunk; if (out.includes("\n")) done({ said: JSON.parse(out), end }); });
    }),
  };
}

test("two boxes on one computer count each other's steps: their claims of disk lie in this user's own state folder, changed under flock's lock, and a box that ended leaves nothing that counts", { timeout: 60000 }, async (t) => {
  const state = scratch("state-"), claims = join(state, "ogygia"), one = box(state), other = box(state);
  const over = (diskMb, taken, steps, floor = "OGYGIA_LEAVE_FREE") => `its diskMb ${diskMb} and the ${taken} MB of the ${steps} of the boxes of this user on this computer running now are more than half of the 1073741824 bytes the box leaves free (${floor}): each step may write all of its own between two looks of the watcher`;
  const first = await one.hold(400); t.after(first.end); assert.equal(first.said, "taken");
  assert.equal(other.ask(200), over(200, 400, "1 step"), "the other box counts the first box's step");
  assert.equal(box(state, { floor: "" }).ask(200), over(200, 400, "1 step", "the least floor of a box running now"), "a box with a higher floor is held to the least one");
  assert.equal(other.ask(112), "taken", "400 and 112 MB are half of 1 GiB, not more");
  assert.equal(other.ask(112), "taken", "the box that took 112 MB ended without giving them back: a claim of a process that ended does not count");
  await first.end();
  assert.equal(other.ask(512), "taken", "the first box gave its 400 MB back");
  const eight = await Promise.all(Array.from({ length: 8 }, () => one.hold(100))); t.after(() => Promise.all(eight.map((each) => each.end())));
  assert.equal(eight.filter((each) => each.said === "taken").length, 5, "eight boxes that ask at once: five of 100 MB are within half of 1 GiB, a sixth is not");
  await Promise.all(eight.map((each) => each.end()));
  assert.equal(statSync(claims).mode & 0o777, 0o700, "the folder is this user's alone");
  assert.deepEqual(readdirSync(claims).sort(), ["claims.json", "claims.lock"]);
  for (const name of readdirSync(claims)) assert.equal(statSync(join(claims, name)).mode & 0o777, 0o600, name);
  chmodSync(claims, 0o770);
  assert.equal(other.ask(1), `the box's state folder ${claims} is not this user's own folder that nobody else may write, so the disk of the steps of the boxes on this computer cannot be counted`);
  chmodSync(claims, 0o700); writeFileSync(join(claims, "claims.json"), '[{"pid": "1"}]');
  assert.equal(other.ask(1), `${join(claims, "claims.json")} is not the box's list of claims: remove it while no box of this user runs`);
  rmSync(join(claims, "claims.json"));
  const parts = scratch("parts-"); writeFileSync(join(parts, "flock"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  assert.equal(box(state, { programs: scratch("no-flock-") }).ask(1), "flock (util-linux) cannot be run here (ENOENT), so the disk of the steps of the boxes on this computer cannot be counted");
  assert.equal(box(state, { programs: parts }).ask(1), "the claims of disk of the boxes on this computer stayed locked for 10 s (flock exit 1)");
  mkdirSync(join(claims, "claims.json"));
  assert.equal(other.ask(1), `${join(claims, "claims.json")} cannot be read (EISDIR), so the disk of the steps of the boxes on this computer cannot be counted`);
  rmSync(join(claims, "claims.json"), { recursive: true });
  if (process.getuid() !== 0) {   // root may write any folder
    chmodSync(claims, 0o500);
    try { assert.equal(other.ask(1), `${join(claims, "claims.json")} cannot be written (EACCES), so the disk of the steps of the boxes on this computer cannot be counted`); } finally { chmodSync(claims, 0o700); }
  }
});

test("two boxes at once on one computer: the second box's step is refused while the disk of both is more than half of what the boxes leave free, and runs once the first box's step has ended", { skip: BOX, timeout: 60000 }, async () => {
  const state = scratch("state-"), box = JSON.stringify(new URL("./box.mjs", import.meta.url).href), env = { ...process.env, XDG_STATE_HOME: state, OGYGIA_LEAVE_FREE: String(1024 * MB) };
  const step = (diskMb, run) => `{ run: ${JSON.stringify(run)}, outputs: [], reads: [], limits: { memoryMb: 64, cpus: 0.5, processes: 16, diskMb: ${diskMb}, printKb: 1 }, wall: { room: "closed", lighterBecause: "a test of the floor" } }`;
  const script = (diskMb, run) => `const { runEntry } = await import(${box}); const one = await runEntry(null, ["PATH"], [], { runtime: ${JSON.stringify(RUNTIME)} })(${step(diskMb, run)}, { timeoutMs: 20000 }); console.log(JSON.stringify(one.refused ?? one.code));`;
  const other = (diskMb) => { const one = spawnSync(process.execPath, ["--input-type=module", "-e", script(diskMb, ["true"])], { env, encoding: "utf8" }); assert.equal(one.status, 0, one.stderr); return JSON.parse(one.stdout.trim().split("\n").at(-1)); };
  const first = spawn(process.execPath, ["--input-type=module", "-e", script(400, ["sleep", "4"])], { env, stdio: ["ignore", "pipe", "inherit"] });
  let out = ""; first.stdout.on("data", (chunk) => { out += chunk; }); const ended = new Promise((done) => first.once("exit", done));
  const file = join(state, "ogygia", "claims.json"), until = Date.now() + 15000;
  while (!(existsSync(file) && JSON.parse(readFileSync(file, "utf8")).length === 1)) { assert.ok(Date.now() < until, "the first box claims its step's disk"); await new Promise((next) => setTimeout(next, 50)); }
  assert.equal(other(200), "its diskMb 200 and the 400 MB of the 1 step of the boxes of this user on this computer running now are more than half of the 1073741824 bytes the box leaves free (OGYGIA_LEAVE_FREE): each step may write all of its own between two looks of the watcher");
  assert.equal(other(100), 0, "400 and 100 MB are within half of 1 GiB");
  assert.equal(await ended, 0); assert.equal(JSON.parse(out.trim().split("\n").at(-1)), 0);
  assert.equal(other(400), 0, "the first box's step gave its disk back");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), []);
});

/** A step's python that writes 40 MB below `start` ("out" or "tmp"), in a chain of folders with this name, this many deep. */
const buried = (start, name, deep, mb = 40) => `python3 -c 'import os, time
os.chdir(os.environ["LAB_OUT"] + "/out" if "${start}" == "out" else os.environ["TMPDIR"])
name = ${name}
for _ in range(${deep}): os.mkdir(name); os.chdir(name)
for at in range(${mb}):
    with open(str(at), "wb") as file: file.write(b"x" * 1000000)
time.sleep(15)'`;

test("what a step writes is counted wherever it lies: below a path too long to name, below a name that is no text, and in its own folder; what cannot be measured ends it", { skip: BOX }, async () => {
  const long = '"n" * 250', runs = await Promise.all([step(buried("out", long, 20)), step(buried("tmp", long, 20)), step(buried("out", 'b"\\xff\\xfe"', 1))]);
  for (const { result, out, steps } of runs) {
    assert.match(result.over ?? "not ended", /^it wrote more than its 8 MB and was ended/); assert.deepEqual(readdirSync(steps), [], "its own folder is gone");
    const left = spawnSync("du", ["-sk", out], { encoding: "utf8" }).stdout; assert.ok(parseInt(left) <= 8 * 1024 + 200, `left ${left}`); assert.equal(readFileSync(join(out, "before"), "utf8"), "kept");
  }
  const { result, out } = await step(buried("out", '"d"', 300, 1));
  assert.equal(result.over, "what it wrote cannot be measured (more than 256 folders deep), so it was ended"); assert.equal(spawnSync("find", [out, "-type", "f", "-size", "+100k"], { encoding: "utf8" }).stdout, "", "what nobody measured does not stay");
});

test("a place the watcher holds is the place it looks at: a link put in its way leads it nowhere, and nothing outside is opened or removed", () => {
  const root = scratch("held-"), host = scratch("host-"); mkdirSync(join(root, "x/b"), { recursive: true }); mkdirSync(join(host, "b/shut"), { recursive: true }); writeFileSync(join(host, "b/theirs"), Buffer.alloc(9 * MB)); chmodSync(join(host, "b/shut"), 0o000);
  const eye = watched([join(root, "x/b")], 8); assert.equal(eye.over(), undefined);
  renameSync(join(root, "x"), join(root, "y")); symlinkSync(host, join(root, "x"));
  assert.equal(eye.over(), undefined, "not its bytes"); assert.equal(statSync(join(host, "b/shut")).mode & 0o777, 0, "not opened");
  writeFileSync(join(root, "y/b/mine"), Buffer.alloc(9 * MB)); assert.match(eye.over(), /more than its 8 MB/); eye.close();
  assert.equal(existsSync(join(host, "b/theirs")), true); assert.equal(existsSync(join(root, "y/b/mine")), false);
  chmodSync(join(host, "b/shut"), 0o700);
});

test("outputs that cannot be watched are said before a step runs, and a folder is removed whatever lies in it", () => {
  assert.equal(watched([join(scratch("gone-"), "no")], 8).fault, "its outputs cannot be watched (ENOENT)");
  const folder = scratch("deep-"), made = spawnSync("python3", ["-c", 'import os, sys\nos.chdir(sys.argv[1])\nfor _ in range(400): os.mkdir("n" * 200); os.chdir("n" * 200)\nopen(b"\\xff", "w").close(); os.chmod(".", 0)', folder]);
  assert.equal(made.status, 0, String(made.stderr)); drop(folder); assert.equal(existsSync(folder), false);
});
