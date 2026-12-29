// node --test box/box.test.mjs - the box alone: what closes one step, with nothing of a program that runs steps through it
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, rmdirSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, isAbsolute, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CGROUPS, GROUP, SPACE, cleared } from "./limits.mjs";
import { HOME, PROC_KEPT, hiddenOf, outputOf, procCovered, readOf, runEntry, sandboxed, stepEnv, walled } from "./box.mjs";
import { readResult } from "./result.mjs";
import { scratch } from "./scratch.mjs";
import { BOX } from "./tiers.mjs";
import { program } from "./walls.mjs";
import { NO_BWRAP, bubblewrap, triedElsewhere, withValues } from "./walls.fixture.mjs";

const RUNTIME = ["/usr", "/bin", "/sbin", "/lib", "/lib32", "/lib64", "/etc"], LIMITS = { memoryMb: 256, cpus: 1, processes: 32, diskMb: 8, printKb: 8 };
const CLOSED = { room: "closed", lighterBecause: "a test of the box" };
const lines = (file) => readFileSync(file, "utf8").trim().split("\n");
// Program texts for a node of its own. Each is a constant: no value is ever put into it. Its values come as ONE JSON argument after it
// (withValues in walls.fixture.mjs) and are read with JSON.parse(process.argv[1]), the address of the file it imports among them.
const SAYS_ITS_VALUES = "console.log(JSON.stringify(JSON.parse(process.argv[1])));";
const BOX_FILE = new URL("./box.mjs", import.meta.url).href;
const RUNS = 'const { box, options, entry } = JSON.parse(process.argv[1]); const { runEntry } = await import(box); await runEntry(null, ["PATH"], [], options)(entry, { timeoutMs: 20000 });';
const RUNS_DEAF_TO_CTRL_C = 'process.on("SIGINT", () => {}); const { box, options, entry } = JSON.parse(process.argv[1]); const { runEntry } = await import(box); const result = await runEntry(null, ["PATH"], [], { ...options, say: () => {} })(entry, { timeoutMs: 20000 }); process.exitCode = result.code === 0 ? 7 : 1;';
const RUNS_FIFTY = `import { readdirSync } from "node:fs"; const { box, options, entry } = JSON.parse(process.argv[1]); const { runEntry } = await import(box); let ran = 0;
    for (let n = 0; n < 50; n++) ran += (await runEntry(null, ["PATH"], [], options)(entry, { timeoutMs: 20000 })).code === 0 ? 1 : 0;
    runEntry(null, ["PATH"], [], options); console.log(JSON.stringify({ ran, left: readdirSync(process.env.TMPDIR) }));`;
const MAKES_A_GROUP = `import { dirname } from "node:path"; const { limits } = JSON.parse(process.argv[1]); const { grouped } = await import(limits); const group = grouped({ memoryMb: 64, cpus: 1, processes: 8 });
    console.log(JSON.stringify({ path: dirname(group.kills), pid: process.pid })); process.stdin.resume(); process.stdin.on("end", async () => { await group.close(); });`;

/** The files a module reads, and theirs, as paths in this tree; node's own library is no file. */
function reached(start) {
  const seen = new Set(), next = [fileURLToPath(new URL(start, import.meta.url))];
  for (let file; (file = next.pop());) {
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, name] of readFileSync(file, "utf8").matchAll(/^import [^;]*?from "([^"]+)"/gm)) if (!name.startsWith("node:")) next.push(join(dirname(file), name));
  }
  return [...seen].map((file) => relative(HOME, file)).sort();
}

test("the box reads node's own library and its own files, nothing else", () => {
  assert.deepEqual(reached("./box.mjs"), ["box/box.mjs", "box/calls.mjs", "box/gvisor.mjs", "box/limits.mjs", "box/room.mjs", "box/scratch.mjs", "box/walls.mjs"]);
  assert.deepEqual(reached("./doctor.mjs"), ["box/box.mjs", "box/calls.mjs", "box/doctor.mjs", "box/gvisor.mjs", "box/limits.mjs", "box/room.mjs", "box/scratch.mjs", "box/walls.mjs"], "and its doctor");
  assert.deepEqual(reached("./delegated.mjs"), ["box/delegated.mjs"], "delegated.mjs reads node's own library only");
  assert.deepEqual(reached("./tiers.mjs"), ["box/box.mjs", "box/calls.mjs", "box/doctor.mjs", "box/gvisor.mjs", "box/limits.mjs", "box/room.mjs", "box/scratch.mjs", "box/tiers.mjs", "box/walls.mjs"], "and the tiers of its tests");
});

