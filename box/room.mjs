// What a boxed step may leave on the disk and in the log. The kernel ends a single file at the task's size (prlimit
// --fsize); the sum is looked at from outside, four times a second, since no limit of the kernel counts a folder here. What cannot be
// measured ends the step. Not seen: a file the step removed while it still holds it open; for that and for everybody else the
// disk keeps a floor (docs/walls.md says it).
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { accessSync, chmodSync, closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmdirSync, statfsSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { OURS, program } from "./walls.mjs";

const MB = 1024 * 1024, EVERY_MS = 250, ENTRY = 4096;   // an empty file takes a place in the disk's table, too
const GiB = 1024 * MB, DEFAULT = 5 * GiB;
/** The least an operator may declare: 1 GiB, so a step may still declare a disk of 512 MB, half of it (roomFault). A step may write
 *  all of its own disk between two looks of the watcher (one file can take all of it at once, prlimit --fsize), and steps that run at
 *  once each have their own burst, so with the disk of the steps of this box that run at once at most half the floor (roomFault,
 *  claimed) the computer keeps at least half the floor after the worst burst of them all. */
export const LEAVE_FREE_LEAST = GiB;

/** The disk the box leaves free for everybody else: OGYGIA_LEAVE_FREE, a whole number of bytes the operator declares, at
 *  least LEAVE_FREE_LEAST; unset, 5 GB. Anything else is a fault that refuses every boxed step, never a guess. { bytes, from } or { fault }. */
export function leaveFree(value) {
  if (value === undefined) return { bytes: DEFAULT, from: "the default" };
  const bytes = /^[0-9]+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(bytes)) return { fault: `OGYGIA_LEAVE_FREE is ${JSON.stringify(value)}: a whole number of bytes, at least ${LEAVE_FREE_LEAST}, or unset for 5 GB` };
  if (bytes < LEAVE_FREE_LEAST) return { fault: `OGYGIA_LEAVE_FREE is ${value} bytes, below ${LEAVE_FREE_LEAST} (1 GiB), the least the box takes: a step's disk is at most half of it, since a step may write all of its own between two looks of the watcher` };
  return { bytes, from: "OGYGIA_LEAVE_FREE" };
}
/** The floor of this process, read once from its environment: below it every step is ended (doctor.mjs says it before a step runs). */
export const FLOOR = leaveFree(process.env.OGYGIA_LEAVE_FREE);

/** The boxed steps of this process that run now, each with the disk it declared. The steps of the other boxes of this user on
 *  this computer are counted in CLAIMS; the watcher's look at the free disk ends every step below the floor, whoever filled it. */
const RUNNING = new Set();

/** Where the boxes of this user on this computer claim their steps' disk: ogygia/ in the user's own state folder, XDG_STATE_HOME
 *  when it names an absolute folder, else ~/.local/state (the XDG Base Directory Specification). Two box processes on one computer (two
 *  workers on one Pi) count each other's steps there: claims.json, changed only under flock(1)'s lock on claims.lock (util-linux, as
 *  prlimit). The folder is the user's alone (0700, its files 0600); no root. */
const STATE = process.env.XDG_STATE_HOME;
export const CLAIMS = join(STATE && isAbsolute(STATE) ? STATE : join(homedir(), ".local", "state"), "ogygia");
const WAIT_S = 10, CANNOT = "so the disk of the steps of the boxes on this computer cannot be counted";
/** When the kernel started a process (field 22 of /proc/<pid>/stat), or null when it runs no more: with its id, a claim names its process,
 *  so a claim of a box that ended, or of an earlier process with the same id, does not count. */
const startOf = (pid) => { try { const stat = readFileSync(`/proc/${pid}/stat`, "utf8"); return stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19] ?? null; } catch { return null; } };
const SELF = { pid: process.pid, start: startOf(process.pid) };
let made = 0;
const CLAIM = { pid: Number.isSafeInteger, start: (value) => typeof value === "string" && /^[0-9]+$/.test(value), n: Number.isSafeInteger, diskMb: Number.isFinite, floor: Number.isSafeInteger };

/** The claims of the boxes of this user on this computer that still run, handed to change, and what it returns ({ claims } to write, or
 *  { fault }), under flock's lock: flock locks the file this process opened and ends, and the lock goes when this process closes it, or ends. */
