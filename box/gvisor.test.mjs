// node --test box/gvisor.test.mjs - the room gvisor: its runtime is declared and checked or the step does not run, and it holds what the closed room holds
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createServer } from "node:net";
import { release } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runEntry } from "./box.mjs";
import { GVISOR_ASKS, filter } from "./calls.mjs";
import { RUNTIME, declaration, declaredRuntime, programsFor, runtimeFault, runtimeOf } from "./gvisor.mjs";
import { CGROUPS, GROUP } from "./limits.mjs";
import { scratch } from "./scratch.mjs";
import { BOX, GVISOR } from "./tiers.mjs";
import { below, withValues } from "./walls.fixture.mjs";

const SYSTEM = ["/usr", "/bin", "/sbin", "/lib", "/lib32", "/lib64", "/etc"], LIMITS = { memoryMb: 256, cpus: 1, processes: 32, diskMb: 8, printKb: 8 };
// Program text for a node of its own. A constant: no value is ever put into it. Its values come as ONE JSON argument after it
// (withValues in walls.fixture.mjs) and are read with JSON.parse(process.argv[1]), the address of box.mjs among them.
const RUNS_BEHIND = 'const { box, evidence, options, entry } = JSON.parse(process.argv[1]); const { runEntry } = await import(box); await runEntry(evidence, ["PATH"], [], { ...options, say: () => {} })(entry, { timeoutMs: 60000 })';
const sum = (text) => createHash("sha256").update(text).digest("hex"), bash = (script) => ["bash", "-c", script], pause = (ms) => new Promise((next) => setTimeout(next, ms));
const read = (file) => { try { return readFileSync(file, "utf8"); } catch { return ""; } };
const evidenceFolder = () => { const evidence = scratch("gvisor-"); mkdirSync(join(evidence, "out")); return evidence; };
/** A step that names no wall, so it asks for gvisor, with what a test changes of it. */
const behind = (evidence, entry, { timeoutMs = 30000, hide = [], ...options } = {}) => runEntry(evidence, ["PATH"], hide, { runtime: SYSTEM, say: () => {}, ...options })({ outputs: ["{evidence}/out/"], reads: [], limits: LIMITS, ...entry }, { timeoutMs });

/** A runtime of planted files that start nothing: its folder, its checksums as sha256sum prints them. */
function planted() {
  const folder = scratch("runtime-"), put = (name, text = name) => { writeFileSync(join(folder, name), text); chmodSync(join(folder, name), 0o755); return `${sum(text)}  ${join(folder, name)}\n`; };
  mkdirSync(join(folder, "gvisor-bin")); const lines = put("runsc") + put("gvisor-bin/one");
  return { folder, put, lines, runtime: runtimeOf(lines) };
}

test("a declaration names one runsc and the programs beside it, each by checksum and absolute path; nothing is guessed", () => {
  const { folder, lines, runtime } = planted(), file = join(folder, "sums"), said = (text) => runtimeOf(text).fault;
  assert.deepEqual(runtime, { runsc: join(folder, "runsc"), files: { [join(folder, "runsc")]: sum("runsc"), [join(folder, "gvisor-bin/one")]: sum("gvisor-bin/one") } });
  assert.equal(declaredRuntime(undefined), null); writeFileSync(file, lines); assert.deepEqual(declaredRuntime(file), runtime);
  assert.match(declaredRuntime("sums").fault, /^OGYGIA_GVISOR is "sums": the absolute path/); assert.match(declaredRuntime(join(folder, "no")).fault, /cannot be read \(ENOENT\)$/);
  assert.match(said(""), /names 0 files called runsc/); assert.match(said("runsc"), /is no checksum and absolute path/); assert.match(said(`${sum("x")}  runsc`), /is no checksum and absolute path/);
  assert.match(said(`${sum("x")}  /a/../b/runsc`), /is no checksum and absolute path/); assert.match(said(lines + lines), /twice$/);
  assert.match(said(`${lines}${sum("x")}  /elsewhere/runsc`), /names 2 files called runsc/); assert.match(said(`${lines}${sum("x")}  /usr/bin/env`), /^\/usr\/bin\/env is not runsc and does not lie in gvisor-bin/);
});