test("the box and its tests name no file outside box/, not even in a string, and load no package", (t) => {
  const box = ["box/box.mjs", "box/calls.mjs", "box/gvisor.mjs", "box/limits.mjs", "box/room.mjs", "box/walls.mjs", "box/scratch.mjs", "box/doctor.mjs", "box/delegated.mjs", "box/tiers.mjs", "box/example.mjs", "box/result.mjs"];
  const tests = ["box/box.test.mjs", "box/calls.test.mjs", "box/doctor.test.mjs", "box/example.test.mjs", "box/gvisor.test.mjs", "box/limits.test.mjs", "box/result.test.mjs", "box/room.test.mjs", "box/walls.fixture.mjs", "box/walls.test.mjs"];
  const text = (file) => readFileSync(join(HOME, file), "utf8");
  // a file beside these lists lies in no repository; where box/ lies without one, it is held to the same as the rest
  const beside = readdirSync(join(HOME, "box")).map((name) => `box/${name}`).filter((file) => ![...box, ...tests].includes(file)), all = [...box, ...tests, ...beside], code = all.filter((file) => file.endsWith(".mjs"));
  if (existsSync(join(HOME, ".github"))) assert.deepEqual(beside, [], "every file of the box is in these lists"); else t.diagnostic(`box/ lies here without its repository, with ${beside.length} file(s) beside its own`);
  const named = code.flatMap((file) => [...text(file).matchAll(/["'`](\.\.?\/[^"'`\s]+\.[a-z]+)["'`]/g)].map(([, name]) => relative(HOME, join(HOME, dirname(file), name))));
  assert.deepEqual([...new Set(named)].filter((file) => !all.includes(file)), []);
  assert.deepEqual(code.filter((file) => file !== "box/box.test.mjs" && /createRequire|\brequire\(\s*["'`](?!node:)|\bimport\(\s*["'`](?!node:|\.)/.test(text(file))), [], "no package, and nothing loaded by a name that is not written there");
});

test("no test builds program text out of values: the text a test hands to a node of its own is a constant, and its values go in as one JSON argument after it", () => {
  const files = readdirSync(join(HOME, "box")).filter((name) => name.endsWith(".test.mjs") || name.endsWith(".fixture.mjs")), text = (name) => readFileSync(join(HOME, "box", name), "utf8");
  // the words that start such a node are written once, in the fixture's withValues; a test names them nowhere itself
  const words = ["\"--input-type=module\"", "\"-e\""].join(", ");
  assert.deepEqual(files.filter((name) => text(name).includes(words)), ["walls.fixture.mjs"], "only the fixture writes the words that start such a node");
  assert.equal(text("walls.fixture.mjs").split(words).length, 2, "and writes them once");
  // its first argument is a constant of the test file, by its name in capitals, and no line of a test puts a value into text that imports
  const calls = files.flatMap((name) => [...text(name).matchAll(/withValues\(([^,)]*)/g)].map(([, first]) => `${name}: ${first}`));
  assert.ok(calls.length >= 15, `${calls.length} places start a node with program text`); assert.deepEqual(calls.filter((one) => !/: [A-Z][A-Z_0-9]*$/.test(one)), [], "each hands over a constant");
  const imports = ["await import", "("].join(""), puts = ["$", "{"].join("");   // written in parts, so that this line is not one of them
  const built = files.flatMap((name) => text(name).split("\n").filter((line) => line.includes(imports) && line.includes(puts)).map((line) => `${name}: ${line.trim().slice(0, 60)}`));
  assert.deepEqual(built, [], "no line that imports has a value put into its text");
  const made = spawnSync(process.execPath, withValues(SAYS_ITS_VALUES, { box: "a \"quoted\" word, a line\nbreak, \u2028 and </script>", list: [1, null] }), { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr); assert.deepEqual(JSON.parse(made.stdout), { box: "a \"quoted\" word, a line\nbreak, \u2028 and </script>", list: [1, null] }, "the values arrive as they were, whatever letters they hold");
});

test("a step closed by the box alone gets its temp folder and its evidence, and its own folder holds its temp folder only", { skip: BOX }, async () => {
  const evidence = scratch("box-"), steps = scratch("steps-"); mkdirSync(join(evidence, "out"));
  // variables of the caller's own, set here for this step and not passed on
  const theirs = { CALLER_URL: "http://localhost:1/", CALLER_LIMIT: "100", CALLER_COUNT: "3" }; Object.assign(process.env, theirs);
  const result = await runEntry(evidence, ["PATH"], [], { runtime: RUNTIME, steps })({ run: ["bash", "-c", 'env > "$OGYGIA_OUT/out/env"; ls -A "$TMPDIR/.." > "$OGYGIA_OUT/out/own"'],
    outputs: ["{evidence}/out/"], reads: [], limits: LIMITS, wall: CLOSED }, { timeoutMs: 20000 }).finally(() => { for (const name of Object.keys(theirs)) delete process.env[name]; });
  assert.equal(result.code, 0, result.refused); assert.equal(result.noted, undefined);
  const names = lines(join(evidence, "out/env")).map((line) => line.split("=")[0]);
  for (const name of ["TMPDIR", "OGYGIA_OUT", "PATH"]) assert.ok(names.includes(name), `${name} reaches the step`);
  for (const name of Object.keys(theirs)) assert.ok(!names.includes(name), `${name} is a caller's, not the box's`);
  assert.deepEqual(lines(join(evidence, "out/own")), ["tmp"]);
});

test("TMPDIR and OGYGIA_OUT are the box's own: passing one or declaring one for a step is refused", () => {
  for (const name of ["TMPDIR", "OGYGIA_OUT"]) {
    assert.throws(() => stepEnv(["PATH", name], {}), new RegExp(`${name} is the box's own and never reaches a step`));
    assert.throws(() => stepEnv(["PATH"], { [name]: "/tmp/x" }), new RegExp(`${name} is the box's own`));
  }
  assert.deepEqual(stepEnv(["PATH", "NOT_SET_ANYWHERE"], { A: "1" }, { PATH: "/bin", OTHER: "x" }), { PATH: "/bin", A: "1" });
});

test("wrong input is refused with a sentence, never thrown and never run: no command, a command that is a text, no time limit, a folder that is not there, the box's own names in the environment", async () => {
  const evidence = scratch("box-"), steps = scratch("steps-"), gone = join(evidence, "not-there"); mkdirSync(join(evidence, "out"));
  const good = { run: ["true"], outputs: ["{evidence}/out/"], reads: [], limits: LIMITS, wall: CLOSED }, time = { timeoutMs: 20000 };
  const runner = (options = {}, folder = evidence, passEnv = ["PATH"]) => runEntry(folder, passEnv, [], { runtime: RUNTIME, steps, say: () => {}, ...options });
  const run = /^its run is no list of at least one text/, limit = /^it names no time limit: timeoutMs must be a whole number of milliseconds from 1 to 2147483647/;
  const cases = [
    ["no run", () => runner()({ ...good, run: undefined }, time), run], ["a run that is a text", () => runner()({ ...good, run: "true" }, time), run], ["an empty run", () => runner()({ ...good, run: [] }, time), run],
    ["a run with a word that is no text", () => runner()({ ...good, run: ["true", 5] }, time), run], ["a run whose command is empty", () => runner()({ ...good, run: [""] }, time), run],
    ["a run with a NUL in a word", () => runner()({ ...good, run: ["true", "a\0b"] }, time), run], ["a then that is a text", () => runner()({ ...good, then: "true" }, time), /^its then is no list of at least one text/],
    ["no time limit", () => runner()(good, {}), limit], ["the second argument left out", () => runner()(good), limit], ["a time limit of 0", () => runner()(good, { timeoutMs: 0 }), limit],
    ["a time limit that is no whole number", () => runner()(good, { timeoutMs: 1.5 }), limit], ["a time limit that is a text", () => runner()(good, { timeoutMs: "1000" }), limit],
    ["a time limit node's timer cannot hold", () => runner()(good, { timeoutMs: 2 ** 31 }), limit],
    ["no step at all", () => runner()(undefined, time), /^a step is declared as an object/], ["a step that is a text", () => runner()("true", time), /^a step is declared as an object/],
    ["an evidence folder that is not there", () => runner({}, gone)(good, time), /^the evidence folder .*not-there cannot be used \(ENOENT\)$/],
    ["a tree that is not there", () => runner({ home: gone })(good, time), /^the tree .*not-there cannot be used \(ENOENT\)$/], ["a checkout that is not there", () => runner({ repo: gone })(good, time), /^the checkout .*not-there cannot be used \(ENOENT\)$/],
    ["TMPDIR declared for the step", () => runner()({ ...good, env: { TMPDIR: "/tmp/x" } }, time), /^TMPDIR is the box's own and never reaches a step$/],
    ["OGYGIA_OUT passed on by the runner", () => runner({}, evidence, ["PATH", "OGYGIA_OUT"])(good, time), /^OGYGIA_OUT is the box's own and never reaches a step$/],
  ];
  const mine = () => readdirSync(CGROUPS).filter((name) => name.startsWith(`${GROUP}${process.pid}-`)), before = mine();
  for (const [name, call, why] of cases) {
    const result = await call().catch((error) => ({ thrown: String(error) }));
    assert.equal(result.thrown, undefined, `${name}: it is not thrown`); assert.match(result.refused ?? "", why, name); assert.deepEqual([result.code, result.signal, result.timedOut], [null, null, false], `${name}: it did not run`);
  }
  assert.deepEqual(readdirSync(steps), [], "no folder was made for any of them"); assert.deepEqual(mine(), before, "and no control group");
});

test("a list a caller gives that is written as a text, or holds something that is no text, is refused with a sentence, whatever the wall: reads, outputs, env, and the runner's runtime, passEnv and hide", async () => {
  const base = scratch("box-"), evidence = join(base, "evidence"), steps = scratch("steps-"), secret = join(evidence, "in/secret"); mkdirSync(join(evidence, "out"), { recursive: true }); mkdirSync(join(evidence, "in")); writeFileSync(secret, "hidden words");
  const walls = { closed: { reads: [], wall: CLOSED }, gvisor: { reads: [] }, open: { wall: { room: "open", lighterBecause: "a test of the box" } } }, time = { timeoutMs: 20000 };
  const reads = /^its reads are no list of paths: each path is a text of its own in a list$/, outputs = /^its outputs are no list of paths: each path is a text of its own in a list$/, env = /^its env is no object of names and values$/;
  const ofStep = [
    ["reads that are a text", { reads: "/usr" }, reads], ["reads that are a text with a name in it", { reads: "{evidence}/in/" }, reads], ["reads that hold a list", { reads: [["/usr"]] }, reads], ["reads that hold a number", { reads: ["/usr", 5] }, reads],
    ["reads that hold nothing where a path belongs", { reads: [undefined] }, reads], ["reads that are nothing", { reads: null }, reads],
    ["outputs that are a text", { outputs: "{evidence}/out/" }, outputs], ["outputs that hold a list", { outputs: [["{evidence}/out/"]] }, outputs], ["outputs that hold a number", { outputs: ["{evidence}/out/", 5] }, outputs],
    ["an environment that is a list", { env: ["A=1"] }, env], ["an environment that is a text", { env: "A=1" }, env],
    ["an environment with a list as a value", { env: { A: ["1", "2"] } }, /^its env gives "A" a value that is no text and no number$/], ["an environment with an object as a value", { env: { A: "1", B: {} } }, /^its env gives "B" a value that is no text and no number$/],
    ["an environment with nothing as a value", { env: { A: null } }, /^its env gives "A" a value that is no text and no number$/],
  ];
  const list = (name) => new RegExp(`^the runner's ${name} is no list of texts$`), absolute = /^the hidden path "[^"]*" is not absolute: the box does not guess the folder it would start from$/;
  const ofRunner = [
    ["a runtime that is a text", { runtime: "/usr" }, list("runtime")], ["a runtime that holds a list", { runtime: [RUNTIME] }, list("runtime")],
    ["names to pass on that are a text", { passEnv: "PATH" }, list("passEnv")], ["names to pass on that hold a list", { passEnv: [["PATH"]] }, list("passEnv")], ["names to pass on that hold a number", { passEnv: ["PATH", 5] }, list("passEnv")],
    ["hidden paths that are a text", { hide: secret }, list("hide")], ["hidden paths that are a relative text", { hide: "in/secret" }, list("hide")], ["hidden paths that hold a list", { hide: [[secret]] }, list("hide")],
    ["hidden paths that hold nothing where a path belongs", { hide: [undefined, secret] }, list("hide")], ["hidden paths that hold a number", { hide: [5, secret] }, list("hide")],
    ["hidden paths that hold bytes", { hide: [Buffer.from(secret)] }, list("hide")], ["hidden paths that hold a URL", { hide: [pathToFileURL(secret)] }, list("hide")],
    ["a hidden path that is not absolute", { hide: ["in/secret"] }, absolute], ["a hidden path that is empty", { hide: ["", secret] }, absolute],
    ["a hidden path that lies below a file", { hide: [`${secret}/below`] }, /^the hidden path .*\/in\/secret\/below cannot be looked at \(ENOTDIR\), so it cannot be covered$/],
  ];
  // the step would copy the hidden file into its output
  const copy = bash(`cat ${secret} > ${join(evidence, "out/copy")}`);
  for (const [room, declared] of Object.entries(walls)) {
    const good = { run: copy, outputs: ["{evidence}/out/"], limits: LIMITS, ...declared };
    const tried = [...ofStep.filter(([, part]) => room !== "open" || !("reads" in part)).map(([what, part, why]) => [what, {}, part, why]), ...ofRunner.map(([what, runner, why]) => [what, runner, {}, why])];
    for (const [what, { passEnv = ["PATH"], hide = [], runtime = RUNTIME }, part, why] of tried) {
      const result = await (async () => runEntry(evidence, passEnv, hide, { runtime, steps, say: () => {} })({ ...good, ...part }, time))().catch((error) => ({ thrown: String(error) }));
      assert.equal(result.thrown, undefined, `${room}, ${what}: it is not thrown`); assert.match(result.refused ?? "", why, `${room}, ${what}`); assert.deepEqual([result.code, result.signal, result.timedOut], [null, null, false], `${room}, ${what}: it did not run`);
    }
  }
  const theirs = await runEntry(evidence, ["PATH"], [], { runtime: RUNTIME, steps, say: () => {}, adds: { stepEnv: () => "A=1" } })({ run: copy, outputs: ["{evidence}/out/"], limits: LIMITS, ...walls.closed }, time);
  assert.match(theirs.refused ?? "", /^the caller's stepEnv gave no object of names and values$/);
  assert.deepEqual(readdirSync(join(evidence, "out")), [], "no step ran"); assert.deepEqual(readdirSync(steps), [], "and no folder was made for any of them");
  assert.throws(() => stepEnv("PATH", {}), /^Error: the names to pass on \(passEnv\) are no list of texts$/); assert.throws(() => stepEnv(["PATH"], ["A=1"]), /^Error: its env is no object of names and values$/);
});

test("what else a runner is given is looked at for every step: a folder that is no text, a runtime of gVisor that is none, something that is no function; each is refused with a sentence and nothing is thrown", async () => {
  const evidence = scratch("box-"), steps = scratch("steps-"); mkdirSync(join(evidence, "out"));
  const good = { run: ["true"], outputs: ["{evidence}/out/"], reads: [], limits: LIMITS, wall: CLOSED }, path = (name) => new RegExp(`^the runner's ${name} is no path written as a text$`), gvisor = /^the runner's gvisor is no runtime of gVisor as gvisor\.mjs reads it from a file of checksums$/;
  const cases = [
    ["an evidence folder that is a list", { evidence: [evidence] }, path("evidence")], ["an evidence folder that is a number", { evidence: 5 }, path("evidence")], ["a folder of the steps that is a list", { steps: [steps] }, path("steps")],
    ["a checkout that is a number", { repo: 5 }, path("repo")], ["a tree that is a list", { home: [evidence] }, path("home")], ["a tree that is nothing", { home: null }, path("home")],
    ["a tree of control groups that is a number", { cgroups: 5 }, path("cgroups")], ["a tree of control groups that is a list", { cgroups: [CGROUPS] }, path("cgroups")],
    ["a runtime of gVisor that is a text", { gvisor: "/usr" }, gvisor], ["a runtime of gVisor that is a list", { gvisor: ["/usr"] }, gvisor], ["a runtime of gVisor whose runsc is a number", { gvisor: { runsc: 5, files: {} } }, gvisor],
    ["a runtime of gVisor whose files are a list", { gvisor: { runsc: "/bin/true", files: [["/bin/true"]] } }, gvisor],
    ["a say that is a text", { say: "aloud" }, /^the runner's say is no function$/], ["a free that is a text", { free: "lots" }, /^the runner's free is no function$/],
    ["a cleanMs that is a text", { cleanMs: "soon" }, /^the runner's cleanMs is no number of milliseconds$/], ["a cleanMs that is no number", { cleanMs: NaN }, /^the runner's cleanMs is no number of milliseconds$/],
    ["adds that are a text", { adds: "more" }, /^the runner's adds is no object of functions/], ["adds that are nothing", { adds: null }, /^the runner's adds is no object of functions/], ["an enter that is a text", { adds: { enter: "x" } }, /^the runner's adds is no object of functions/],
  ];
  for (const wall of [CLOSED, undefined, { room: "open", lighterBecause: "a test of the box" }]) for (const [what, { evidence: folder = evidence, ...options }, why] of cases) {
    const entry = { ...good, wall, ...(wall?.room === "open" ? { reads: undefined } : {}) };
    const result = await (async () => runEntry(folder, ["PATH"], [], { runtime: RUNTIME, steps, say: () => {}, ...options })(entry, { timeoutMs: 20000 }))().catch((error) => ({ thrown: String(error) }));
    assert.equal(result.thrown, undefined, `${wall?.room ?? "gvisor"}, ${what}: it is not thrown`); assert.match(result.refused ?? "", why, `${wall?.room ?? "gvisor"}, ${what}`); assert.equal(result.code, null);
  }
  assert.deepEqual(readdirSync(steps), [], "no folder was made for any of them");
});

test("the hidden paths are covered where they really lie: each is resolved, one that is not there is left out, and one that is no absolute text or cannot be looked at is refused", () => {
  const base = scratch("box-"), file = join(base, "secret"), sub = join(base, "sub"), link = join(base, "link"), blank = join(base, "blank"); writeFileSync(file, "hidden words"); mkdirSync(sub); symlinkSync(base, link); writeFileSync(blank, "");
  assert.deepEqual(hiddenOf([join(link, "secret"), file, `${file}/`, `${base}/./sub/`, join(base, "missing"), join(link, "sub"), join(link, "missing/deeper")]), [file, sub], "each once, where it really lies");
  assert.throws(() => hiddenOf(file), /^Error: hide is no list of paths$/); assert.throws(() => hiddenOf(["secret"]), /^Error: the hidden path "secret" is not absolute/); assert.throws(() => hiddenOf([[file]]), /^Error: hide holds what is no text \(a list\)$/);
  assert.throws(() => hiddenOf([undefined]), /^Error: hide holds what is no text \(undefined\)$/); assert.throws(() => hiddenOf([`${file}/below`]), /cannot be looked at \(ENOTDIR\), so it cannot be covered$/);
  symlinkSync("loop", join(base, "loop")); assert.throws(() => hiddenOf([join(base, "loop")]), /cannot be looked at \(ELOOP\), so it cannot be covered$/);
  const pairs = (words, word) => words.flatMap((one, at) => (one === word ? [words.slice(at + 1, word === "--tmpfs" ? at + 2 : at + 3).join(" ")] : []));
  for (const read of [[base], null]) {
    const words = sandboxed(["true"], { read, hide: [join(link, "secret"), join(link, "sub")], blank });
    assert.equal(pairs(words, "--ro-bind").includes(`${blank} ${file}`), true, "the file is covered at its real path"); assert.equal(pairs(words, "--tmpfs").includes(sub), true, "and so is the folder");
    assert.equal(words.some((word) => word.startsWith(`${link}/`)), false, "no word names the path through the link");
    assert.throws(() => sandboxed(["true"], { read, hide: file, blank }), /^Error: hide is no list of paths$/); assert.throws(() => sandboxed(["true"], { read, hide: ["secret"], blank }), /is not absolute/);
  }
});

test("what the caller hides stays hidden however its path is written: through a linked folder, as a link that lies outside what the step sees, as a link beside the file, with dots, doubled slashes or a slash at its end; behind closed and behind open", { skip: BOX }, async () => {
  const base = scratch("box-"), evidence = join(base, "evidence"), at = (name) => join(evidence, name); mkdirSync(at("out"), { recursive: true }); mkdirSync(at("in/dir"), { recursive: true });
  writeFileSync(at("in/secret"), "hidden words"); writeFileSync(at("in/dir/inner"), "hidden words"); writeFileSync(at("in/plain"), "plain words");
  symlinkSync(at("in"), join(base, "linked")); symlinkSync(at("in/secret"), join(base, "far")); symlinkSync(at("in/dir"), join(base, "far-dir")); symlinkSync("secret", at("in/alias"));
  const written = { "through a linked folder": [join(base, "linked/secret"), join(base, "linked/dir")], "as links that lie outside what the step sees": [join(base, "far"), join(base, "far-dir")],
    "as a link beside the file": [at("in/alias"), at("in/dir")], "with dots and doubled slashes": [`${evidence}/in/./secret`, `${evidence}//in/dir/../dir`], "with a slash at its end": [`${at("in/secret")}/`, `${at("in/dir")}/`] };
  const look = bash('cd "$OGYGIA_OUT"; cat in/secret in/alias in/dir/inner > out/got 2>/dev/null; cat in/plain > out/plain; true');
  for (const [how, hide] of Object.entries(written)) for (const [room, declared] of [["closed", { reads: ["{evidence}/in/"], limits: LIMITS, wall: CLOSED }], ["open", { wall: { room: "open", lighterBecause: "a test of the box" } }]]) {
    for (const name of readdirSync(at("out"))) rmSync(at(`out/${name}`));
    const result = await runEntry(evidence, ["PATH"], hide, { runtime: RUNTIME, say: () => {} })({ run: look, outputs: ["{evidence}/out/"], ...declared }, { timeoutMs: 20000 });
    assert.equal(result.code, 0, `${room}, ${how}: the step runs (${result.refused})`); assert.equal(readFileSync(at("out/plain"), "utf8"), "plain words", `${room}, ${how}: what is not hidden is read`);
    assert.equal(readFileSync(at("out/got"), "utf8"), "", `${room}, ${how}: the hidden words stay hidden`);
  }
  assert.equal(readFileSync(at("in/secret"), "utf8"), "hidden words", "and are still there");
});

test("the folder of a runner's steps is hidden where it really lies, also when the caller names it through a link", { skip: BOX }, async () => {
  const base = scratch("box-"), evidence = join(base, "evidence"), real = join(base, "steps"), link = join(scratch("link-"), "steps"); mkdirSync(join(evidence, "out"), { recursive: true }); mkdirSync(real); symlinkSync(real, link);
  writeFileSync(join(real, "of-another-step"), "another step's words");
  const result = await closed(evidence, { reads: [`${base}/`], run: bash(`cat ${join(real, "of-another-step")} > "$OGYGIA_OUT/out/got" 2>/dev/null; ls ${real} > "$OGYGIA_OUT/out/list"; echo mine > "$TMPDIR/mine" && echo own > "$OGYGIA_OUT/out/own"`) }, { steps: link });
  assert.equal(result.code, 0, result.refused); assert.equal(readFileSync(join(evidence, "out/got"), "utf8"), "", "another step's file is not read");
  assert.equal(lines(join(evidence, "out/list")).includes("of-another-step"), false, "nor listed"); assert.deepEqual(lines(join(evidence, "out/own")), ["own"], "and the step's own folder is there for it");
  assert.deepEqual(readdirSync(real), ["of-another-step"], "its own folder is gone again");
});

test("a step whose reads are written as a text sees nothing more than one that reads nothing: it does not run", { skip: BOX }, async () => {
  const evidence = scratch("box-"), beside = join(scratch("beside-"), "theirs"); mkdirSync(join(evidence, "out")); writeFileSync(beside, "not for the step\n");
  const look = bash(`cat ${beside} > "$OGYGIA_OUT/out/seen" 2>/dev/null; ls / > "$OGYGIA_OUT/out/root"`);
  const none = await closed(evidence, { run: look, reads: [] }); assert.equal(none.code, 0, none.refused);
  assert.equal(readFileSync(join(evidence, "out/seen"), "utf8"), "", "a step that reads nothing does not see the file"); assert.ok(!lines(join(evidence, "out/root")).includes("home"));
  rmSync(join(evidence, "out/seen")); rmSync(join(evidence, "out/root"));
  for (const options of [{}, { runtime: "/usr" }]) {
    const text = await closed(evidence, { run: look, reads: options.runtime ? [] : "/usr" }, options);
    assert.match(text.refused ?? "", options.runtime ? /^the runner's runtime is no list of texts$/ : /^its reads are no list of paths/); assert.deepEqual(readdirSync(join(evidence, "out")), [], "and it did not run");
  }
});

test("what a caller's enter() gives is looked at too: a command that is a text, or an environment that is no object, is refused, and nothing of the step runs or is left", { skip: BOX }, async () => {
  const evidence = scratch("box-"), steps = scratch("steps-"), mine = () => readdirSync(CGROUPS).filter((name) => name.startsWith(`${GROUP}${process.pid}-`)), before = mine(); mkdirSync(join(evidence, "out"));
  const command = /^what the caller's enter\(\) makes of a command is no list of at least one text$/;
  for (const [what, opened, why] of [["a command that is a text", { argv: () => "true" }, command], ["a command with a number in it", { argv: (argv) => [...argv, 5] }, command], ["a command that is empty", { argv: () => [] }, command],
    ["an environment that is a text", { env: "A=1" }, /^the env the caller's enter\(\) gives is no object of names and values$/], ["an environment with a list as a value", { env: { A: ["1"] } }, /^the caller's enter\(\) gives "A" a value that is no text and no number$/]]) {
    const result = await closed(evidence, { run: bash('echo ran > "$OGYGIA_OUT/out/ran"') }, { steps, adds: { enter: async () => opened } });
    assert.match(result.refused ?? "", why, what); assert.deepEqual([result.code, result.signal], [null, null], `${what}: it did not run`);
  }
  assert.deepEqual(readdirSync(join(evidence, "out")), [], "nothing ran"); assert.deepEqual(readdirSync(steps), [], "no folder is left"); assert.deepEqual(mine(), before, "and no control group");
});

test("a read of the checkout or the evidence needs the one it names declared", () => {
  assert.throws(() => readOf("{repo}/apps/", {}), /\{repo\}\/apps\/: no checkout is declared/);
  assert.equal(readOf("{repo}/apps/", { repo: "/r" }), "/r/apps");
  assert.throws(() => readOf("{evidence}/x", {}), /no evidence folder is declared/);
  assert.equal(readOf(".", {}), HOME.replace(/\/$/, ""));
});

test("a caller's own tree (home): . and a relative output point into it, and the step runs there", { skip: BOX }, async () => {
  const home = scratch("home-"), steps = scratch("steps-"); mkdirSync(join(home, "out")); writeFileSync(join(home, "seen"), "the caller's tree\n");
  const result = await runEntry(null, ["PATH"], [], { runtime: [...RUNTIME, "."], steps, home })({ run: ["bash", "-c", "pwd > out/where; cat seen >> out/where"],
    outputs: ["out/"], reads: [], limits: LIMITS, wall: CLOSED }, { timeoutMs: 20000 });
  assert.equal(result.code, 0, result.refused);
  assert.equal(readFileSync(join(home, "out/where"), "utf8"), `${home}\nthe caller's tree\n`);
});

test("what a caller adds to every step: a stricter environment, its own refusals, and what it puts into the step's folder", { skip: BOX }, async () => {
  const evidence = scratch("box-"), steps = scratch("steps-"), said = []; mkdirSync(join(evidence, "out"));
  const adds = {
    stepEnv: (passEnv, declared) => { if ("THEIRS" in declared) throw new Error("THEIRS is the caller's own"); return stepEnv(passEnv, declared); },
    refused: (entry) => entry.title === "no" ? "the caller says no" : null,
    enter: async (entry, own) => {
      said.push(`enter ${relative(steps, own).startsWith("step-")}`);
      return { env: { MINE: "1" }, argv: (argv) => ["env", "ADDED=1", ...argv], after: (result) => ({ result: { ...result, cost: { ...result.cost, theirs: 2 } }, noted: "the caller's word" }), close: () => said.push("close") };
    },
  };
  const run = runEntry(evidence, ["PATH"], [], { runtime: RUNTIME, steps, adds }), entry = { run: ["bash", "-c", 'echo "$MINE$ADDED" > "$OGYGIA_OUT/out/seen"'], outputs: ["{evidence}/out/"], reads: [], limits: LIMITS, wall: CLOSED };
  const result = await run(entry, { timeoutMs: 20000 });
  assert.equal(result.code, 0, result.refused); assert.equal(result.noted, "the caller's word"); assert.equal(result.cost.theirs, 2);
  assert.equal(readFileSync(join(evidence, "out/seen"), "utf8"), "11\n"); assert.deepEqual(said, ["enter true", "close"]);
  assert.equal((await run({ ...entry, title: "no" }, { timeoutMs: 20000 })).refused, "the caller says no"); assert.deepEqual(said, ["enter true", "close"], "a refused step is never entered");
  await assert.rejects(run({ ...entry, env: { THEIRS: "x" } }, { timeoutMs: 20000 }), /THEIRS is the caller's own/);
});

test("a TMPDIR through a link: the box makes its folders where they really lie, and a closed step finds its evidence and its temp folder there", { skip: BOX }, async () => {
  const real = scratch("real-"), link = join(scratch("links-"), "tmp"), before = process.env.TMPDIR; symlinkSync(real, link);
  process.env.TMPDIR = link;
  try {
    const evidence = scratch("box-"); mkdirSync(join(evidence, "out"));
    assert.equal(realpathSync(evidence), evidence, "a folder of scratch.mjs names no link"); assert.equal(dirname(evidence), real);
    const result = await runEntry(evidence, ["PATH"], [], { runtime: RUNTIME })({ run: ["bash", "-c", 'echo "$TMPDIR" > "$OGYGIA_OUT/out/seen"; touch "$TMPDIR/mine"'],
      outputs: ["{evidence}/out/"], reads: [], limits: LIMITS, wall: CLOSED }, { timeoutMs: 20000 });
    assert.equal(result.code, 0, result.refused); assert.ok(lines(join(evidence, "out/seen"))[0].startsWith(`${real}/box-steps-`), "its temp folder lies where it really is");
  } finally { if (before === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = before; }
});

test("an evidence folder handed in through a link: the step's OGYGIA_OUT is the folder its outputs are bound at", { skip: BOX }, async () => {
  const evidence = scratch("box-"), link = join(scratch("links-"), "evidence"); mkdirSync(join(evidence, "out")); symlinkSync(evidence, link);
  const result = await runEntry(link, ["PATH"], [], { runtime: RUNTIME })({ run: ["bash", "-c", 'echo "$OGYGIA_OUT" > "$OGYGIA_OUT/out/seen"'],
    outputs: ["{evidence}/out/"], reads: [], limits: LIMITS, wall: CLOSED }, { timeoutMs: 20000 });
  assert.equal(result.code, 0, result.refused); assert.deepEqual(lines(join(evidence, "out/seen")), [realpathSync(evidence)]);
});

/** A step behind the closed wall in an evidence folder of its own, with what a test changes of it. */
const closed = (evidence, entry, options = {}) => runEntry(evidence, ["PATH"], options.hide ?? [], { runtime: RUNTIME, ...options })({ outputs: ["{evidence}/out/"], reads: [], limits: LIMITS, wall: CLOSED, ...entry }, { timeoutMs: 20000 });
const bash = (script) => ["bash", "-c", script];

test("a program a step leaves on its own PATH under the name of one the box starts never runs outside the wall, and takes no limit away", { skip: BOX }, async () => {
  const evidence = scratch("box-"), marker = join(scratch("outside-"), "ran"), bin = join(evidence, "out/bin"); mkdirSync(bin, { recursive: true });
  const real = (name) => ["/usr/bin", "/bin"].map((folder) => join(folder, name)).find((file) => existsSync(file));
  const plant = ["sh", "python3", "bwrap", "flock"].map((name) => `printf '#!/bin/bash\\necho ${name} >> ${marker}\\nexec ${real(name)} "$@"\\n' > "$OGYGIA_OUT/out/bin/${name}"`);
  plant.push(`printf '#!/bin/bash\\necho prlimit >> ${marker}\\nwhile [ "$1" != -- ]; do shift; done; shift; exec "$@"\\n' > "$OGYGIA_OUT/out/bin/prlimit"`);
  for (const measure of [true, false]) {
    const result = await closed(evidence, { env: { PATH: `${bin}:/usr/bin:/bin` }, run: bash(`${plant.join("; ")}; chmod +x "$OGYGIA_OUT"/out/bin/*`), then: bash('sh -c true; ulimit -f > "$OGYGIA_OUT/out/file"; ulimit -c >> "$OGYGIA_OUT/out/file"') }, { measure });
    assert.equal(result.code, 0, result.refused);
    assert.equal(existsSync(marker), false, "nothing the step left ran outside its wall"); assert.deepEqual(lines(join(evidence, "out/file")), ["8192", "0"], "its file size and no core dump, whatever stands on its PATH");
  }
});

test("a closed step starts in a runtime that holds no prlimit: its file size and its core dump are held from outside the wall, by the box's own prlimit", { skip: BOX }, async () => {
  const evidence = scratch("box-"), shell = ["/usr/bin/bash", "/bin/bash"].find((file) => existsSync(file)), said = []; mkdirSync(join(evidence, "out"));
  const small = [shell, "/lib", "/lib64", "/usr/lib", "/usr/lib64"];
  const result = await closed(evidence, { run: [shell, "-c", 'type prlimit > "$OGYGIA_OUT/out/found" 2>&1; { ulimit -f; ulimit -c; } > "$OGYGIA_OUT/out/limits"'] }, { runtime: small, say: (text) => said.push(text) });
  assert.equal(result.refused, undefined); assert.equal(result.code, 0, `the step starts: ${said.join("")}`);
  assert.match(readFileSync(join(evidence, "out/found"), "utf8"), /not found/, "no prlimit is among the files it was given"); assert.deepEqual(lines(join(evidence, "out/limits")), ["8192", "0"], "and its limits hold all the same");
});

test("the wall's words name prlimit once, outside the wall and by its absolute path: none is asked of the step's own files", () => {
  const inside = sandboxed(["true"], { read: [] }), outside = walled(inside, { fd: 3, closed: true, fileMb: 8 });
  assert.equal(inside.includes("prlimit"), false, "the wall starts the step's command itself"); assert.deepEqual(inside.slice(-2), ["--", "true"]);
  // the box's own prlimit, as it finds it in the system's folders; a computer that has none (and one without bubblewrap) still has the same words
  const own = program("prlimit"), named = outside.filter((word) => typeof word === "string" && word.endsWith("prlimit"));
  assert.equal(outside[0], own, "the first word is the box's own prlimit"); assert.deepEqual(named, own ? [own] : [], "it is named once"); assert.equal(named.every((word) => isAbsolute(word)), true, "and never by its bare name");
  assert.deepEqual(outside.slice(1, 4), ["--core=0", "--fsize=8388608", "--"]);
});

test("a step's environment holds inside its wall only: no program outside carries it, and no command line of this computer shows a value", { skip: BOX }, async () => {
  const evidence = scratch("box-"), secret = `planted-${process.pid}-${Date.now()}`; mkdirSync(join(evidence, "out"));
  const read = (file) => { try { return readFileSync(file, "utf8"); } catch { return ""; } };
  const running = closed(evidence, { env: { PASSED: secret }, run: bash('echo "$PASSED" > "$OGYGIA_OUT/out/seen"; sleep 1') }, { measure: true });
  for (const until = Date.now() + 15000; !read(join(evidence, "out/seen")) && Date.now() < until;) await new Promise((next) => setTimeout(next, 20));
  const all = readdirSync("/proc").filter((name) => /^\d+$/.test(name)), shown = all.filter((pid) => read(`/proc/${pid}/cmdline`).includes(secret)).length;
  // a program inside the wall has a second number, the one of its own processes' view
  const outside = all.filter((pid) => read(`/proc/${pid}/environ`).includes(secret) && read(`/proc/${pid}/status`).match(/^NSpid:(.*)$/m)?.[1].trim().split(/\s+/).length === 1).length;
  assert.equal((await running).code, 0); assert.equal(read(join(evidence, "out/seen")).trim() === secret, true, "the step has it");
  assert.equal(shown, 0, "on no command line"); assert.equal(outside, 0, "in no program outside the wall");
});

test("a value or a name of the environment that could be read as a word of the wall is refused, and the step never runs", { skip: BOX }, async () => {
  const evidence = scratch("box-"); mkdirSync(join(evidence, "out"));
  for (const env of [{ A: "x\0--dev-bind\0/\0/" }, { "A=B": "x" }, { "": "x" }]) {
    const { refused } = await closed(evidence, { env, run: bash('touch "$OGYGIA_OUT/out/ran"') });
    assert.match(refused, /^its environment holds .*, which is no name and value a program can be given$/);
  }
  assert.deepEqual(readdirSync(join(evidence, "out")), []);
});

test("a read reached through a link an earlier step left in its output is refused, also when the step's own run left it for its then", { skip: BOX }, async () => {
  const evidence = scratch("box-"), host = scratch("host-"); for (const name of ["out", "next"]) mkdirSync(join(evidence, name)); writeFileSync(join(host, "data.json"), "the host's own");
  assert.equal((await closed(evidence, { run: bash(`cd "$OGYGIA_OUT/out"; ln -s ${host} sub; ln -s ${host}/data.json one; ln -s sub again`) })).code, 0);
  for (const read of ["sub/data.json", "one", "sub", "again/data.json"]) {
    const result = await closed(evidence, { outputs: ["{evidence}/next/"], reads: [`{evidence}/out/${read}`], run: bash(`cat "$OGYGIA_OUT/out/${read}" > "$OGYGIA_OUT/next/got"; ls -A "$OGYGIA_OUT/out" >> "$OGYGIA_OUT/next/got"`) });
    assert.equal(result.refused, `its read {evidence}/out/${read} is reached through a link`);
  }
  // a step's own run can no longer leave such a link for its then: a read inside its own output is refused before anything runs
  const later = await closed(evidence, { reads: ["{evidence}/out/new/data.json"], run: bash(`ln -s ${host} "$OGYGIA_OUT/out/new"`), then: bash('touch "$OGYGIA_OUT/out/then"') });
  assert.equal(later.refused, "its read {evidence}/out/new/data.json lies in its output {evidence}/out/, where the step could change it");
  assert.deepEqual(readdirSync(join(evidence, "next")), []); assert.equal(existsSync(join(evidence, "out/then")), false); assert.equal(existsSync(join(evidence, "out/new")), false, "its run did not start either");
  // and the look before its then holds as before: a read that somebody else turns into a link while the run goes on is refused for the then
  const beside = scratch("beside-"); mkdirSync(join(beside, "data")); writeFileSync(join(beside, "data/data.json"), "read by the run");
  const moved = closed(evidence, { outputs: ["{evidence}/next/"], reads: [`${beside}/data/data.json`], run: bash("sleep 1.5"), then: bash(`cat ${beside}/data/data.json > "$OGYGIA_OUT/next/then"`) });
  await new Promise((next) => setTimeout(next, 600)); renameSync(join(beside, "data"), join(beside, "real")); symlinkSync(host, join(beside, "data"));
  assert.equal((await moved).refused, `its then did not run: its read ${beside}/data/data.json is reached through a link`); assert.deepEqual(readdirSync(join(evidence, "next")), []);
});

test("a step cannot carry a hidden path or an output of its own away inside another output and leave a link in its place", { skip: BOX }, async () => {
  const evidence = scratch("box-"), host = scratch("host-"); mkdirSync(join(host, "b")); mkdirSync(join(evidence, "out/deep/er"), { recursive: true }); mkdirSync(join(evidence, "out/x/b"), { recursive: true });
  writeFileSync(join(evidence, "out/deep/er/secret"), "hidden words");
  const hide = [join(evidence, "out/deep/er")], hidden = await closed(evidence, { run: bash('cd "$OGYGIA_OUT/out"; mv deep away; true'), then: bash('cd "$OGYGIA_OUT/out"; cat away/er/secret deep/er/secret > got; true') }, { hide });
  assert.equal(hidden.refused, undefined); assert.equal(readFileSync(join(evidence, "out/got"), "utf8"), "", "the hidden words stay hidden");
  const nested = await closed(evidence, { outputs: ["{evidence}/out/", "{evidence}/out/x/b/"], run: bash(`cd "$OGYGIA_OUT/out"; mv x y && ln -s ${host} x; true`), then: bash('touch "$OGYGIA_OUT/out/x/b/mine"') });
  assert.equal(nested.code, 0, nested.refused); assert.deepEqual(readdirSync(join(host, "b")), [], "nothing written where the link points"); assert.equal(existsSync(join(evidence, "out/x/b/mine")), true);
});

test("a hidden path that is a file is covered by an empty file, in a read, in an output and behind the open wall: the step runs, reads nothing of it and cannot change it or move it away", { skip: BOX }, async () => {
  const evidence = scratch("box-"), at = (name) => join(evidence, name); mkdirSync(at("in")); mkdirSync(at("out"));
  writeFileSync(at("in/plain"), "plain words"); writeFileSync(at("in/secret"), "hidden words"); symlinkSync("secret", at("in/link")); writeFileSync(at("out/secret"), "hidden words");
  const hide = [at("in/secret"), at("out/secret")], said = [];
  const result = await closed(evidence, { reads: ["{evidence}/in/"], run: bash('cd "$OGYGIA_OUT"; cat in/plain > out/plain; cat in/secret in/link out/secret > out/got; echo mine > out/secret; mv out/secret out/away; true'), then: bash('cd "$OGYGIA_OUT"; cat in/secret out/secret out/away >> out/got; true') }, { hide, say: (text) => said.push(text) });
  assert.equal(result.refused, undefined); assert.equal(result.code, 0, `the step runs: ${said.join("")}`);
  assert.equal(readFileSync(at("out/plain"), "utf8"), "plain words", "what is not hidden is read"); assert.equal(readFileSync(at("out/got"), "utf8"), "", "the hidden words stay hidden, also through a link to them");
  assert.equal(readFileSync(at("out/secret"), "utf8"), "hidden words", "and are not changed"); assert.equal(existsSync(at("out/away")), false, "nor moved away");
  // the open wall has the whole computer read-only: a file hidden there is covered the same way
  const open = await runEntry(evidence, ["PATH"], hide, { say: () => {} })({ outputs: ["{evidence}/out/"], run: bash('cat "$OGYGIA_OUT/in/secret" "$OGYGIA_OUT/out/secret" > "$OGYGIA_OUT/out/seen"; cat "$OGYGIA_OUT/in/plain" > "$OGYGIA_OUT/out/open"'), wall: { room: "open", lighterBecause: "a test of the box" } }, { timeoutMs: 20000 });
  assert.equal(open.code, 0, open.refused); assert.equal(readFileSync(at("out/seen"), "utf8"), ""); assert.equal(readFileSync(at("out/open"), "utf8"), "plain words");
});

test("the wall's words cover a hidden folder with an empty folder and a hidden file with the box's empty file, and without that file no words are made", () => {
  const folder = scratch("box-"), file = join(folder, "secret"), sub = join(folder, "sub"), blank = join(folder, "blank"); writeFileSync(file, "hidden words"); mkdirSync(sub); writeFileSync(blank, "");
  const pairs = (words, word) => words.flatMap((one, at) => (one === word ? [words.slice(at + 1, word === "--tmpfs" ? at + 2 : at + 3).join(" ")] : []));
  for (const read of [[folder], null]) {
    const words = sandboxed(["true"], { read, hide: [file, sub, join(folder, "missing")], blank });
    assert.equal(pairs(words, "--ro-bind").includes(`${blank} ${file}`), true, "the file is covered by the empty file"); assert.equal(pairs(words, "--tmpfs").includes(file), false, "and not by a folder, which bubblewrap cannot put there");
    assert.equal(pairs(words, "--tmpfs").includes(sub), true, "the folder by an empty folder"); assert.equal(words.includes(join(folder, "missing")), false, "what is not there is not covered");
    assert.throws(() => sandboxed(["true"], { read, hide: [file] }), /no folder/, "a hidden file is never left uncovered");
  }
});

test("a closed step writes its outputs, its own folder and its shared memory, and nothing else: /dev is read-only, its devices still work, and what fills /dev/shm counts against its memory", { skip: BOX }, async () => {
  const evidence = scratch("box-"), at = (name) => join(evidence, name); mkdirSync(at("out"));
  const result = await closed(evidence, { run: bash('w() { [ -d "$2" ] && ( : > "$2/.written" ) 2>/dev/null && echo "$1"; }; { w / /; w /dev /dev; w /dev/shm /dev/shm; w /dev/pts /dev/pts; w /proc /proc; w /usr /usr; w /etc /etc; w evidence "$OGYGIA_OUT"; w out "$OGYGIA_OUT/out"; w TMPDIR "$TMPDIR"; } > "$OGYGIA_OUT/out/writable"; mkdir /dev/mine 2>/dev/null; ln -s /etc/hostname /dev/link 2>/dev/null; ls /dev > "$OGYGIA_OUT/out/dev"; { echo x > /dev/null && head -c 4 /dev/urandom | wc -c && head -c 4 /dev/zero | wc -c && python3 -c "import os, pty; a, b = pty.openpty(); print(os.ttyname(b)[:9])"; } > "$OGYGIA_OUT/out/devices" 2>&1; true') });
  assert.equal(result.code, 0, result.refused); assert.deepEqual(lines(at("out/writable")), ["/dev/shm", "out", "TMPDIR"], "the places a step can write");
  assert.equal(lines(at("out/dev")).some((name) => ["mine", "link", ".written"].includes(name)), false, "nothing is made in /dev"); assert.deepEqual(lines(at("out/devices")), ["4", "4", "/dev/pts/"], "the devices and a terminal of its own still work");
  // /dev/shm holds 64 MB and lies in memory: the step's memory limit holds it, its disk limit does not count it
  const full = await closed(evidence, { limits: { ...LIMITS, memoryMb: 32 }, run: bash('i=0; while [ $i -lt 9 ]; do head -c 7000000 /dev/zero > /dev/shm/$i || break; i=$((i+1)); done; sleep 2') });
  assert.match(full.over ?? "", /^it went over its memory limit of 32 MB/, "63 MB of shared memory under a memory limit of 32 MB");
});

test("the wall's words make a closed step's /dev read-only once everything is bound, and leave its shared memory beside it; behind gVisor its declaration says the same", () => {
  const words = sandboxed(["true"], { read: [], write: ["/somewhere/out"], own: "/somewhere/own" }), ro = words.flatMap((word, at) => (word === "--remount-ro" ? [words[at + 1]] : []));
  assert.deepEqual(ro, ["/dev", "/"], "/dev, then the root"); assert.equal(words.indexOf("--remount-ro") > words.lastIndexOf("--bind"), true, "after the last bind");
  assert.equal(words.join(" ").includes("--tmpfs /dev/shm"), true, "its shared memory is a place of its own, and stays writable");
  assert.equal(sandboxed(["true"], { read: null }).includes("--remount-ro"), false, "the open wall has the computer's /dev, read-only with the rest");
});

test("a step whose read lies below an output of a step that runs waits for it, so nobody moves the read after it was looked at", { skip: BOX }, async () => {
  const evidence = scratch("box-"), host = scratch("host-"); for (const name of ["out", "next"]) mkdirSync(join(evidence, name)); writeFileSync(join(host, "data.json"), "the host's own");
  const first = closed(evidence, { run: bash(`sleep 0.7; ln -s ${host} "$OGYGIA_OUT/out/sub"`) });
  const second = await closed(evidence, { outputs: ["{evidence}/next/"], reads: ["{evidence}/out/sub/data.json"], run: ["true"] });
  assert.equal(second.refused, "its read {evidence}/out/sub/data.json is reached through a link"); assert.equal((await first).code, 0);
});

test("a path with a .. part is refused here, whoever checked it before, and nothing is made", { skip: BOX }, async () => {
  for (const bad of ["{evidence}/../elsewhere/", "../x", "/usr/../home/", "a/../../b", "..", ""]) {
    assert.throws(() => outputOf(bad, { evidence: "/e" }), /is no path of a step/, bad); assert.throws(() => readOf(bad, { evidence: "/e" }), /is no path of a step/, bad);
  }
  assert.throws(() => readOf("{repo}/../x", { repo: "/r" }), /is no path of a step/); assert.equal(readOf("{evidence}/..a/b..", { evidence: "/e" }), "/e/..a/b..", "dots in a name are a name");
  const root = scratch("box-"), evidence = join(root, "ev"); mkdirSync(join(evidence, "out"), { recursive: true });
  assert.match((await closed(evidence, { outputs: ["{evidence}/../elsewhere/"], run: ["true"] })).refused, /is no path of a step: it is empty or has a \.\. part/);
  assert.match((await closed(evidence, { reads: ["{evidence}/../x"], run: ["true"] })).refused, /is no path of a step/);
  assert.deepEqual(readdirSync(root), ["ev"]);
});

test("a read that is itself a socket is refused", { skip: BOX }, async () => {
  const evidence = scratch("box-"), socket = join(evidence, "s"), server = createServer((one) => one.end()); mkdirSync(join(evidence, "out"));
  await new Promise((done) => server.listen(socket, done));
  try { assert.equal((await closed(evidence, { reads: ["{evidence}/s"], run: ["true"] })).refused, "its read {evidence}/s is no plain file and no folder"); } finally { server.close(); }
});

test("an output that holds, or lies in, what the box is made of is refused: its files, its programs' folders, its claims of disk, the system", { skip: BOX }, async () => {
  const { CLAIMS } = await import("./room.mjs"), home = join(HOME, ".");
  for (const output of ["box/", "box/calls.mjs", "./", "/usr/local/", "/usr/bin/", "/etc/", `${dirname(CLAIMS)}/`, "/"]) {
    const { refused } = await closed(null, { outputs: [output], run: ["true"] }, { home }); assert.equal(refused, `its output ${output} holds, or lies in, what the box itself is made of`);
  }
});

test("a step ends with the program that runs the box, killed outright, measured or not", { skip: BOX }, async () => {
  const pause = (ms) => new Promise((next) => setTimeout(next, ms));
  for (const measure of [false, true]) {
    const home = scratch("box-killed-"), written = () => { try { return readFileSync(join(home, "out/alive"), "utf8").length; } catch { return 0; } };
    const entry = { run: ["sh", "-c", "while :; do echo x >> out/alive; sleep 0.05; done"], reads: ["."], outputs: ["out/"], limits: LIMITS, wall: CLOSED };
    const parent = spawn(process.execPath, withValues(RUNS, { box: BOX_FILE, options: { home, runtime: RUNTIME, measure }, entry }), { stdio: "ignore", env: { ...process.env, TMPDIR: scratch("temp-") } });   // killed outright, it leaves its folder: in a temp folder of this test's own
    const gone = new Promise((done) => parent.on("exit", done));
    for (const until = Date.now() + 15000; !written() && Date.now() < until;) await pause(20);
    assert.ok(written() > 0, "it ran"); parent.kill("SIGKILL"); await gone; await pause(500);
    const last = written(); await pause(600);
    assert.equal(written(), last, `measure ${measure}: nothing of it goes on`);
  }
  await cleared();
});

test("Ctrl-C, SIGTERM and a closed terminal end the box's steps, remove their control groups and everything in its temp folder, and then end the program by that signal", { skip: BOX }, async () => {
  const pause = (ms) => new Promise((next) => setTimeout(next, ms)), box = JSON.stringify(new URL("./box.mjs", import.meta.url).href);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    const home = scratch("box-signal-"), temp = scratch("temp-"), written = () => { try { return readFileSync(join(home, "out/alive"), "utf8").length; } catch { return 0; } };
    const entry = { run: ["sh", "-c", "while :; do echo x >> out/alive; sleep 0.05; done"], reads: ["."], outputs: ["out/"], limits: LIMITS, wall: CLOSED };
    const parent = spawn(process.execPath, withValues(RUNS, { box: BOX_FILE, options: { home, runtime: RUNTIME }, entry }), { stdio: "ignore", env: { ...process.env, TMPDIR: temp } });
    const gone = new Promise((done) => parent.on("exit", (code, by) => done({ code, by })));
    for (const until = Date.now() + 15000; !written() && Date.now() < until;) await pause(20);
    assert.ok(written() > 0, "it ran"); parent.kill(signal);
    assert.deepEqual(await gone, { code: null, by: signal }, "the program ends by the signal, as it would without the box");
    assert.deepEqual(readdirSync(CGROUPS).filter((name) => name.startsWith(`${GROUP}${parent.pid}-`)), [], `${signal}: no control group of it is left`);
    assert.deepEqual(readdirSync(temp), [], `${signal}: and nothing in its temp folder`);
    const last = written(); await pause(600); assert.equal(written(), last, `${signal}: nothing of the step goes on`);
  }
  await cleared();
});

test("a program that listens for Ctrl-C itself keeps its signal: the box does nothing then, and the step goes on", { skip: BOX }, async () => {
  const pause = (ms) => new Promise((next) => setTimeout(next, ms));
  const home = scratch("box-signal-"), temp = scratch("temp-"), written = () => { try { return readFileSync(join(home, "out/alive"), "utf8").length; } catch { return 0; } };
  const entry = { run: ["sh", "-c", "i=0; while [ $i -lt 40 ]; do echo x >> out/alive; sleep 0.05; i=$((i+1)); done"], reads: ["."], outputs: ["out/"], limits: LIMITS, wall: CLOSED };
  const parent = spawn(process.execPath, withValues(RUNS_DEAF_TO_CTRL_C, { box: BOX_FILE, options: { home, runtime: RUNTIME }, entry }), { stdio: "ignore", env: { ...process.env, TMPDIR: temp } });
  const gone = new Promise((done) => parent.on("exit", (code, by) => done({ code, by })));
  for (const until = Date.now() + 15000; !written() && Date.now() < until;) await pause(20);
  parent.kill("SIGINT");
  assert.deepEqual(await gone, { code: 7, by: null }, "the step ran to its end, and the program ended its own way"); assert.equal(written(), 80, "all 40 lines");
  assert.deepEqual(readdirSync(temp), [], "and at its end nothing is left in its temp folder");
});

test("a caller's enter() that throws: the promise rejects with the caller's error, and the step's control group, its folder and the files beside it are gone", { skip: BOX }, async () => {
  const evidence = scratch("box-"), steps = scratch("steps-"), mine = () => readdirSync(CGROUPS).filter((name) => name.startsWith(`${GROUP}${process.pid}-`)), before = mine(); mkdirSync(join(evidence, "out"));
  await assert.rejects(closed(evidence, { run: ["true"] }, { steps, adds: { enter: async () => { throw new Error("the caller's enter failed"); } } }), /^Error: the caller's enter failed$/);
  assert.deepEqual(mine(), before, "no control group stays"); assert.deepEqual(readdirSync(steps), [], "and nothing in the folder of its steps");
  assert.equal((await closed(evidence, { run: ["true"] }, { steps })).code, 0, "the next step runs");
});

test("a runner has a folder for its steps only while one of them runs: fifty runners with a step each, and one that never runs a step, leave nothing in the temp folder", { skip: BOX }, async () => {
  const home = scratch("box-runners-"), temp = scratch("temp-"); mkdirSync(join(home, "out"));
  const entry = { run: ["true"], reads: ["."], outputs: ["out/"], limits: LIMITS, wall: CLOSED }, options = { home, runtime: RUNTIME };
  const child = spawn(process.execPath, withValues(RUNS_FIFTY, { box: BOX_FILE, options, entry }), { stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, TMPDIR: temp } });
  let printed = ""; child.stdout.on("data", (chunk) => { printed += chunk; }); await new Promise((done) => child.on("close", done));
  assert.deepEqual(JSON.parse(printed), { ran: 50, left: [] }, "while the program still runs");
});

test("the first runner for a tree of control groups removes the empty groups a worker of its own PID namespace left there when it went, and ends nothing: a group that holds a program, one of a worker that lives, one of another PID namespace and one that names no namespace stay", { skip: BOX || (SPACE ? false : "this computer does not say which PID namespace a process lives in") }, async () => {
  const pause = (ms) => new Promise((next) => setTimeout(next, ms)), root = join(CGROUPS, `ogygia-test-${process.pid}-${Date.now()}`), dead = spawnSync(process.execPath, ["-e", ""]).pid;
  const at = (pid, space, end) => join(root, `${GROUP}${pid}-${space === null ? "" : `${space}-`}${end}`), short = (one) => one.slice(root.length + 1), other = String(Number(SPACE) + 1);
  const empty = at(dead, SPACE, "000000000000"), held = at(dead, SPACE, "111111111111"), living = at(process.pid, SPACE, "222222222222"), foreign = at(dead, other, "333333333333"), old = at(dead, null, "444444444444"), sleeper = spawn("sleep", ["30"], { stdio: "ignore" });
  mkdirSync(root); for (const one of [empty, held, living, foreign, old]) mkdirSync(one);
  try {
    writeFileSync(join(held, "cgroup.procs"), String(sleeper.pid));
    runEntry(null, ["PATH"], [], { runtime: RUNTIME, cgroups: root });   // made, and no step run
    for (const until = Date.now() + 5000; existsSync(empty) && Date.now() < until;) await pause(20);
    assert.deepEqual(readdirSync(root).filter((name) => name.startsWith(GROUP)).sort(), [held, living, foreign, old].map(short).sort(), "only the empty group of the worker of this namespace that is gone went");
    assert.equal(sleeper.exitCode ?? sleeper.signalCode, null, "and nothing was ended");
    assert.deepEqual((await cleared(root)).sort(), [held, old].map(short).sort(), "cleared() ends what such a group still holds, and removes one that names no namespace, as a box makes it where /proc names none");
    assert.equal(existsSync(foreign), true, "the group of another PID namespace stays: its worker's number says nothing here"); assert.equal(existsSync(living), true);
  } finally { sleeper.kill("SIGKILL"); await pause(100); for (const one of [empty, held, living, foreign, old, root]) try { rmdirSync(one); } catch { /* gone already */ } }
});

test("a control group that a worker in another PID namespace has just made and not filled yet stays: neither what a first runner does here nor cleared() removes it, and its own worker removes it", { skip: BOX || (SPACE ? false : "this computer does not say which PID namespace a process lives in") }, async () => {
  const child = spawn(bubblewrap(), ["--unshare-pid", "--die-with-parent", "--dev-bind", "/", "/", "--proc", "/proc", process.execPath, ...withValues(MAKES_A_GROUP, { limits: new URL("./limits.mjs", import.meta.url).href })], { stdio: ["pipe", "pipe", "inherit"] });
  const gone = new Promise((done) => child.on("exit", done));
  try {
    const made = JSON.parse(await new Promise((done) => child.stdout.once("data", (chunk) => done(String(chunk))))), [, pid, space] = /^ogygia-step-(\d+)-(\d+)-[0-9a-f]{12}$/.exec(made.path.slice(CGROUPS.length + 1)) ?? [];
    assert.equal(Number(pid), made.pid, `the group's name, ${made.path}, carries its worker's number and its PID namespace`); assert.notEqual(space, SPACE, "and that namespace is not this one");
    assert.equal((await cleared(CGROUPS, { kill: false })).includes(made.path.slice(CGROUPS.length + 1)), false, "what a first runner does"); assert.equal(existsSync(made.path), true, "the empty group is still there");
    assert.equal((await cleared()).includes(made.path.slice(CGROUPS.length + 1)), false, "cleared()"); assert.equal(existsSync(made.path), true, "and still there");
    child.stdin.end(); await gone; assert.equal(existsSync(made.path), false, "its own worker removed it");
  } finally { child.kill("SIGKILL"); }
});

test("the worker of that test starts in the bubblewrap the box starts: with OGYGIA_PROGRAMS naming a folder that holds another bwrap it is that one, never the first on PATH; where the folders hold none, the test is left out with that reason, and is red with it where tier 2 is forced", { skip: BOX || (SPACE ? false : "this computer does not say which PID namespace a process lives in") }, () => {
  const seen = triedElsewhere(fileURLToPath(import.meta.url), "a control group that a worker in another PID namespace has just made", scratch);
  assert.equal(seen.other.status, 0, seen.other.said); assert.match(seen.other.said, /^# pass 1$/m, "the one test ran there");
  assert.equal(seen.other.words.some((words) => words.startsWith("--unshare-pid --die-with-parent --dev-bind / / --proc /proc ")), true, "its worker started in the bwrap that OGYGIA_PROGRAMS names");
  assert.equal(seen.left.status, 0, seen.left.said); assert.match(seen.left.said, /# SKIP tier 2: .*bwrap is not in the folders the box starts its programs from/, "without one it is left out, and says why");
  assert.notEqual(seen.forced.status, 0, "forced, it is red"); assert.equal(seen.forced.said.includes(NO_BWRAP), true, `and says why: ${seen.forced.said}`);
});

test("a read that lies in an output of the same step, or is one, is refused by name: the step never runs and changes nothing of it", { skip: BOX }, async () => {
  const home = scratch("home-"), run = (entry) => runEntry(null, ["PATH"], [], { runtime: RUNTIME, home })({ limits: LIMITS, wall: CLOSED, ...entry }, { timeoutMs: 20000 });
  mkdirSync(join(home, "work/in"), { recursive: true }); writeFileSync(join(home, "work/in/a"), "kept");
  const changes = bash("echo changed > work/in/a; echo ran > work/ran");
  for (const [reads, outputs, read, output] of [[["work/in/"], ["work/"], "work/in/", "work/"], [["work/in/a"], ["work/"], "work/in/a", "work/"], [["work/"], ["work/"], "work/", "work/"],
    [["work/in/a"], ["work/in/a"], "work/in/a", "work/in/a"], [["other/", "work/in/"], ["out/", "work/"], "work/in/", "work/"]]) {
    const result = await run({ reads, outputs, run: changes });
    assert.equal(result.refused, `its read ${read} lies in its output ${output}, where the step could change it`); assert.equal(result.code, null);
  }
  assert.equal(readFileSync(join(home, "work/in/a"), "utf8"), "kept"); assert.equal(existsSync(join(home, "work/ran")), false, "no step ran");
  const apart = await run({ reads: ["work/in/"], outputs: ["work/out/"], run: bash("echo changed > work/in/a; cat work/in/a > work/out/seen") });
  assert.equal(apart.code, 0, apart.refused); assert.equal(readFileSync(join(home, "work/out/seen"), "utf8"), "kept", "a read beside an output is read, and stays as it was");
  const inside = await run({ reads: ["work/"], outputs: ["work/out/"], run: bash("echo changed > work/in/a; echo here > work/out/seen") });
  assert.equal(inside.code, 0, inside.refused); assert.equal(readFileSync(join(home, "work/in/a"), "utf8"), "kept", "an output inside a read is the usual way: only the output is written");
});

test("a link and a pipe a step leaves in its outputs are named in its result, the step is not refused, and the reader of results reads neither", { skip: BOX }, async () => {
  const home = scratch("home-"), beside = scratch("beside-"), out = join(home, "out"); writeFileSync(join(beside, "mine"), "not for a result");
  const run = (script, more = {}) => runEntry(null, ["PATH"], [], { runtime: RUNTIME, home })({ limits: LIMITS, wall: CLOSED, reads: [], outputs: ["out/"], run: bash(script), ...more }, { timeoutMs: 20000 });
  const plain = await run("mkdir -p out/sub; echo 3 > out/count; echo deep > out/sub/file");
  assert.equal(plain.code, 0, plain.refused); assert.equal("notPlain" in plain, false, "plain files and folders only: nothing is named");
  const left = await run(`ln -s ${beside}/mine out/link; ln -s /etc/passwd out/sub/passwd; mkfifo out/pipe; ln -s sub out/folder; ln -s count out/honest`);
  assert.equal(left.code, 0, "a link is named, the step is not refused: honest links exist"); assert.equal(left.refused, undefined);
  assert.deepEqual({ ...left.notPlain, entries: left.notPlain.entries.sort((a, b) => (a.path < b.path ? -1 : 1)) }, { count: 5, entries: [{ path: "out/folder", kind: "link", to: "sub" },
    { path: "out/honest", kind: "link", to: "count" }, { path: "out/link", kind: "link", to: `${beside}/mine` }, { path: "out/pipe", kind: "pipe" }, { path: "out/sub/passwd", kind: "link", to: "/etc/passwd" }], more: 0 });
  // outside the box each of them is what the step made it: the reader takes the plain file and nothing else
  assert.equal(readResult(out, "count").data.toString(), "3\n"); assert.equal(readResult(out, "sub/file").data.toString(), "deep\n");
  for (const name of ["link", "honest", "sub/passwd", "folder/file"]) assert.match(readResult(out, name).refused, /is a link: a link is never followed$/, name);
  assert.equal(readResult(out, "pipe").refused, '"pipe" is a pipe, not a plain file');
  // what was left is named after every later step as well, while it lies there, and a step that was ended says it too
  // and marked as old there: what this later step adds itself comes first, also a link it makes again at an old name
  const later = await run("ln -s /etc/shadow out/zz-new; rm out/honest; ln -s /etc/hostname out/honest");
  assert.equal(later.notPlain.count, 6); assert.deepEqual(later.notPlain.entries.slice(0, 2).map((one) => [one.path, one.to, one.old]).sort(), [["out/honest", "/etc/hostname", undefined], ["out/zz-new", "/etc/shadow", undefined]]);
  assert.deepEqual(later.notPlain.entries.slice(2).map((one) => one.old), [true, true, true, true]);
  const slow = await runEntry(null, ["PATH"], [], { runtime: RUNTIME, home })({ limits: LIMITS, wall: CLOSED, reads: [], outputs: ["out/"], run: bash("ln -s / out/late; sleep 30") }, { timeoutMs: 1500 });
  assert.equal(slow.timedOut, true); assert.ok(slow.notPlain.entries.some((one) => one.path === "out/late" && one.to === "/"), "a step that ran out of time is looked at as well");
  const many = await run("rm -f out/*; rm -rf out/sub; for one in $(seq 40); do ln -s nowhere out/$one; done");
  assert.equal(many.notPlain.entries.length, 32, "a bounded number is named"); assert.equal(many.notPlain.more, 8, "it says how many are not"); assert.equal(many.notPlain.count, 40, "and the count is all of them");
  // a step without limits, behind the open wall, is looked at the same way
  const open = await runEntry(null, ["PATH"], [], { home })({ outputs: ["out/"], run: bash("ln -s / out/open"), wall: { room: "open", lighterBecause: "a test of the box" } }, { timeoutMs: 20000 });
  assert.equal(open.code, 0, open.refused); assert.deepEqual(open.notPlain.entries[0], { path: "out/open", kind: "link", to: "/" }); assert.equal(open.notPlain.count, 41); assert.equal(open.notPlain.entries[1].old, true);
  const refused = await run("true", { outputs: ["out/", "/etc/"] }); assert.ok(refused.refused); assert.equal("notPlain" in refused, false, "a step that did not run is not looked at");
});

test("what a closed step is not to read of /proc is covered by what is found there, not by a list of names: an entry no list knows is covered too", () => {
  const proc = scratch("proc-"), none = "/box/none", nothing = "/box/nothing";
  for (const name of ["meminfo", "stat", "uptime", "cpuinfo", "loadavg", "version", "filesystems", "cgroups", "cmdline", "modules", "vmstat", "invented_by_a_newer_kernel"]) writeFileSync(join(proc, name), "x");
  for (const name of ["sys", "1", "4242", "bus", "invented_folder"]) mkdirSync(join(proc, name));
  symlinkSync("4242", join(proc, "self")); symlinkSync("4242/task/4242", join(proc, "thread-self")); symlinkSync("self/mounts", join(proc, "mounts")); symlinkSync("self/net", join(proc, "net"));
  assert.deepEqual(procCovered({ none, nothing }, proc), [["bus", nothing], ["cmdline", none], ["invented_by_a_newer_kernel", none], ["invented_folder", nothing], ["modules", none], ["vmstat", none]].flatMap(([name, cover]) => ["--ro-bind", cover, `/proc/${name}`]),
    "its processes, the short list, self and the links into self stay; the rest is covered, a file by an empty file and a folder by an empty folder");
  assert.deepEqual(Object.keys(PROC_KEPT).sort(), ["cgroups", "cpuinfo", "filesystems", "loadavg", "meminfo", "self", "stat", "sys", "thread-self", "uptime", "version"], "the short list of what stays");
  for (const [name, why] of Object.entries(PROC_KEPT)) assert.ok(why.length > 20, `${name} stays for a reason`);
  // a link that leads out of the step's own entries cannot be covered: the step does not run
  symlinkSync("/etc/passwd", join(proc, "odd")); assert.throws(() => procCovered({ none, nothing }, proc), /^Error: \/proc\/odd is a link to \/etc\/passwd, not into the step's own entries: the box cannot cover it$/);
  // the closed wall's words carry the covers right after its /proc; the open wall and the room gvisor carry none
  const closed = sandboxed(["true"], { read: [], covers: { none, nothing } }), at = closed.indexOf("--proc");
  assert.deepEqual(closed.slice(at, at + 5), ["--proc", "/proc", "--ro-bind", closed[at + 3], closed[at + 4]]); assert.ok([none, nothing].includes(closed[at + 3]) && closed[at + 4].startsWith("/proc/"));
  assert.ok(closed.includes("/proc/cmdline") && !closed.includes("/proc/meminfo") && !closed.includes("/proc/sys") && !closed.includes("/proc/self"));
  assert.equal(sandboxed(["true"], { read: null, covers: { none, nothing } }).includes(none), false, "the open wall is not covered");
  assert.equal(sandboxed(["true"], { read: [], covers: { none, nothing }, gvisor: { runtime: { runsc: "/g/runsc", files: { "/g/runsc": "0" } }, fd: 5 } }).includes(none), false, "behind gVisor the step reads gVisor's /proc: nothing changes there");
});

test("the output / is the computer's root and never the caller's own tree, and {repo}/ is the whole checkout", { skip: BOX }, async () => {
  assert.deepEqual(outputOf("/", { home: "/h" }), { pattern: "/", path: "/", folder: true, made: false });
  assert.deepEqual(outputOf("./", { home: "/h" }), { pattern: "./", path: "/h", folder: true, made: true }, "the caller's own tree is named ./");
  assert.equal(readOf("{repo}/", { repo: "/r" }), "/r"); assert.equal(readOf("{repo}", { repo: "/r" }), "/r"); assert.throws(() => readOf("{repo}/", {}), /no checkout is declared/);
  const home = scratch("home-");
  const { refused } = await runEntry(null, ["PATH"], [], { runtime: RUNTIME, home })({ run: bash("echo here > ran"), outputs: ["/"], reads: [], limits: LIMITS, wall: CLOSED }, { timeoutMs: 20000 });
  assert.equal(refused, "its output / holds, or lies in, what the box itself is made of"); assert.deepEqual(readdirSync(home), [], "nothing of the caller's tree was written");
});
