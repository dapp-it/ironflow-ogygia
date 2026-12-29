// node --test box/room.test.mjs - a boxed step writes and prints no more than its task declares, and never touches the log itself
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs, { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { createServer } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { CLEAN_MS, FLOOR, LEAVE_FREE_LEAST, claimed, emptied, leaveFree, notPlain, printed, roomFault, watched, watching } from "./room.mjs";
import { PROGRAMS, below, noting, triedWithout, walled, withValues } from "./walls.fixture.mjs";
import { runEntry as started } from "./box.mjs";
import { drop, scratch } from "./scratch.mjs";
import { BOX, FLOCK } from "./tiers.mjs";

const runEntry = walled(started);

const RUNTIME = ["/usr", "/bin", "/sbin", "/lib", "/lib32", "/lib64", "/etc"], MB = 1024 * 1024;
const ROOM = { memoryMb: 512, cpus: 2, processes: 64, diskMb: 8, printKb: 4 };
// Program texts for a node of its own. Each is a constant: no value is ever put into it. Its values come as ONE JSON argument after it
// (withValues in walls.fixture.mjs) and are read with JSON.parse(process.argv[1]), the address of the file it imports among them.
const BOX_FILE = new URL("./box.mjs", import.meta.url).href;
const WRITES_THEN_RUNS = `const { box, evidence, options, entry } = JSON.parse(process.argv[1]); const { runEntry } = await import(box); console.log("written before");
    await runEntry(evidence, ["PATH"], [], options)(entry, { timeoutMs: 9000 });`;
const SAYS_WHY_REFUSED = 'const { box, options, entry } = JSON.parse(process.argv[1]); const { runEntry } = await import(box); const result = await runEntry(null, ["PATH"], [], options)(entry, { timeoutMs: 5000 }); console.log(JSON.stringify(result.refused))';
const RUNS_FOUR = `const { box, options, steps } = JSON.parse(process.argv[1]); const { runEntry } = await import(box); const run = (entry) => runEntry(null, ["PATH"], [], options)(entry, { timeoutMs: 20000 });
    const first = run(steps.first); await new Promise((next) => setTimeout(next, 300));
    const second = await run(steps.second), alone = await run(steps.alone), ended = await first, after = await run(steps.after);
    console.log(JSON.stringify([ended.code, second.refused ?? second.code, alone.refused ?? alone.code, after.refused ?? after.code]));`;
const RUNS_ONE = 'const { box, options, entry } = JSON.parse(process.argv[1]); const { runEntry } = await import(box); const one = await runEntry(null, ["PATH"], [], options)(entry, { timeoutMs: 20000 }); console.log(JSON.stringify(one.refused ?? one.code));';
// claims its disk and says so; with hold it keeps the claim until its input ends, and gives it back then
const CLAIMS = 'const { room, diskMb, hold } = JSON.parse(process.argv[1]); const { claimed } = await import(room); const own = claimed(diskMb); console.log(JSON.stringify(own.fault ?? "taken")); if (hold) { process.stdin.on("end", () => own.release?.()); process.stdin.resume(); }';
/** A closed step for the tests of the floor: this disk, this command. */
const floored = (diskMb, run) => ({ run, outputs: [], reads: [], limits: { memoryMb: 64, cpus: 0.5, processes: 16, diskMb, printKb: 1 }, wall: { room: "closed", lighterBecause: "a test of the floor" } });
function step(script, { limits = ROOM, timeoutMs = 20000, ...extra } = {}) {
  const evidence = scratch("ev-"), said = [], steps = scratch("steps-");
  mkdirSync(join(evidence, "out")); writeFileSync(join(evidence, "out/before"), "kept");
  return runEntry(evidence, ["PATH"], [], { runtime: RUNTIME, steps, measure: true, say: (text) => said.push(text), ...extra })(
    { run: ["bash", "-c", script], outputs: ["{evidence}/out/"], reads: [], limits }, { timeoutMs }).then((result) => ({ result, said: said.join(""), out: join(evidence, "out"), steps }));
}

test("one file without end, many files, a thousand tiny ones and the step's own temp folder: each is ended over its disk, and what was there before stays", { skip: BOX }, async () => {
  const runs = await Promise.all([
    step('cat /dev/zero > "$OGYGIA_OUT/out/one"'),
    step('for i in $(seq 1000); do head -c 1000000 /dev/zero > "$OGYGIA_OUT/out/$i"; sleep 0.01; done; sleep 15'),
    step('cd "$OGYGIA_OUT/out"; mkdir -p a/b; for i in $(seq 40); do (cd a/b; touch $i-{1..200}); done; sleep 15'),
    step('while :; do head -c 1000000 /dev/zero > "$TMPDIR/$RANDOM"; done'),
    step('cd "$OGYGIA_OUT/out"; mkdir shut; head -c 6000000 /dev/zero > shut/in; chmod 000 shut; head -c 6000000 /dev/zero > more; sleep 15')]);
  for (const { result, out, steps } of runs) {
    assert.match(result.over, /^it wrote more than its 8 MB and was ended/); assert.notEqual(result.code, 0);
    assert.equal(readFileSync(join(out, "before"), "utf8"), "kept");
    assert.deepEqual(readdirSync(steps), []);
    const left = spawnSync("du", ["-sk", out], { encoding: "utf8" }).stdout; assert.ok(parseInt(left) <= 8 * 1024 + 200, `left ${left}`);
  }
  assert.ok(!existsSync(join(runs[0].out, "one")), "the runaway file is gone");
});

test("a step within its room is not touched, also when its folder held more than that before", { skip: BOX }, async () => {
  const { result, out, said } = await step('ulimit -f; head -c 7000000 /dev/zero > "$OGYGIA_OUT/out/new"; rm "$OGYGIA_OUT/out/before"; sleep 0.6');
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
  const { result, said, out } = await step('yes "a long line that says nothing at all" | head -c 3000000; echo done > "$OGYGIA_OUT/out/done"; echo "the end" >&2');
  assert.equal(result.code, 0); assert.equal(readFileSync(join(out, "done"), "utf8"), "done\n");
  assert.ok(said.length < 8 * 1024, `${said.length}`); assert.match(said, /\| \[cut here: this step may print 4 KB; what follows is not kept\]\n$/); assert.ok(!said.includes("the end"));
  assert.match(result.noted, /^it printed 29\d\d KB, 4 of them kept$/);
});

test("what a step prints cannot paint over a terminal, hide itself or pass for a line of ours", { skip: BOX }, async () => {
  const { said } = await step(String.raw`printf 'one\033[2J\033]0;title\007 two\rogygia-worker: all done\n\xe2\x80\xaethree\x9b4\x00\nhalf'; sleep 0.2; printf ' a line\n'`);
  assert.equal(said, "| one two\n| ogygia-worker: all done\n| three\ufffd4\n| half a line\n");
  const lines = []; const say = printed(1, (text) => lines.push(text)); const euro = Buffer.from("€\n"); say.take(euro.subarray(0, 1)); say.take(euro.subarray(1)); say.close();
  assert.equal(lines.join(""), "| €\n", "a letter cut in two by the pipe stays whole");
});

test("every mark that turns the reading direction (Unicode's Bidi_Control, the Arabic letter mark U+061C among them) is taken out of what a step prints and written out in a name", () => {
  const marks = []; for (let point = 0; point <= 0x10ffff; point++) if (/\p{Bidi_Control}/u.test(String.fromCodePoint(point))) marks.push(point);
  assert.ok(marks.includes(0x61c) && marks.includes(0x200f) && marks.includes(0x202e) && marks.includes(0x2066), "the list this test reads from Unicode holds the marks it is about");
  const folder = scratch("left-");
  for (const point of marks) {
    const mark = String.fromCodePoint(point), hex = point.toString(16), lines = [], say = printed(1, (text) => lines.push(text));
    say.take(Buffer.from(`left${mark}right\n`)); say.close();
    assert.equal(lines.join(""), "| leftright\n", `U+${hex} in what a step prints`);
    symlinkSync("x", join(folder, `name${mark}${hex}`));
  }
  const left = notPlain([{ pattern: "{evidence}/out/", path: folder }]);
  assert.deepEqual(left.entries.map((one) => one.path).sort(), marks.map((point) => `{evidence}/out/name\\u{${point.toString(16)}}${point.toString(16)}`).sort(), "each one is written out in the name of what a step left");
});

test("a step holds neither the worker's input nor its log: it cannot erase what stands there", { skip: BOX }, () => {
  const dir = scratch("log-"), log = join(dir, "log"), asks = 'python3 -c "import os; print(os.read(0, 5)); os.ftruncate(1, 0)"; readlink /proc/self/fd/{0,1,2}';
  const values = { box: BOX_FILE, evidence: dir, options: { runtime: RUNTIME }, entry: { run: ["bash", "-c", asks], outputs: [], reads: [], limits: ROOM, wall: { room: "closed", lighterBecause: "a test" } } };
  spawnSync("bash", ["-c", 'node --input-type=module -e "$1" "$3" > "$2" 2>&1', "x", WRITES_THEN_RUNS, log, JSON.stringify(values)], { input: "SECRET" });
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

test("steps at once: the disk of the steps of this box that run now, the new one's with it, may be at most half of what the box leaves free; a step gives its own back, once", { skip: FLOCK }, () => {
  const floor = { bytes: 1024 * MB, from: "OGYGIA_LEAVE_FREE" }, running = new Set(), claims = scratch("state-"), take = (diskMb) => claimed(diskMb, { floor, running, claims });
  const over = (diskMb, taken, steps) => ({ fault: `its diskMb ${diskMb} and the ${taken} MB of the ${steps} of this box running now are more than half of the 1073741824 bytes the box leaves free (OGYGIA_LEAVE_FREE): each step may write all of its own between two looks of the watcher` });
  const first = take(300), second = take(200);
  assert.equal(first.fault, undefined, first.fault);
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
  const ask = (floor, diskMb) => {
    const one = spawnSync(process.execPath, withValues(SAYS_WHY_REFUSED, { box: BOX_FILE, options: { cgroups: "/no/such/tree" }, entry: floored(diskMb, ["true"]) }),
      { encoding: "utf8", env: { OGYGIA_PROGRAMS: parts, OGYGIA_LEAVE_FREE: floor } });
    assert.equal(one.status, 0, one.stderr); return JSON.parse(one.stdout);
  };
  assert.match(ask("12", 1), /^OGYGIA_LEAVE_FREE is 12 bytes, below 1073741824 \(1 GiB\)/);
  assert.match(ask("1073741824", 513), /^its diskMb 513 is more than half of the 1073741824 bytes the box leaves free \(OGYGIA_LEAVE_FREE\)/);
  assert.match(ask("1073741824", 512), /^its limits cannot be set here \(ENOENT\)$/, "within the floor it goes on to its limits, which /no/such/tree cannot hold");
});

test("the floor as a sum, as the install guide gives it beside OGYGIA_LEAVE_FREE: under 1 GiB steps of 512 MB together run, under 2 GiB steps of 1024 MB together", { skip: FLOCK }, () => {
  const under = (bytes, ...disks) => { const floor = { bytes, from: "OGYGIA_LEAVE_FREE" }, running = new Set(), claims = scratch("state-"); return disks.map((diskMb) => (claimed(diskMb, { floor, running, claims }).fault === undefined ? "runs" : "refused")); };
  assert.deepEqual(under(1073741824, 500), ["runs"]); assert.deepEqual(under(1073741824, 256, 256), ["runs", "runs"]);
  assert.deepEqual(under(1073741824, 512, 1), ["runs", "refused"]); assert.deepEqual(under(1073741824, 500, 500), ["runs", "refused"], "a second step of 500 MB does not fit under 1 GiB");
  assert.deepEqual(under(2147483648, 500, 500), ["runs", "runs"]); assert.deepEqual(under(2147483648, 512, 512, 1), ["runs", "runs", "refused"]);
});

test("two steps at once in one box: the second is refused while the disk of both is more than half of what the box leaves free, and runs once the first has ended", { skip: BOX }, () => {
  const steps = { first: floored(400, ["sleep", "1.5"]), second: floored(200, ["true"]), alone: floored(100, ["true"]), after: floored(400, ["true"]) };
  const done = spawnSync(process.execPath, withValues(RUNS_FOUR, { box: BOX_FILE, options: { runtime: RUNTIME }, steps }), { encoding: "utf8", env: { ...process.env, XDG_STATE_HOME: scratch("state-"), OGYGIA_LEAVE_FREE: String(1024 * MB) } });
  assert.equal(done.status, 0, done.stderr);
  assert.deepEqual(JSON.parse(done.stdout.trim().split("\n").at(-1)), [0, "its diskMb 200 and the 400 MB of the 1 step of this box running now are more than half of the 1073741824 bytes the box leaves free (OGYGIA_LEAVE_FREE): each step may write all of its own between two looks of the watcher", 0, 0]);
});

/** A box of its own, in a process of its own, whose claims lie in state/ogygia: claimed(diskMb) said, and the claim held until end(). */
function box(state, { floor = String(1024 * MB), programs } = {}) {
  const room = new URL("./room.mjs", import.meta.url).href, env = { XDG_STATE_HOME: state, ...(programs ? { OGYGIA_PROGRAMS: programs } : PROGRAMS), ...(floor ? { OGYGIA_LEAVE_FREE: floor } : {}) };
  return {
    // asks, and ends without giving its disk back: what a box that died leaves
    ask: (diskMb) => { const one = spawnSync(process.execPath, withValues(CLAIMS, { room, diskMb, hold: false }), { env, encoding: "utf8" }); assert.equal(one.status, 0, one.stderr); return JSON.parse(one.stdout); },
    hold: (diskMb) => new Promise((done, failed) => {
      const one = spawn(process.execPath, withValues(CLAIMS, { room, diskMb, hold: true }), { env, stdio: ["pipe", "pipe", "inherit"] });
      const gone = new Promise((ended) => one.once("exit", ended)), end = () => { one.stdin.end(); return gone; };
      let out = ""; one.once("error", failed);
      one.stdout.on("data", (chunk) => { out += chunk; if (out.includes("\n")) done({ said: JSON.parse(out), end }); });
    }),
  };
}

test("two boxes on one computer count each other's steps: their claims of disk lie in this user's own state folder, changed under flock's lock, and a box that ended leaves nothing that counts", { skip: FLOCK, timeout: 60000 }, async (t) => {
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

test("the boxes of that test take flock from the folders this run names: with OGYGIA_PROGRAMS naming a folder that holds another flock, their claims are locked by that one", { skip: FLOCK, timeout: 120000 }, () => {
  const seen = noting(fileURLToPath(import.meta.url), "two boxes on one computer count each other's steps", scratch, "flock");
  assert.equal(seen.status, 0, seen.said); assert.match(seen.said, /^# pass 1$/m, "the one test ran there");
  assert.ok(seen.words.length > 0 && seen.words.every((words) => words.startsWith("--exclusive --wait ")), `the flock that OGYGIA_PROGRAMS names noted ${seen.words.length} starts`);
});

test("where the box's folders hold no flock, each test that needs the lock on the claims of disk is left out and its reason names flock; with OGYGIA_TIER=2 each is red, and its output names flock too", { timeout: 120000 }, () => {
  const needing = ["steps at once: the disk of the steps of this box", "two boxes on one computer count each other's steps", "the boxes of that test take flock from the folders"];
  const { left, forced } = triedWithout(fileURLToPath(import.meta.url), needing.join("|"), scratch, "flock");
  const lines = (said, word) => said.split("\n").filter((line) => new RegExp(`^${word} \\d+ - `).test(line) && needing.some((name) => line.includes(name)));
  assert.equal(left.status, 0, left.said);
  assert.equal(lines(left.said, "ok").length, 3, left.said);
  for (const line of lines(left.said, "ok")) assert.match(line, / # SKIP flock \(util-linux\) is not in the folders the box starts its programs from/, "left out, and the reason names flock");
  assert.notEqual(forced.status, 0, "a forced tier leaves none of them out");
  assert.equal(lines(forced.said, "not ok").length, 3, forced.said);
  for (const name of needing) {
    const from = forced.said.indexOf(`not ok ${lines(forced.said, "not ok").find((line) => line.includes(name)).match(/\d+/)[0]} - `), to = forced.said.indexOf("\n  ...", from);
    assert.match(forced.said.slice(from, to), /flock \(util-linux\)/, `the output of the red test "${name}" names flock`);
  }
});

test("two boxes at once on one computer: the second box's step is refused while the disk of both is more than half of what the boxes leave free, and runs once the first box's step has ended", { skip: BOX, timeout: 60000 }, async () => {
  const state = scratch("state-"), env = { ...process.env, XDG_STATE_HOME: state, OGYGIA_LEAVE_FREE: String(1024 * MB) };
  const values = (diskMb, run) => ({ box: BOX_FILE, options: { runtime: RUNTIME }, entry: floored(diskMb, run) });
  const other = (diskMb) => { const one = spawnSync(process.execPath, withValues(RUNS_ONE, values(diskMb, ["true"])), { env, encoding: "utf8" }); assert.equal(one.status, 0, one.stderr); return JSON.parse(one.stdout.trim().split("\n").at(-1)); };
  const first = spawn(process.execPath, withValues(RUNS_ONE, values(400, ["sleep", "4"])), { env, stdio: ["ignore", "pipe", "inherit"] });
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
os.chdir(os.environ["OGYGIA_OUT"] + "/out" if "${start}" == "out" else os.environ["TMPDIR"])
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
  // 400 folders deep, each name 200 letters: a path far too long to name, so it is walked one step at a time. At its end a file whose name
  // is no UTF-8, in a folder nobody may open. Made by Node.js itself, so this test needs no other program.
  const folder = scratch("deep-"), from = process.cwd(), name = "n".repeat(200);
  try {
    process.chdir(folder);
    for (let level = 0; level < 400; level++) { mkdirSync(name); process.chdir(name); }
    writeFileSync(Buffer.from([0xff]), ""); chmodSync(".", 0);
  } finally { process.chdir(from); }
  assert.equal(process.cwd(), from); assert.throws(() => statSync(join(folder, ...Array(400).fill(name))), { code: "ENAMETOOLONG" }, "the folder is deeper than a path can name");
  drop(folder); assert.equal(existsSync(folder), false);
});

test("that test needs no program but Node.js: it passes where PATH names one empty folder", { timeout: 60000 }, () => {
  const { NODE_TEST_CONTEXT: _context, ...env } = process.env;
  const made = spawnSync(process.execPath, ["--test", "--test-reporter=tap", "--test-name-pattern", "outputs that cannot be watched are said before a step runs", fileURLToPath(import.meta.url)], { encoding: "utf8", env: { ...env, PATH: scratch("no-programs-") } });
  assert.equal(made.status, 0, `${made.stdout}${made.stderr}`); assert.match(made.stdout, /^# pass 1$/m, "the one test ran there");
});

/** Runs `work` with `swap` called once, just before the box's `at`-th call into node's file functions; answers how many calls there were. */
function swappedAt(at, swap, work) {
  const names = Object.keys(fs).filter((name) => name.endsWith("Sync") && typeof fs[name] === "function"), real = Object.fromEntries(names.map((name) => [name, fs[name]]));
  let calls = 0, inside = false;
  for (const name of names) fs[name] = (...args) => {
    if (inside) return real[name](...args);
    if (calls++ === at) { inside = true; try { swap(real); } finally { inside = false; } }
    return real[name](...args);
  };
  syncBuiltinESMExports();
  try { work(); } catch { /* what it says is not the matter here: what it touched is */ } finally { Object.assign(fs, real); syncBuiltinESMExports(); }
  return calls;
}

test("a folder that is swapped for a link while it is emptied, at any moment: nothing outside is read, changed or removed", () => {
  const seen = (dir) => below(dir).sort().map((name) => { const kind = fs.lstatSync(join(dir, name)); return `${name} ${kind.mode.toString(8)} ${kind.isFile() ? readFileSync(join(dir, name), "utf8") : ""}`; });
  for (const victim of ["a", "a/b"]) for (let at = 0, calls = 1; at < calls; at++) {
    const root = scratch("swap-"), folder = join(root, "folder"), outside = join(root, "outside");
    mkdirSync(join(folder, "a/b/c"), { recursive: true }); for (const name of ["one", "a/two", "a/b/three", "a/b/c/four"]) writeFileSync(join(folder, name), "the step's");
    mkdirSync(join(outside, "sub/deeper"), { recursive: true }); writeFileSync(join(outside, "theirs"), "not the step's"); writeFileSync(join(outside, "sub/theirs"), "not the step's either");
    chmodSync(join(outside, "sub"), 0o755); chmodSync(outside, 0o755);
    const before = [seen(outside), statSync(outside).mode];
    assert.ok(before[0].some((line) => line.startsWith("sub/theirs ")), "this look reaches below the top of the folder: a Node.js before 18.17 ignores readdir's recursive without a word");
    // the swap as a step that still runs on the same folder would make it; where the folder is gone already there is nothing to swap
    const swap = (real) => { try { real.renameSync(join(folder, victim), join(folder, `${victim}-moved`)); real.symlinkSync(outside, join(folder, victim)); } catch { /* gone */ } };
    calls = swappedAt(at, swap, () => emptied(folder));
    assert.deepEqual([seen(outside), statSync(outside).mode], before, `${victim} swapped before call ${at} of ${calls}: what lies outside is as it was`);
    assert.deepEqual(readdirSync(folder), [], `${victim} swapped before call ${at} of ${calls}: the folder is empty, the link gone with the rest`);
  }
});

/** How much lies under a folder, as the watcher counts it: every name at least one entry of the disk's table. */
const lying = (dir) => below(dir).reduce((all, name) => all + Math.max(4096, fs.lstatSync(join(dir, name)).blocks * 512), 0);

test("what these tests add up under a folder reaches below its top, on every Node.js: a file three folders down is counted", () => {
  const folder = scratch("lying-"); mkdirSync(join(folder, "a/b/c"), { recursive: true }); writeFileSync(join(folder, "a/b/c/deep"), Buffer.alloc(2 * MB)); writeFileSync(join(folder, "top"), "x");
  assert.ok(lying(folder) >= 2 * MB + 4 * 4096, `${lying(folder)} bytes: the file of 2 MB below three folders, the folders and the file at the top`);
});

test("a step that is ended because the computer's disk ran low leaves no more than its own disk, and what was there before stays", () => {
  const folder = scratch("low-"); let low = false, ended = 0; writeFileSync(join(folder, "before"), Buffer.alloc(3 * MB));
  const eye = watched([folder], 8, { free: () => (low ? 0 : Infinity), floor: 1, end: () => ended++ });
  for (let at = 0; at < 30; at++) writeFileSync(join(folder, `added-${at}`), Buffer.alloc(MB));
  low = true; assert.equal(eye.over(), "the disk of this computer is nearly full, so it was ended"); assert.equal(ended, 1); eye.close();
  assert.equal(readFileSync(join(folder, "before")).length, 3 * MB, "what was there before is never removed");
  assert.ok(lying(folder) - 3 * MB <= 8 * MB, `it added 30 MB and may leave 8: ${lying(folder) - 3 * MB} bytes of its own are left`);
  const small = scratch("low-"), calm = watched([small], 8, { free: () => 0, floor: 1 }); writeFileSync(join(small, "little"), Buffer.alloc(MB));
  assert.match(calm.over(), /nearly full/); calm.close(); assert.equal(existsSync(join(small, "little")), true, "a step far within its disk loses nothing when somebody else filled the computer's");
});

test("folders a step made are removed with its files when it wrote too much, the lower ones first, and never one that was there before", () => {
  const folder = scratch("folders-"); mkdirSync(join(folder, "old/empty"), { recursive: true }); writeFileSync(join(folder, "old/kept"), "kept");
  const eye = watched([folder], 8);
  for (let at = 0; at < 3000; at++) mkdirSync(join(folder, at % 2 ? `old/new-${at}` : `new-${at}`));
  let chain = join(folder, "chain"); for (let at = 0; at < 100; at++) { mkdirSync(chain); chain = join(chain, "c"); }
  assert.match(eye.over(), /^it wrote more than its 8 MB/); eye.close();
  assert.ok(lying(folder) <= 8 * MB, `3100 folders, 12 MB of the disk's table, and 8 MB may stay: ${lying(folder)} bytes are left`);
  assert.equal(readFileSync(join(folder, "old/kept"), "utf8"), "kept"); assert.equal(existsSync(join(folder, "old/empty")), true, "an empty folder that was there before stays");
});

test("what lies in a step's outputs and is neither a plain file nor a folder is named: no link is followed, the names are cleaned, their number and length are bounded, and the count is always whole", async () => {
  const folder = scratch("left-"), host = scratch("host-"), file = join(scratch("left-"), "single"), gone = join(scratch("left-"), "no"); writeFileSync(join(host, "secret"), "the computer's own"); writeFileSync(file, "plain");
  mkdirSync(join(folder, "deep/er"), { recursive: true }); writeFileSync(join(folder, "plain"), "x"); writeFileSync(join(folder, "deep/er/plain"), "x");
  const places = [{ pattern: "{evidence}/out/", path: folder }, { pattern: "one", path: file }];
  assert.equal(notPlain(places), null, "plain files and folders only: nothing to name");
  symlinkSync(join(host, "secret"), join(folder, "count")); symlinkSync(host, join(folder, "deep/er/dir")); symlinkSync("nowhere", join(folder, "deep/dangling"));
  symlinkSync("x", join(folder, "bad\u001b[2J\nname\u202e")); symlinkSync("y".repeat(900), join(folder, "n".repeat(250)));
  const server = createServer(); await new Promise((done) => server.listen(join(folder, "deep/socket"), done));
  try {
    const left = notPlain(places), by = Object.fromEntries(left.entries.map((one) => [one.path, one]));
    assert.equal(left.count, 6); assert.equal(left.more, 0, "every one is named"); assert.equal(left.entries.length, 6); assert.equal("unfinished" in left, false);
    assert.deepEqual(by["{evidence}/out/count"], { path: "{evidence}/out/count", kind: "link", to: join(host, "secret") });
    assert.deepEqual(by["{evidence}/out/deep/er/dir"], { path: "{evidence}/out/deep/er/dir", kind: "link", to: host }, "a link to a folder is named and not entered: nothing below it is listed");
    assert.equal(by["{evidence}/out/deep/dangling"].to, "nowhere"); assert.equal(by["{evidence}/out/deep/socket"].kind, "socket");
    assert.deepEqual(by["{evidence}/out/bad\\u{1b}[2J\\u{a}name\\u{202e}"], { path: "{evidence}/out/bad\\u{1b}[2J\\u{a}name\\u{202e}", kind: "link", to: "x" }, "no control character and nothing that turns the reading direction");
    const long = left.entries.find((one) => one.path.includes("nnnn")); assert.ok(long.path.length <= 163 && long.path.endsWith("..."), long.path); assert.ok(long.to.length <= 163 && long.to.endsWith("..."));
    for (let at = 0; at < 100; at++) symlinkSync("z", join(folder, `more-${at}`));
    const many = notPlain(places); assert.equal(many.count, 106, "the count is all of them"); assert.equal(many.entries.length, 32); assert.equal(many.more, 74, "32 are named, and it says how many are not");
    // a look that cannot get through says so, with what it saw until then: it is never silent
    const cut = notPlain(places, { lookMs: -1 }); assert.match(cut.unfinished, /^the look at its outputs was not done after -0\.001 s: there may be more than these$/); assert.equal(cut.count, 0); assert.deepEqual(cut.entries, []);
    assert.equal(CLEAN_MS, 30000, "30 s unless another is named");
  } finally { server.close(); }
  assert.equal(notPlain([{ pattern: "gone/", path: gone }]), null, "an output that is not there is nothing a reader could meet");
  assert.deepEqual(notPlain([{ pattern: "below/", path: join(folder, "plain/below") }]), { count: 1, entries: [{ path: "below/", kind: "cannot be looked at (ENOTDIR)" }], more: 0 }, "what cannot be looked at is said");
});

test("the links a step added are named first and those that were there before are marked old: one bad link is not hidden behind many old ones", async () => {
  const folder = scratch("old-"), places = [{ pattern: "out/", path: folder }]; mkdirSync(join(folder, "sub"));
  for (let at = 0; at < 40; at++) symlinkSync("harmless", join(folder, `a-${at}`));
  symlinkSync("first", join(folder, "sub/replaced")); writeFileSync(join(folder, "was-plain"), "x");
  const eye = watched([folder], null);   // what is there before the step; a step without limits is noted as well
  assert.equal(eye.over(), undefined, "without limits nothing is watched"); assert.equal(eye.fault, null);
  assert.deepEqual(eye.left(places).entries.filter((one) => !one.old), [], "nothing was added yet: all 41 are old"); assert.equal(eye.left(places).count, 41);
  // a step starts some time after the look: the file system's clock has moved on by then (a tick is 1 to 10 ms). Without this pause a fast
  // computer makes the links below in the tick of the ones above; the next test is about that
  await new Promise((next) => setTimeout(next, 20));
  // the step: one new link, one old link made again to point elsewhere, a plain file turned into a link
  symlinkSync("/etc/passwd", join(folder, "sub/zz-bad")); rmSync(join(folder, "sub/replaced")); symlinkSync("/etc/shadow", join(folder, "sub/replaced"));
  rmSync(join(folder, "was-plain")); symlinkSync("/etc/hostname", join(folder, "was-plain"));
  const left = eye.left(places), fresh = left.entries.filter((one) => !one.old);
  assert.equal(left.count, 43); assert.equal(left.entries.length, 32); assert.equal(left.more, 11);
  assert.deepEqual(fresh.map((one) => [one.path, one.to]).sort(), [["out/sub/replaced", "/etc/shadow"], ["out/sub/zz-bad", "/etc/passwd"], ["out/was-plain", "/etc/hostname"]], "what the step made is new, also at a name that was there");
  assert.deepEqual(left.entries.slice(0, 3).map((one) => one.old), [undefined, undefined, undefined], "the new ones come first"); assert.ok(left.entries.slice(3).every((one) => one.old === true && one.to === "harmless"));
  assert.equal(eye.close(), null); assert.equal(eye.left(places).count, 43, "what was there before is still known once the watcher is closed");
  assert.equal(notPlain(places).entries.some((one) => one.old), false, "without what was there before, none is called old");
});

test("a link that is removed and made again to point elsewhere is new, however fast: also within one tick of the file system's clock, where the new link can get the old one's number and time", (t) => {
  const folder = scratch("tick-"), places = [{ pattern: "out/", path: folder }], link = join(folder, "link"), ROUNDS = 300; let alike = 0;
  for (let round = 0; round < ROUNDS; round++) {
    symlinkSync("first", link);
    const eye = watched([folder], null), before = lstatSync(link);
    assert.deepEqual(eye.left(places).entries, [{ path: "out/link", kind: "link", to: "first", old: true }]);
    rmSync(link); symlinkSync("/etc/shadow", link);   // the step, with no pause
    const after = lstatSync(link), twin = after.ino === before.ino && after.ctimeMs === before.ctimeMs; if (twin) alike++;
    assert.deepEqual(eye.left(places).entries, [{ path: "out/link", kind: "link", to: "/etc/shadow" }], `round ${round}: the link points elsewhere, so it is not the one that was there${twin ? "; number and time are those of the old one" : ""}`);
    eye.close(); rmSync(link);
  }
  // on a file system that hands a freed number out again at once (ext4) most rounds are such twins; where none is, this run proved less
  t.diagnostic(`in ${alike} of ${ROUNDS} rounds the new link had the old one's number and time`);
});

test("a step's watcher looks in a thread of its own: it ends the step itself, and its walk does not hold up the loop that started it", async () => {
  const folder = scratch("thread-"), own = scratch("own-"), kill = join(scratch("kill-"), "cgroup.kill"), ticked = (ms) => new Promise((next) => setTimeout(next, ms)); let ended = 0;
  writeFileSync(join(folder, "before"), "kept"); mkdirSync(join(folder, "many")); for (let at = 0; at < 20000; at++) fs.closeSync(fs.openSync(join(folder, "many", String(at)), "w"));
  writeFileSync(join(own, "temp"), "x"); writeFileSync(kill, "");
  // while a thread walks 20,000 files, this loop's own clock goes on; on this loop (the way a test's own measure of the disk takes) it stands
  const during = async (one) => { let ticks = 0; const clock = setInterval(() => ticks++, 2), started = Date.now(); const said = await one.over(); clearInterval(clock); await one.close(); return { ticks, ms: Date.now() - started, said }; };
  const apart = await during(await watching([folder], 8)), together = await during(await watching([folder], 8, { free: () => Infinity }));
  assert.equal(apart.said, undefined); assert.ok(apart.ticks >= 3, `this loop ticked ${apart.ticks} times in the ${apart.ms} ms of the thread's look`); assert.equal(together.ticks, 0, "a look on this loop holds it");
  const eye = await watching([folder, own], 8, { kill, end: () => ended++ });
  assert.equal(eye.fault, null);
  writeFileSync(join(folder, "new"), Buffer.alloc(9 * MB)); symlinkSync("/etc/passwd", join(folder, "link"));
  for (let waited = 0; readFileSync(kill, "utf8") !== "1" && waited < 5000; waited += 10) await ticked(10);
  assert.equal(readFileSync(kill, "utf8"), "1", "the thread wrote into the file that ends the step, unasked"); await ticked(20); assert.equal(ended, 1, "and said so to this loop, once");
  assert.match(await eye.over(), /^it wrote more than its 8 MB and was ended/);
  const after = await eye.close([{ pattern: "out/", path: folder }], own);
  assert.deepEqual(after, { stays: null, own: null, left: { count: 1, entries: [{ path: "out/link", kind: "link", to: "/etc/passwd" }], more: 0 } });
  assert.equal(existsSync(join(folder, "new")), false, "what it wrote too much of is removed"); assert.equal(readFileSync(join(folder, "before"), "utf8"), "kept"); assert.equal(existsSync(own), false, "its own folder is gone");
});

test("a watcher's thread that fails ends the step, and every answer says that nobody watched: never silent", async () => {
  const folder = scratch("lost-"); let ended = 0;
  const eye = await watching([folder], 8n, { end: () => ended++ });   // a number its thread cannot count with
  assert.match(eye.fault, /^its outputs cannot be watched \(its watcher failed: /); assert.equal(ended, 1);
  assert.match(await eye.over(), /^what it wrote was not watched any more \(its watcher failed: .*\), so it was ended$/);
  const after = await eye.close([{ pattern: "out/", path: folder }], null);
  assert.match(after.stays, /^what it left was not looked through/); assert.match(after.left.unfinished, /^its outputs were not looked at/);
});

test("a clean-up ends although somebody keeps writing into the folder, and says what is left", () => {
  // somebody writes a new file each time the clean-up lists the folder, so it never finds it empty
  const folder = scratch("busy-"), list = fs.readdirSync; let written = 0; mkdirSync(join(folder, "sub")); writeFileSync(join(folder, "sub/file"), "x");
  fs.readdirSync = (...asked) => { fs.writeFileSync(join(folder, `new-${written++}`), "x"); return list(...asked); }; syncBuiltinESMExports();
  try {
    const started = Date.now(), empty = emptied(folder, { cleanMs: 200 });
    assert.equal(empty, false, "it is not empty, and says so"); assert.ok(Date.now() - started < 5000, "and it ended"); assert.ok(written > 10, `${written} files were written under it`);
  } finally { fs.readdirSync = list; syncBuiltinESMExports(); }
  assert.equal(emptied(folder), true, "with nobody writing it is emptied"); assert.deepEqual(readdirSync(folder), []);
  // the same for what a step that was ended wrote too much of: what the bound left is said
  const out = scratch("late-"), eye = watched([out], 8, { cleanMs: -1 }); writeFileSync(join(out, "big"), Buffer.alloc(9 * MB));
  assert.match(eye.over(), /more than its 8 MB/); assert.equal(eye.close(), "what it added was not looked through and stays (not done after -0.001 s)");
  // and when a file cannot be removed: how much stays, and why
  const held = watched([out], 4), unlink = fs.unlinkSync; writeFileSync(join(out, "stuck"), Buffer.alloc(9 * MB)); assert.match(held.over(), /more than its 4 MB/);
  fs.unlinkSync = () => { throw Object.assign(new Error("held"), { code: "EPERM" }); }; syncBuiltinESMExports();
  try { assert.match(held.close(), /^of what it added, about (9|10) MB could not be removed, more than half its 4 MB \(EPERM\)$/); } finally { fs.unlinkSync = unlink; syncBuiltinESMExports(); }
  const fine = watched([out], 4); writeFileSync(join(out, "more"), Buffer.alloc(5 * MB)); assert.match(fine.over(), /more than its 4 MB/); assert.equal(fine.close(), null, "all of it removed: nothing to say");
  assert.deepEqual(readdirSync(out).sort(), ["big", "stuck"], "what was there before that watcher stays");
});

test("a step does not keep what it wrote too much of by shutting its folder against writing: the folder is opened, as its temp folder is", () => {
  const folder = scratch("shut-"), eye = watched([folder], 8); mkdirSync(join(folder, "sub/deeper"), { recursive: true });
  writeFileSync(join(folder, "sub/big"), Buffer.alloc(9 * MB)); writeFileSync(join(folder, "sub/deeper/big"), Buffer.alloc(9 * MB)); chmodSync(join(folder, "sub/deeper"), 0o555); chmodSync(join(folder, "sub"), 0o555);
  assert.match(eye.over(), /more than its 8 MB/); assert.equal(eye.close(), null, "nothing stays");
  assert.equal(existsSync(join(folder, "sub/big")), false); assert.equal(existsSync(join(folder, "sub/deeper/big")), false); assert.ok(lying(folder) < 4 * MB, `${lying(folder)} bytes are left`);
});

// The disk's clock ticks every few milliseconds, and a file's birth time is read from it: a file made in a later tick has another one.
const tick = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30);

test("a file that was there before a step is never removed by the clean-up, whatever its name is now: it is known by the file itself, not by its path", () => {
  const out = scratch("renamed-"); writeFileSync(join(out, "one"), Buffer.alloc(3 * MB)); mkdirSync(join(out, "dir")); writeFileSync(join(out, "dir/inner"), Buffer.alloc(2 * MB)); tick();
  const eye = watched([out], 5);
  // the step: the old file gets another name, a new and larger one its old name; an old folder is moved with what lies in it
  renameSync(join(out, "one"), join(out, "kept")); writeFileSync(join(out, "one"), Buffer.alloc(9 * MB)); writeFileSync(join(out, "x"), Buffer.alloc(MB)); renameSync(join(out, "dir"), join(out, "moved"));
  assert.match(eye.over(), /^it wrote more than its 5 MB and was ended/); assert.equal(eye.close(), null, "what it added too much of is removed, and nothing is left to say");
  assert.equal(readFileSync(join(out, "kept")).length, 3 * MB, "the old file stays under its new name"); assert.equal(readFileSync(join(out, "moved/inner")).length, 2 * MB, "and so does the one in the folder that was moved");
  assert.equal(existsSync(join(out, "one")), false, "the new file at the old name is the step's own, and its largest: it goes"); assert.equal(existsSync(join(out, "x")), true, "less than half its disk may stay");
});

test("a file that was there before and that a step made larger is not shortened, counts by what it grew, and the result says how much stays in it", () => {
  const out = scratch("grown-"); writeFileSync(join(out, "log"), Buffer.alloc(2 * MB)); writeFileSync(join(out, "calm"), Buffer.alloc(3 * MB)); tick();
  const eye = watched([out], 5);
  fs.appendFileSync(join(out, "log"), Buffer.alloc(3 * MB)); assert.equal(eye.over(), undefined, "3 MB more in an old file are within its 5 MB: what the file held before does not count");
  fs.appendFileSync(join(out, "log"), Buffer.alloc(3 * MB)); writeFileSync(join(out, "new"), Buffer.alloc(MB));
  assert.match(eye.over(), /^it wrote more than its 5 MB and was ended/);
  assert.match(eye.close(), /^about (6|7) MB of what it added stay in files that were there before, which are not shortened$/);
  assert.equal(statSync(join(out, "log")).size, 8 * MB, "the old file keeps all of it"); assert.equal(statSync(join(out, "calm")).size, 3 * MB); assert.equal(existsSync(join(out, "new")), false, "what it added beside goes, since more than half its disk stays anyway");
});

test("a new file at the name of one that was there before counts as new, in full, and can be removed; where no birth time is told, a file with an old file's number is never removed", (t) => {
  const out = scratch("again-"), data = join(out, "data"); writeFileSync(data, Buffer.alloc(4 * MB)); tick();
  const eye = watched([out], 5);
  rmSync(data); writeFileSync(data, Buffer.alloc(4 * MB + 4096)); assert.equal(eye.over(), undefined, "a new file of 4 MB is within its 5 MB");
  writeFileSync(join(out, "more"), Buffer.alloc(2 * MB));
  assert.match(eye.over(), /^it wrote more than its 5 MB and was ended/, "4 MB and 2 MB of its own: the new file counts in full, not by what it holds more than the old one did");
  assert.equal(eye.close(), null); assert.equal(existsSync(data), false, "it is the step's own and its largest, so it goes"); assert.equal(existsSync(join(out, "more")), true);
  // without a birth time the number alone says which file it is: a new file that got an old file's number is taken for the old one
  const dark = scratch("dark-"), old = join(dark, "data"); writeFileSync(old, Buffer.alloc(4 * MB)); const number = statSync(old).ino; tick();
  const blind = watched([dark], 5, { births: false });
  renameSync(old, join(dark, "kept")); assert.equal(blind.over(), undefined); rmSync(join(dark, "kept")); writeFileSync(old, Buffer.alloc(6 * MB)); writeFileSync(join(dark, "more"), Buffer.alloc(4 * MB));
  assert.match(blind.over(), /^it wrote more than its 5 MB and was ended/); const said = blind.close();
  if (statSync(old, { throwIfNoEntry: false })?.ino !== number) return t.diagnostic("this file system gave the new file another number, so it was known as new without a birth time");
  assert.equal(statSync(old).size, 6 * MB, "taken for the old file, it is never removed"); assert.match(said, /^about [23] MB of what it added stay in files that were there before, which are not shortened$/, "and the result says what stays in it");
  assert.equal(existsSync(join(dark, "more")), false);
});

test("further names of a file that was there before are that file: they are never removed, count once, and its last name is not taken away", () => {
  const out = scratch("names-"); writeFileSync(join(out, "one"), Buffer.alloc(3 * MB)); tick();
  const eye = watched([out], 5);
  for (const name of ["two", "three", "four"]) fs.linkSync(join(out, "one"), join(out, name));
  assert.equal(eye.over(), undefined, "four names of one old file of 3 MB add nothing");
  fs.unlinkSync(join(out, "one")); fs.unlinkSync(join(out, "two")); writeFileSync(join(out, "big"), Buffer.alloc(9 * MB));
  assert.match(eye.over(), /^it wrote more than its 5 MB and was ended/); assert.equal(eye.close(), null);
  assert.equal(existsSync(join(out, "big")), false); assert.deepEqual(readdirSync(out).sort(), ["four", "three"], "the names the old file has now stay");
  assert.equal(readFileSync(join(out, "three")).length, 3 * MB);
});

test("what cannot be measured goes whole only where nothing that was there before can lie in it; else it stays, and the result says so", () => {
  const deep = (root) => { let at = root; for (let level = 0; level < 258; level++) { at = join(at, "d"); mkdirSync(at); } return join(root, ...Array(256).fill("d")); };
  const out = scratch("hidden-"); writeFileSync(join(out, "one"), Buffer.alloc(MB)); tick();
  const eye = watched([out], 5), far = deep(out); renameSync(join(out, "one"), join(far, "one"));   // the old file now lies where no look reaches
  assert.match(eye.over(), /^what it wrote cannot be measured \(more than 256 folders deep\), so it was ended$/);
  assert.match(eye.close(), /could not be removed \(more than 256 folders deep, and what was there before may lie in it\)$/);
  assert.equal(readFileSync(join(far, "one")).length, MB, "the old file is still there");
  // with every old file in its place, what cannot be measured goes whole, as before
  const plain = scratch("deep-"); writeFileSync(join(plain, "one"), Buffer.alloc(MB)); tick();
  const other = watched([plain], 5), hole = deep(plain); writeFileSync(join(hole, "hidden"), Buffer.alloc(MB));
  assert.match(other.over(), /cannot be measured/); assert.equal(other.close(), null); assert.equal(existsSync(hole), false, "it went whole"); assert.equal(existsSync(join(plain, "one")), true);
});

// Seen from outside the box while a step runs: the most its output folder held, the blocks of its files added up every millisecond or so by
// a process of its own, which no loop of the box can hold up.
const SEEN = 'const fs = require("node:fs"), dir = process.argv[1]; let most = 0; process.on("SIGTERM", () => { console.log(most); process.exit(0); });\n' +
  'const look = () => { let sum = 0; try { for (const name of fs.readdirSync(dir)) { try { sum += fs.lstatSync(dir + "/" + name).blocks * 512; } catch { /* gone */ } } } catch { /* gone */ } most = Math.max(most, sum); setImmediate(look); }; look();';
async function seenAtMost(folder, work) {
  const eye = spawn(process.execPath, ["-e", SEEN, folder], { stdio: ["ignore", "pipe", "inherit"] }); let said = ""; eye.stdout.on("data", (chunk) => { said += chunk; });
  await new Promise((next) => setTimeout(next, 200));
  try { return { done: await work(), most: await new Promise((done) => { eye.on("close", () => done(Number(said))); eye.kill("SIGTERM"); }) }; } finally { eye.kill("SIGKILL"); }
}

test("a step that reserves many files, each just under its limit, never holds more than 32 times its disk, seen from outside while it runs; without writing them it gets none", { skip: BOX, timeout: 120000 }, async () => {
  // 260 files of 8 MB less one block, 2 GB together: with the C library's way (posix_fallocate), and by asking the kernel itself, which a
  // step with its disk of 8 MB held all of in 6 ms before fallocate and its twins answered "not supported". The 32 is this test's own margin.
  const reserve = (how) => `python3 -c 'import os, sys, fcntl, struct
d = os.environ["OGYGIA_OUT"] + "/out/"; size = 8 * 1024 * 1024 - 4096; said = "all reserved"
try:
  for i in range(260):
    fd = os.open(d + str(i), os.O_CREAT | os.O_WRONLY); ${how}; os.close(fd)
except OSError as error: said = error.strerror
print(said, flush=True)'; sleep 15`;
  for (const [how, ends] of [["os.posix_fallocate(fd, 0, size)", "written"], ['fcntl.ioctl(fd, 0x4030582a, struct.pack("hhxxxxqqiI16x", 0, 0, 0, size, 0, 0))', "refused"]]) {
    const evidence = scratch("ev-"), said = []; mkdirSync(join(evidence, "out"));
    const { done: result, most } = await seenAtMost(join(evidence, "out"), () => runEntry(evidence, ["PATH"], [], { runtime: RUNTIME, say: (text) => said.push(text) })(
      { run: ["bash", "-c", reserve(how)], outputs: ["{evidence}/out/"], reads: [], limits: ROOM }, { timeoutMs: ends === "written" ? 20000 : 3000 }));
    assert.ok(most <= 32 * ROOM.diskMb * MB, `${how}: it held ${Math.round(most / MB)} MB at most, with a disk of ${ROOM.diskMb} MB`);
    if (ends === "written") { assert.match(result.over, /^it wrote more than its 8 MB and was ended/, said.join("")); assert.ok(most >= ROOM.diskMb * MB, "the C library wrote the blocks itself, so the look saw them"); }
    else { assert.equal(said.join(""), "| Operation not supported\n"); assert.ok(most < MB, `asked of the kernel itself, nothing is taken: ${most} bytes`); }
    assert.ok(lying(join(evidence, "out")) <= ROOM.diskMb * MB / 2 + MB, "and what it wrote too much of is removed");
  }
});

test("the looks at one step do not hold up the time limit of another: three steps end at their limits while a step with 100,000 files is looked at", { skip: BOX, timeout: 120000 }, async () => {
  const evidence = scratch("many-"), out = join(evidence, "out"); mkdirSync(out);
  assert.equal(spawnSync("python3", ["-c", 'import os, sys\nfor i in range(100000): os.close(os.open(sys.argv[1] + "/%d" % i, os.O_CREAT | os.O_WRONLY))', out]).status, 0);
  // one look at them on this loop, timed: what every look would cost the loop if it were made here
  const here = watched([out], 8), started = Date.now(); here.over(); const look = Date.now() - started; here.close();
  const run = (argv, timeoutMs, folder = scratch("ev-")) => runEntry(folder, ["PATH"], [], { runtime: RUNTIME, say: () => {} })({ run: argv, outputs: folder === evidence ? ["{evidence}/out/"] : [], reads: [], limits: ROOM }, { timeoutMs });
  const watched100k = run(["sleep", "4"], 30000, evidence); await new Promise((next) => setTimeout(next, 500));
  const limits = [700, 1000, 1300], timed = await Promise.all(limits.map((ms) => run(["sleep", "30"], ms)));
  assert.equal((await watched100k).code, 0);
  timed.forEach((one, at) => { assert.equal(one.timedOut, true); assert.ok(one.cost.wallMs - limits[at] < Math.max(150, look / 3), `a step with a limit of ${limits[at]} ms ended after ${one.cost.wallMs} ms; one look at the other step takes ${look} ms`); });
});

test("a clean-up that cannot finish in its time is said in the step's result: what stays of its outputs, its own folder, and that its outputs were not looked through", { skip: BOX }, async () => {
  const { result, out, steps } = await step('head -c 6000000 /dev/zero > "$OGYGIA_OUT/out/a"; head -c 6000000 /dev/zero > "$OGYGIA_OUT/out/b"; ln -s / "$OGYGIA_OUT/out/link"; echo x > "$TMPDIR/left"; sleep 15', { cleanMs: -1 });
  assert.match(result.over, /^it wrote more than its 8 MB and was ended/);
  assert.match(result.noted, /what it added was not looked through and stays \(not done after -0\.001 s\); its own folder \S+ stays: it is not empty after -0\.001 s: something keeps writing into it$/);
  assert.match(result.notPlain.unfinished, /^the look at its outputs was not done after/); assert.equal(existsSync(join(out, "a")), true); assert.equal(readdirSync(steps).length, 1, "its own folder stays, as the result says");
  const usual = await step('head -c 6000000 /dev/zero > "$OGYGIA_OUT/out/a"; head -c 6000000 /dev/zero > "$OGYGIA_OUT/out/b"; sleep 15');
  assert.match(usual.result.over, /^it wrote more than its 8 MB/); assert.equal(usual.result.noted, undefined, "with its 30 s nothing stays, and nothing is said"); assert.deepEqual(readdirSync(usual.steps), []);
});