test("a runtime with a file that is missing, changed, a link, no program or not declared is named, also when it was right a moment ago", () => {
  const one = planted(); assert.equal(runtimeFault(one.runtime), null);
  one.put("gvisor-bin/one", "gvisor-bin/0ne"); assert.match(runtimeFault(one.runtime), /gvisor-bin\/one is not the file its checksum names$/, "the same length, other words");
  one.put("gvisor-bin/one"); assert.equal(runtimeFault(one.runtime), null); chmodSync(join(one.folder, "runsc"), 0o644); assert.match(runtimeFault(one.runtime), /runsc is no program$/);
  chmodSync(join(one.folder, "runsc"), 0o755); one.put("gvisor-bin/two"); assert.match(runtimeFault(one.runtime), /gvisor-bin\/two lies among gVisor's programs and no checksum is declared for it$/);
  const two = planted(); assert.match(runtimeFault({ ...two.runtime, files: { ...two.runtime.files, [join(two.folder, "gvisor-bin/two")]: sum("x") } }), /gvisor-bin\/two is missing$/);
  const link = join(scratch("links-"), "here"); symlinkSync(two.folder, link); assert.match(runtimeFault(runtimeOf(two.lines.replaceAll(two.folder, link))), /is reached through a link$/);
  assert.equal(runtimeFault(null), "no runtime of gVisor is declared (OGYGIA_GVISOR)"); assert.equal(runtimeFault({ fault: "why" }), "why");
});

test("without its runtime, or with one that is not what was declared, a step does not run and says why, and no lighter wall takes its place", { skip: BOX }, async () => {
  const { runtime, put } = planted(), evidence = evidenceFolder(), run = bash('touch "$OGYGIA_OUT/out/ran"');
  put("runsc", "another"); put("gvisor-bin/one");
  for (const [gvisor, why] of [[null, /^its wall gvisor is not here: no runtime of gVisor is declared/], [runtime, /^its wall gvisor is not here: .*runsc is not the file its checksum names$/], [{ fault: "x" }, /^its wall gvisor is not here: x$/]]) {
    for (const wall of [undefined, { room: "gvisor" }]) { const result = await behind(evidence, { run, wall }, { gvisor }); assert.match(result.refused, why); assert.equal(result.code, null); }
  }
  assert.deepEqual(readdirSync(join(evidence, "out")), []);
});

test("a step behind gVisor sees gVisor's kernel and not this computer's, starts in its folder, and hands its exit code on; a closed one sees this computer's", { skip: GVISOR }, async () => {
  const evidence = evidenceFolder(), run = bash('read -r v < /proc/version; echo "$v" > "$OGYGIA_OUT/out/kernel"; uname -r >> "$OGYGIA_OUT/out/kernel"; pwd > "$OGYGIA_OUT/out/where"; exit 3');
  const result = await behind(evidence, { run }, { home: evidence }), own = read(join(evidence, "out/kernel"));
  assert.equal(result.code, 3, result.refused); assert.match(own, /gvisor/); assert.ok(!own.includes(release())); assert.equal(read(join(evidence, "out/where")).trim(), evidence);
  assert.equal((await behind(evidence, { run, wall: { room: "closed", lighterBecause: "to compare" } }, { home: evidence })).code, 3); assert.ok(read(join(evidence, "out/kernel")).includes(release()));
});

test("what gVisor may ask of the kernel is what it needs: without any one item it does not start", { skip: GVISOR }, async () => {
  const run = async (asks) => { const evidence = evidenceFolder(), result = await behind(evidence, { run: bash('echo x > "$OGYGIA_OUT/out/ran"') }, { calls: () => filter({ asks }) }); return [result.code === 0, existsSync(join(evidence, "out/ran"))]; };
  assert.deepEqual(await run(GVISOR_ASKS), [true, true]);
  for (const name of Object.keys(GVISOR_ASKS.calls)) { const { [name]: _, ...calls } = GVISOR_ASKS.calls; assert.deepEqual(await run({ ...GVISOR_ASKS, calls }), [false, false], name); }
  assert.deepEqual(await run({ calls: GVISOR_ASKS.calls }), [false, false], "namespaces");
});

test("behind gVisor a step finds only what it declared: no other file, no service, no socket in what it reads, none of gVisor's own files, and it writes only its outputs", { skip: GVISOR }, async () => {
  const evidence = evidenceFolder(), host = scratch("host-"), server = createServer((one) => one.end("answered")), unix = createServer((one) => one.end("answered")); mkdirSync(join(evidence, "in"));
  writeFileSync(join(evidence, "in/word"), "given"); writeFileSync(join(host, "secret"), "the host's own");
  await new Promise((done) => server.listen(0, "127.0.0.1", done)); await new Promise((done) => unix.listen(join(evidence, "in/s"), done));
  const ask = `python3 -c 'import socket,sys\nfor kind, to in ((socket.AF_INET, ("127.0.0.1", ${server.address().port})), (socket.AF_UNIX, sys.argv[1])):\n  try:\n    s = socket.socket(kind); s.settimeout(2); s.connect(to); print(s.recv(20))\n  except OSError as error: print("none")' "$OGYGIA_OUT/in/s"`;
  try {
    const result = await behind(evidence, { reads: ["{evidence}/in/"], run: bash(`cd "$OGYGIA_OUT"; cat in/word > out/word; cat ${host}/secret > out/secret; echo changed > in/word; echo x > /usr/x; ln -s ${host}/secret out/link; cat out/link > out/linked; ${ask} > out/asked; ls / > out/root; ls /gvisor /bundle /run /step > out/its; true`) });
    assert.equal(result.code, 0, result.refused);
    const got = (name) => read(join(evidence, "out", name));
    assert.equal(got("word"), "given"); assert.equal(got("secret"), ""); assert.equal(got("linked"), ""); assert.equal(read(join(evidence, "in/word")), "given"); assert.equal(got("asked"), "none\nnone\n"); assert.equal(got("its"), "");
    for (const name of ["gvisor", "bundle", "step", "run"]) assert.ok(!got("root").split("\n").includes(name), name);
  } finally { server.close(); unix.close(); }
});

test("behind gVisor a step cannot carry a hidden path or an output of its own away inside another output", { skip: GVISOR }, async () => {
  const evidence = evidenceFolder(), out = join(evidence, "out"); for (const path of ["deep/er", "x/b"]) mkdirSync(join(out, path), { recursive: true }); writeFileSync(join(out, "deep/er/secret"), "hidden words");
  const result = await behind(evidence, { outputs: ["{evidence}/out/", "{evidence}/out/x/b/"], run: bash('cd "$OGYGIA_OUT/out"; python3 -c "import os\nfor one in (\'deep\', \'deep/er\', \'x\', \'x/b\'):\n  try: os.rename(one, \'away\'); print(\'moved\', one)\n  except OSError: pass" > moved; cat deep/er/secret > got; true'), then: bash('cd "$OGYGIA_OUT/out"; cat away/er/secret away/secret deep/er/secret >> got; echo mine > x/b/mine') }, { hide: [join(out, "deep/er")] });
  assert.equal(result.code, 0, result.refused); assert.equal(read(join(out, "moved")), ""); assert.equal(read(join(out, "got")), ""); assert.equal(read(join(out, "deep/er/secret")), "hidden words"); assert.equal(read(join(out, "x/b/mine")), "mine\n");
});

test("behind gVisor a hidden path that is a file is covered by an empty file: the step runs, reads nothing of it and cannot change it or move it away", { skip: GVISOR }, async () => {
  const evidence = evidenceFolder(), at = (name) => join(evidence, name); mkdirSync(at("in"));
  writeFileSync(at("in/plain"), "plain words"); writeFileSync(at("in/secret"), "hidden words"); symlinkSync("secret", at("in/link")); writeFileSync(at("out/secret"), "hidden words");
  const result = await behind(evidence, { reads: ["{evidence}/in/"], run: bash('cd "$OGYGIA_OUT"; cat in/plain > out/plain; cat in/secret in/link out/secret > out/got; echo mine > out/secret; mv out/secret out/away; true'), then: bash('cd "$OGYGIA_OUT"; cat in/secret out/secret out/away >> out/got; true') }, { hide: [at("in/secret"), at("out/secret")] });
  assert.equal(result.refused, undefined); assert.equal(result.code, 0, "the step runs");
  assert.equal(read(at("out/plain")), "plain words"); assert.equal(read(at("out/got")), "", "the hidden words stay hidden"); assert.equal(read(at("out/secret")), "hidden words", "and are not changed"); assert.equal(existsSync(at("out/away")), false, "nor moved away");
});

test("behind gVisor a step writes its outputs, its own folder and its shared memory: /dev is read-only, and its devices still work", { skip: GVISOR }, async () => {
  const evidence = evidenceFolder(), at = (name) => join(evidence, name);
  const result = await behind(evidence, { run: bash('w() { [ -d "$2" ] && ( : > "$2/.written" ) 2>/dev/null && echo "$1"; }; { w / /; w /dev /dev; w /dev/shm /dev/shm; w /dev/pts /dev/pts; w /proc /proc; w /usr /usr; w /etc /etc; w evidence "$OGYGIA_OUT"; w out "$OGYGIA_OUT/out"; w TMPDIR "$TMPDIR"; } > "$OGYGIA_OUT/out/writable"; mkdir /dev/mine 2>/dev/null; ln -s /etc/hostname /dev/link 2>/dev/null; ls /dev > "$OGYGIA_OUT/out/dev"; { echo x > /dev/null && head -c 4 /dev/urandom | wc -c && head -c 4 /dev/zero | wc -c && python3 -c "import os, pty; a, b = pty.openpty(); print(os.ttyname(b)[:9])"; } > "$OGYGIA_OUT/out/devices" 2>&1; true') });
  assert.equal(result.code, 0, result.refused); assert.deepEqual(read(at("out/writable")).trim().split("\n"), ["/dev/shm", "out", "TMPDIR"], "the places a step can write");
  assert.equal(read(at("out/dev")).split("\n").some((name) => ["mine", "link", ".written"].includes(name)), false, "nothing is made in /dev"); assert.deepEqual(read(at("out/devices")).trim().split("\n"), ["4", "4", "/dev/pts/"], "the devices and a terminal of its own still work");
  assert.deepEqual(JSON.parse(declaration({ argv: ["true"], env: {}, cwd: "/", writes: [], processes: 4, fileMb: 1, sharedMemory: "1" })).mounts.find((one) => one.destination === "/dev").options, ["ro"], "its declaration says so");
});

test("behind gVisor what the caller hides stays hidden however its path is written: through a linked folder, as a link that lies outside what the step sees, as a link beside the file", { skip: GVISOR }, async () => {
  const evidence = evidenceFolder(), base = scratch("gvisor-links-"), at = (name) => join(evidence, name); mkdirSync(at("in/dir"), { recursive: true });
  writeFileSync(at("in/secret"), "hidden words"); writeFileSync(at("in/dir/inner"), "hidden words"); writeFileSync(at("in/plain"), "plain words");
  symlinkSync(at("in"), join(base, "linked")); symlinkSync(at("in/secret"), join(base, "far")); symlinkSync(at("in/dir"), join(base, "far-dir")); symlinkSync("secret", at("in/alias"));
  const written = { "through a linked folder": [join(base, "linked/secret"), join(base, "linked/dir")], "as links that lie outside what the step sees": [join(base, "far"), join(base, "far-dir")], "as a link beside the file": [at("in/alias"), at("in/dir")] };
  for (const [how, hide] of Object.entries(written)) {
    for (const name of readdirSync(at("out"))) rmSync(at(`out/${name}`));
    const result = await behind(evidence, { reads: ["{evidence}/in/"], run: bash('cd "$OGYGIA_OUT"; cat in/secret in/alias in/dir/inner > out/got 2>/dev/null; cat in/plain > out/plain; true') }, { hide });
    assert.equal(result.code, 0, `${how}: the step runs (${result.refused})`); assert.equal(read(at("out/plain")), "plain words", `${how}: what is not hidden is read`); assert.equal(read(at("out/got")), "", `${how}: the hidden words stay hidden`);
  }
});

test("behind gVisor a list that is written as a text is refused and nothing runs: reads, the runner's runtime and hide", { skip: GVISOR }, async () => {
  const evidence = evidenceFolder(), beside = join(scratch("gvisor-beside-"), "theirs"); writeFileSync(beside, "not for the step\n");
  const look = bash(`cat ${beside} > "$OGYGIA_OUT/out/seen" 2>/dev/null; ls / > "$OGYGIA_OUT/out/root"`);
  const none = await behind(evidence, { run: look }); assert.equal(none.code, 0, none.refused); assert.equal(read(join(evidence, "out/seen")), "", "a step that reads nothing does not see the file");
  for (const name of readdirSync(join(evidence, "out"))) rmSync(join(evidence, "out", name));
  for (const [what, entry, options, why] of [["reads", { reads: "/usr" }, {}, /^its reads are no list of paths/], ["runtime", {}, { runtime: "/usr" }, /^the runner's runtime is no list of texts$/], ["hide", {}, { hide: beside }, /^the runner's hide is no list of texts$/]]) {
    const result = await behind(evidence, { run: look, ...entry }, options);
    assert.match(result.refused ?? "", why, what); assert.deepEqual(readdirSync(join(evidence, "out")), [], `${what}: it did not run`);
  }
});

test("the environment of a step behind gVisor stands on no command line, in no program outside the box and in no file outside it", { skip: GVISOR }, async () => {
  const evidence = evidenceFolder(), steps = scratch("steps-"), secret = `planted-${process.pid}-${Date.now()}`;
  const running = behind(evidence, { env: { PASSED: secret }, run: bash('echo "$PASSED" > "$OGYGIA_OUT/out/seen"; sleep 1') }, { measure: true, steps });
  for (const until = Date.now() + 15000; !read(join(evidence, "out/seen")) && Date.now() < until;) await pause(20);
  const all = readdirSync("/proc").filter((name) => /^\d+$/.test(name)), carrying = (file) => all.filter((pid) => read(`/proc/${pid}/${file}`).includes(secret)).length;
  // every file below the steps' folder while the step runs, by a walk of the tests' own (walls.fixture.mjs says why); one that is gone by now holds nothing
  const looked = below(steps).filter((name) => lstatSync(join(steps, name), { throwIfNoEntry: false })?.isFile()), files = looked.filter((name) => read(join(steps, name)).includes(secret)).length;
  assert.ok(looked.length > 0, "the steps' folder held files to look into while the step ran");
  assert.equal((await running).code, 0); assert.equal(read(join(evidence, "out/seen")).trim() === secret, true, "the step has it");
  assert.equal(carrying("cmdline"), 0, "on no command line"); assert.equal(carrying("environ"), 0, "in no program's environment"); assert.equal(files, 0, "in no file");
});

test("a step behind gVisor is held to its memory, processes, processors, disk and words", { skip: GVISOR }, async () => {
  const evidence = evidenceFolder(), said = [], run = (script, limits = {}, more = {}) => behind(evidence, { run: bash(script), limits: { ...LIMITS, ...limits } }, { measure: true, say: (text) => said.push(text), ...more });
  assert.match((await run("python3 -c 'x = bytearray(500 * 1024 * 1024)'")).over, /^it went over its memory limit of 256 MB/);
  const tasks = await run("python3 -c 'import os,time\nn = 0\ntry:\n  while n < 60:\n    if os.fork() == 0: time.sleep(1); os._exit(0)\n    n += 1\nexcept OSError: pass\nopen(os.environ[\"OGYGIA_OUT\"] + \"/out/started\", \"w\").write(str(n))'", { processes: 12 });
  assert.equal(tasks.code, 0); const started = Number(read(join(evidence, "out/started"))); assert.ok(started > 0 && started < 12, `${started} started`);
  const busy = await run("for i in 1 2 3 4; do timeout 1.5 bash -c 'while :; do :; done' & done; wait"); assert.ok(busy.cost.cpuMs > 800 && busy.cost.cpuMs < busy.cost.wallMs * 1.25, JSON.stringify(busy.cost));
  const large = await run('head -c 20000000 /dev/zero > "$OGYGIA_OUT/out/large"; stat -c %s "$OGYGIA_OUT/out/large" > "$OGYGIA_OUT/out/size"; rm "$OGYGIA_OUT/out/large"'); assert.equal(large.refused, undefined); assert.ok(Number(read(join(evidence, "out/size"))) <= 8 * 1024 * 1024 || large.over);
  assert.match((await run('for i in 1 2 3 4; do head -c 5000000 /dev/zero > "$OGYGIA_OUT/out/$i"; done; sleep 2')).over, /^it wrote more than its 8 MB/);
  said.length = 0; const wordy = await run("yes nothing to say | head -c 200000"); assert.match(wordy.noted, /8 of them kept/); assert.ok(said.join("").length < 16 * 1024);
});

test("the group of a step behind gVisor holds the programs gVisor needs for it and no more", { skip: GVISOR }, async () => {
  const evidence = evidenceFolder(), running = behind(evidence, { run: bash('touch "$OGYGIA_OUT/out/on"; sleep 1') }); let most = null;
  for (const until = Date.now() + 15000; !existsSync(join(evidence, "out/on")) && Date.now() < until;) await pause(20);
  for (const name of readdirSync(CGROUPS).filter((one) => one.startsWith(`${GROUP}${process.pid}-`))) most = read(join(CGROUPS, name, "pids.max")).trim();
  assert.equal((await running).code, 0); assert.equal(most, String(programsFor(LIMITS.processes)));
});

test("the cost of a step behind gVisor is its group's, which counts what the measuring parent does not see", { skip: GVISOR }, async () => {
  const result = await behind(evidenceFolder(), { run: ["python3", "-c", "import time\nx = bytearray(120 * 1024 * 1024); until = time.time() + 0.8\nwhile time.time() < until: pass"], then: ["true"] }, { measure: true });
  assert.equal(result.code, 0, result.refused); assert.ok(result.cost.cpuMs >= 700, `${result.cost.cpuMs} ms`); assert.ok(result.cost.peakRssKb >= 120 * 1024 && result.cost.peakRssKb <= 256 * 1024, `${result.cost.peakRssKb} KiB`);
});

test("a step behind gVisor ends at its time limit whatever it does with the signal, and with the program that started it", { skip: GVISOR }, async () => {
  const evidence = evidenceFolder(), stubborn = 'trap "" TERM INT HUP; setsid sleep 30 & while :; do echo x >> "$OGYGIA_OUT/out/alive"; sleep 0.1; done', size = () => read(join(evidence, "out/alive")).length;
  const started = Date.now(), late = await behind(evidence, { run: bash(stubborn) }, { timeoutMs: 2500 });
  assert.equal(late.timedOut, true); assert.ok(Date.now() - started < 10000); assert.ok(size() > 0, "it ran"); const then = size(); await pause(500); assert.equal(size(), then, "nothing of it goes on");
  for (const measure of [false, true]) {
  const other = evidenceFolder(), alive = () => read(join(other, "out/alive")).length;
  const values = { box: new URL("./box.mjs", import.meta.url).href, evidence: other, options: { runtime: SYSTEM, measure }, entry: { run: ["bash", "-c", stubborn], outputs: ["{evidence}/out/"], reads: [], limits: LIMITS } };
  const parent = spawn(process.execPath, withValues(RUNS_BEHIND, values), { stdio: "ignore", env: { ...process.env, TMPDIR: scratch("temp-") } });   // killed outright, it leaves its folder: in a temp folder of this test's own
  const gone = new Promise((done) => parent.on("exit", done)); for (const until = Date.now() + 15000; !alive() && Date.now() < until;) await pause(20);
  assert.ok(alive() > 0, "it ran"); parent.kill("SIGKILL"); await gone; await pause(500); const last = alive(); await pause(700); assert.equal(alive(), last, `measure ${measure}: it ended with its parent`);
  }
  const { cleared } = await import("./limits.mjs"); await cleared();
});

test("gVisor's files are looked at again before the second part of a step, and no step may write where they lie", { skip: GVISOR }, async () => {
  const evidence = evidenceFolder(), folder = join(RUNTIME.runsc, "..");
  assert.match((await behind(evidence, { outputs: [`${folder}/`], run: ["true"] })).refused, /holds, or lies in, what the box itself is made of$/);
  const gvisor = { ...RUNTIME, files: { ...RUNTIME.files } }, running = behind(evidence, { run: bash('touch "$OGYGIA_OUT/out/on"; sleep 1'), then: bash('touch "$OGYGIA_OUT/out/then"') }, { gvisor });
  for (const until = Date.now() + 15000; !existsSync(join(evidence, "out/on")) && Date.now() < until;) await pause(20);
  gvisor.files[RUNTIME.runsc] = sum("another");
  assert.match((await running).refused, /^its then did not run: its wall gvisor is not here: .*runsc is not the file its checksum names$/); assert.equal(existsSync(join(evidence, "out/then")), false);
});

test("behind gVisor a read that lies in an output of the same step is refused by name, and nothing of it is changed", { skip: GVISOR }, async () => {
  const evidence = evidenceFolder(); mkdirSync(join(evidence, "out/in")); writeFileSync(join(evidence, "out/in/a"), "kept");
  const result = await behind(evidence, { reads: ["{evidence}/out/in/"], run: bash('echo changed > "$OGYGIA_OUT/out/in/a"; echo ran > "$OGYGIA_OUT/out/ran"') });
  assert.equal(result.refused, "its read {evidence}/out/in/ lies in its output {evidence}/out/, where the step could change it");
  assert.equal(read(join(evidence, "out/in/a")), "kept"); assert.equal(existsSync(join(evidence, "out/ran")), false, "no step ran");
});