function together(folder, change) {
  try { mkdirSync(folder, { recursive: true, mode: 0o700 }); } catch (error) { return { fault: `the box's state folder ${folder} cannot be made (${error.code ?? error.message}), ${CANNOT}` }; }
  const kind = lstatSync(folder);
  if (!kind.isDirectory() || kind.uid !== process.getuid() || kind.mode & 0o077) return { fault: `the box's state folder ${folder} is not this user's own folder that nobody else may write, ${CANNOT}` };
  const file = join(folder, "claims.json"), cannot = (what, error) => ({ fault: `${what} (${error.code ?? error.message}), ${CANNOT}` });
  let lock; try { lock = openSync(join(folder, "claims.lock"), constants.O_RDONLY | constants.O_CREAT | constants.O_NOFOLLOW, 0o600); } catch (error) { return cannot(`${folder}/claims.lock cannot be opened`, error); }
  try {
    const flock = program("flock"), locked = flock ? spawnSync(flock, ["--exclusive", "--wait", String(WAIT_S), "0"], { env: OURS, stdio: [lock, "ignore", "ignore"] }) : { error: { code: "ENOENT" } };
    if (locked.error) return cannot("flock (util-linux) cannot be run here", locked.error);
    if (locked.status !== 0) return { fault: `the claims of disk of the boxes on this computer stayed locked for ${WAIT_S} s (flock exit ${locked.status})` };
    let claims = [];
    try { claims = JSON.parse(readFileSync(file, "utf8")); } catch (error) { if (error.code && error.code !== "ENOENT") return cannot(`${file} cannot be read`, error); if (!error.code) claims = null; }
    if (!Array.isArray(claims) || !claims.every((one) => one && Object.entries(CLAIM).every(([key, ok]) => ok(one[key])))) return { fault: `${file} is not the box's list of claims: remove it while no box of this user runs` };
    const out = change(claims.filter((one) => startOf(one.pid) === one.start)); if (out.fault) return out;
    const next = `${file}.${process.pid}`;
    try { writeFileSync(next, JSON.stringify(out.claims), { mode: 0o600 }); renameSync(next, file); } catch (error) { return cannot(`${file} cannot be written`, error); }
    return out;
  } finally { closeSync(lock); }
}

/** Why a step with this disk may not run under this floor, or null: the floor at fault, the step's disk more than half of it, or the
 *  step's disk with the disk of the steps running now more than half of it. */
export function roomFault(diskMb, floor = FLOOR, running = RUNNING) {
  if (floor.fault) return floor.fault;
  if (diskMb * MB * 2 > floor.bytes) return `its diskMb ${diskMb} is more than half of the ${floor.bytes} bytes the box leaves free (${floor.from}): a step may write all of it between two looks of the watcher`;
  const steps = [...running], taken = steps.reduce((all, one) => all + one.diskMb, 0);
  return (taken + diskMb) * MB * 2 > floor.bytes ? `its diskMb ${diskMb} and the ${taken} MB of the ${steps.length} step${steps.length === 1 ? "" : "s"} of this box running now are more than half of the ${floor.bytes} bytes the box leaves free (${floor.from}): each step may write all of its own between two looks of the watcher` : null;
}

/** A step's disk taken beside the steps running now, at once, with no wait between the look and the taking: { fault }, why it may not run
 *  (roomFault, then the steps of every box of this user on this computer: together at most half of the least floor of them), or
 *  { release }, which gives its disk back, once. */
export function claimed(diskMb, { floor = FLOOR, running = RUNNING, claims = CLAIMS } = {}) {
  const fault = roomFault(diskMb, floor, running); if (fault) return { fault };
  if (SELF.start === null) return { fault: `this process's start cannot be read in /proc/self/stat, ${CANNOT}` };
  const mine = { ...SELF, n: ++made, diskMb, floor: floor.bytes };
  const shared = together(claims, (live) => {
    const taken = live.reduce((all, one) => all + one.diskMb, 0), least = Math.min(floor.bytes, ...live.map((one) => one.floor));
    if ((taken + diskMb) * MB * 2 <= least) return { claims: [...live, mine] };
    return { fault: `its diskMb ${diskMb} and the ${taken} MB of the ${live.length} step${live.length === 1 ? "" : "s"} of the boxes of this user on this computer running now are more than half of the ${least} bytes the box leaves free (${least === floor.bytes ? floor.from : "the least floor of a box running now"}): each step may write all of its own between two looks of the watcher` };
  });
  if (shared.fault) return { fault: shared.fault };
  const own = { diskMb }; running.add(own);
  let given = false;
  return { release: () => {
    if (given) return; given = true; running.delete(own);
    const back = together(claims, (live) => ({ claims: live.filter((one) => !(one.pid === mine.pid && one.start === mine.start && one.n === mine.n)) }));
    if (back.fault) console.error(`a step's claim of disk stays until this box ends: ${back.fault}`);
  } };
}

