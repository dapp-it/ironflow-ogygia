// node --test box/result.test.mjs - the reader of a step's results: a plain file below its folder, through no link, never waiting, up to a size
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { MOST, readResult } from "./result.mjs";
import { scratch } from "./scratch.mjs";
import { MKFIFO } from "./tiers.mjs";

const READER = fileURLToPath(new URL("./result.mjs", import.meta.url));
/** An output as a step may leave it, beside a folder of the computer the step was never given. */
function left() {
  const out = scratch("result-"), host = scratch("host-"); writeFileSync(join(host, "secret"), "the computer's own"); mkdirSync(join(host, "sub")); writeFileSync(join(host, "sub/secret"), "the computer's own");
  mkdirSync(join(out, "sub/deeper"), { recursive: true }); writeFileSync(join(out, "count"), "3\n"); writeFileSync(join(out, "sub/deeper/plain"), "deep\n");
  symlinkSync(join(host, "secret"), join(out, "link")); symlinkSync(host, join(out, "folder-link")); symlinkSync("count", join(out, "own-link")); symlinkSync(join(out, "sub"), join(out, "sub-link"));
  return { out, host };
}

test("a result is read when it is a plain file below its folder; a link in any part of its path is never followed, whatever it points to", () => {
  const { out } = left();
  assert.deepEqual(readResult(out, "count"), { data: Buffer.from("3\n") }); assert.deepEqual(readResult(out, "sub/deeper/plain"), { data: Buffer.from("deep\n") });
  assert.deepEqual(readResult(out, "./sub//deeper/plain"), { data: Buffer.from("deep\n") }, "the same name, written loosely");
  for (const name of ["link", "own-link", "folder-link/secret", "folder-link/sub/secret", "sub-link/deeper/plain", "folder-link"]) {
    const { data, refused } = readResult(out, name); assert.equal(data, undefined, name);
    assert.match(refused, /is a link: a link is never followed$/, name);
  }
  assert.match(readResult(out, "sub").refused, /^"sub" is a folder, not a plain file$/); assert.match(readResult(out, "count/x").refused, /^"count" is no folder$/);
  assert.match(readResult(out, "none").refused, /^"none" is not there \(ENOENT\)$/); assert.match(readResult(join(out, "no-such"), "count").refused, /cannot be opened as a folder \(ENOENT\)$/);
  assert.match(readResult(join(out, "sub-link"), "deeper/plain").refused, /cannot be opened as a folder \(ENOTDIR\)$/, "the folder itself may be no link either");
  for (const name of ["../count", "sub/../count", "/etc/passwd", "", ".", "a\0b", undefined, 7]) assert.match(readResult(out, name).refused, /is no name of a result below its folder$/, String(name));
});

test("a result larger than the limit is refused, also one that says it is small, and a socket is no result", async () => {
  const { out } = left(); writeFileSync(join(out, "large"), Buffer.alloc(MOST + 1)); writeFileSync(join(out, "exact"), Buffer.alloc(MOST)); writeFileSync(join(out, "ten"), "0123456789");
  assert.equal(MOST, 1024 * 1024); assert.equal(readResult(out, "exact").data.length, MOST);
  assert.equal(readResult(out, "large").refused, `"large" is larger than ${MOST} bytes, the most that is read`);
  assert.equal(readResult(out, "ten", { most: 9 }).refused, '"ten" is larger than 9 bytes, the most that is read'); assert.equal(readResult(out, "ten", { most: 10 }).data.length, 10);
  const server = createServer(); await new Promise((done) => server.listen(join(out, "socket"), done));
  try { assert.equal(readResult(out, "socket").refused, '"socket" is a socket, not a plain file'); } finally { server.close(); }
});

test("a named pipe a step left is refused at once: the reader never waits for somebody to write into it, and the program prints the reason", { skip: MKFIFO }, async () => {
  const { out } = left(); assert.equal(spawnSync("mkfifo", [join(out, "pipe")]).status, 0, "mkfifo (coreutils) makes the pipe");
  const started = Date.now(); assert.equal(readResult(out, "pipe").refused, '"pipe" is a pipe, not a plain file'); assert.ok(Date.now() - started < 2000);
  const run = (name) => new Promise((done) => { const one = spawn(process.execPath, [READER, out, name], { stdio: ["ignore", "pipe", "pipe"] }); let said = "", wrong = ""; one.stdout.on("data", (c) => { said += c; }); one.stderr.on("data", (c) => { wrong += c; });
    const late = setTimeout(() => one.kill("SIGKILL"), 10000); one.on("close", (code) => { clearTimeout(late); done({ code, said, wrong }); }); });
  assert.deepEqual(await run("count"), { code: 0, said: "3\n", wrong: "" });
  assert.deepEqual(await run("pipe"), { code: 1, said: "", wrong: '"pipe" is a pipe, not a plain file\n' });
  assert.deepEqual(await run("link"), { code: 1, said: "", wrong: '"link" is a link: a link is never followed\n' });
  assert.equal((await new Promise((done) => { const one = spawn(process.execPath, [READER, out], { stdio: ["ignore", "ignore", "pipe"] }); let wrong = ""; one.stderr.on("data", (c) => { wrong += c; }); one.on("close", (code) => done({ code, wrong })); })).wrong, "usage: node box/result.mjs FOLDER NAME\n");
});

test("where PATH holds no mkfifo, that test is left out and its reason names mkfifo; with OGYGIA_TIER=2 it is red, and its output names mkfifo too", { timeout: 60000 }, () => {
  const { NODE_TEST_CONTEXT: _context, ...env } = process.env, none = scratch("no-programs-");
  const alone = (tier) => { const made = spawnSync(process.execPath, ["--test", "--test-reporter=tap", "--test-name-pattern", "a named pipe a step left is refused at once", fileURLToPath(import.meta.url)], { encoding: "utf8", env: { ...env, PATH: none, OGYGIA_TIER: tier } }); return { status: made.status, said: `${made.stdout}${made.stderr}` }; };
  const left = alone("1"), forced = alone("2");
  assert.equal(left.status, 0, left.said); assert.match(left.said, /^ok \d+ - a named pipe a step left is refused at once.* # SKIP mkfifo \(coreutils\) is not on PATH/m, "left out, and the reason names mkfifo");
  assert.notEqual(forced.status, 0, "a forced tier does not leave it out"); assert.match(forced.said, /^not ok \d+ - a named pipe a step left is refused at once/m); assert.match(forced.said, /mkfifo \(coreutils\)/, "and the red test names mkfifo");
});