// A folder is walked through a descriptor that holds it (/proc/self/fd), never by its path. So no path is too long to be measured,
// and a step that swaps a folder for a link while it is looked at leads nobody elsewhere: no file outside is counted, opened or removed.
// Names are bytes: one that is no UTF-8 is a name, too.
const O_PATH = 0o10000000, HOLD = O_PATH | constants.O_NOFOLLOW, DEEPEST = 256;   // O_PATH: the same number on x86_64, arm64 and arm (asm-generic/fcntl.h)
const by = (fd) => `/proc/self/fd/${fd}`, under = (folder, name) => Buffer.concat([Buffer.from(folder), Buffer.from("/"), name]);
const keyOf = (key, name) => createHash("sha256").update(key).update("/").update(name).digest("base64");
const taken = (kind) => Math.max(ENTRY, kind.blocks * 512);

/** What lies in the folder this descriptor holds: { key, at, size, folder }, or { key, at, fault } for what cannot be measured. key: the same
 *  for the same place at every look; at: a path to it that holds until the next one is asked for. A folder the step shut is opened again; one
 *  of another user that this one may not enter holds nothing of a step, which runs as this one. */
function* within(fd, key, at, depth) {
  let names;
  for (let tried = 0; ; tried++) {
    try { names = readdirSync(by(fd), { encoding: "buffer" }); accessSync(by(fd), constants.X_OK); break; } catch (error) {
      if (fstatSync(fd).uid !== process.getuid()) { try { accessSync(by(fd), constants.X_OK); } catch { return; } }
      if (tried) { yield { key, at, fault: error.code ?? error.message }; return; }
      try { chmodSync(by(fd), 0o700); } catch { /* the second try says why */ }
    }
  }
  for (const name of names) {
    const one = under(by(fd), name), its = keyOf(key, name);
    let kind; try { kind = lstatSync(one); } catch (error) { if (error.code !== "ENOENT") yield { key: its, at: one, fault: error.code ?? error.message }; continue; }
    yield { key: its, at: one, size: taken(kind), folder: kind.isDirectory() };
    if (!kind.isDirectory()) continue;
    if (depth === DEEPEST) { yield { key: its, at: one, fault: `more than ${DEEPEST} folders deep` }; continue; }
    let inner; try { inner = openSync(one, HOLD | constants.O_DIRECTORY); } catch (error) {
      // gone or something else since the look above: the next look sees what it is now
      if (!["ENOENT", "ENOTDIR", "ELOOP"].includes(error.code)) yield { key: its, at: one, fault: error.code ?? error.message };
      continue;
    }
    try { yield* within(inner, its, one, depth + 1); } finally { closeSync(inner); }
  }
}
/** Every file and folder under these held places with the disk it takes; links are counted, never followed. */
function* held(roots) {
  for (const { fd, key } of roots) {
    const kind = fstatSync(fd); yield { key, at: by(fd), size: taken(kind), folder: kind.isDirectory() };
    if (kind.isDirectory()) yield* within(fd, key, by(fd), 1);
  }
}
/** Empties a folder, whatever a step that has ended left in it (scratch.mjs removes its folders with it): what was shut is opened, and
 *  a folder in a folder is lifted to the top before it is read, so neither depth nor the length of a path keeps anything. */
export function emptied(folder) {
  const lifted = `lifted-${randomBytes(6).toString("hex")}-`, list = (path) => { chmodSync(path, 0o700); return readdirSync(path, { encoding: "buffer" }); };
  let count = 0;
  for (let names; (names = list(folder)).length;) for (const name of names) {
    const one = under(folder, name);
    if (!lstatSync(one).isDirectory()) { unlinkSync(one); continue; }
    for (const inner of list(one)) {
      const deep = under(one, inner);
      if (lstatSync(deep).isDirectory()) { chmodSync(deep, 0o700); renameSync(deep, under(folder, Buffer.from(`${lifted}${count++}`))); } else unlinkSync(deep);
    }
    rmdirSync(one);
  }
}
const freeAt = (path) => { const { bavail, bsize } = statfsSync(path); return bavail * bsize; };

/** Watches what a step adds under these paths; end is called once when it is more than diskMb, or cannot be measured. fault: why they cannot be
 *  watched at all, before a step runs, or null. over(): why it was ended, or undefined, looked at once more at the call. close(): stops; after "too
 *  much" the files that were not there before are removed, largest first, until the rest fits, and what could not be measured goes whole. */
export function watched(paths, diskMb, { end = () => {}, free = freeAt, floor = FLOOR.bytes ?? Infinity } = {}) {   // a floor at fault ends every step
  const before = new Map(), roots = [], limit = diskMb * MB; let why, much = false, fault = null;
  const shut = () => { for (const { fd } of roots.splice(0)) closeSync(fd); };
  try {
    for (const path of paths) roots.push({ fd: openSync(path, HOLD), key: path });
    for (const one of held(roots)) { if (one.fault) fault ??= `what lies in its outputs already cannot be measured (${one.fault})`; before.set(one.key, one.size ?? before.get(one.key)); }
  } catch (error) { fault = `its outputs cannot be watched (${error.code ?? error.message})`; }
  const look = () => {
    if (why || fault) return;
    if (roots.some(({ fd }) => free(by(fd)) < floor)) why = "the disk of this computer is nearly full, so it was ended";
    let added = 0;
    if (!why) for (const { key, size, fault: unmeasured } of held(roots)) {
      if (unmeasured) { much = true; why = `what it wrote cannot be measured (${unmeasured}), so it was ended`; break; }
      if ((added += Math.max(0, size - (before.get(key) ?? 0))) >= limit) { much = true; why = `it wrote more than its ${diskMb} MB and was ended`; break; }
    }
    if (why) end();
  };
  const clock = setInterval(look, EVERY_MS); clock.unref();
  const lighten = () => {
    const added = []; let sum = 0;
    for (const { key, at, size, folder, fault: unmeasured } of held(roots)) {
      if (before.has(key)) continue;
      if (unmeasured) { try { emptied(at); rmdirSync(at); } catch (error) { console.error(`a part of what a step wrote stays, and nobody measured it: ${error.code ?? error.message}`); } }
      else if (!folder) { added.push({ key, size }); sum += size; }
    }
    const go = new Set(); for (const one of added.sort((a, b) => b.size - a.size)) { if (sum < limit / 2) break; go.add(one.key); sum -= one.size; }
    if (go.size) for (const { key, at } of held(roots)) if (go.has(key)) unlinkSync(at);
  };
  return {
    get fault() { return fault; },
    over: () => { look(); return why; },
    close: () => { clearInterval(clock); try { if (much) lighten(); } finally { shut(); } },
  };
}

// A step's words are foreign text: no escape sequence, no control character, nothing that turns the reading direction; each line is marked.
const ESCAPES = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b\n]*(?:\u0007|\u001b\\)?/g, CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g;

/** Takes what a step prints and hands on at most printKb of it, whole lines only, marked and cleaned. noted(): how much it was, when some was cut. */
export function printed(printKb, say) {
  const limit = printKb * 1024, pipes = new Map(); let kept = 0, all = 0, cut = false;
  const hand = (lines) => { for (const line of lines.replace(ESCAPES, "").replace(/\r\n?/g, "\n").replace(CONTROLS, "").split("\n")) say(`| ${line}\n`); };
  const flush = () => { for (const pipe of pipes.values()) { if (pipe.rest) hand(pipe.rest); pipe.rest = ""; } };
  return {
    take: (chunk, from = 1) => {
      all += chunk.length; if (cut) return;
      if (!pipes.has(from)) pipes.set(from, { decoder: new StringDecoder("utf8"), rest: "" });
      const pipe = pipes.get(from), room = limit - kept, text = pipe.rest + pipe.decoder.write(chunk.subarray(0, room)), end = text.lastIndexOf("\n");
      kept += Math.min(room, chunk.length); pipe.rest = text.slice(end + 1); if (end >= 0) hand(text.slice(0, end));
      if (chunk.length > room) { cut = true; flush(); say(`| [cut here: this step may print ${printKb} KB; what follows is not kept]\n`); }
    },
    close: flush,
    noted: () => (cut ? `it printed ${Math.round(all / 1024)} KB, ${printKb} of them kept` : undefined),
  };
}
