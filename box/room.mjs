// What a boxed step may leave on the disk and in the log. The kernel ends a single file at the task's size (prlimit
// --fsize); the sum is taken from outside, since no limit of the kernel counts a folder here: the free disk is read every 25 ms, and every
// file is added up four times a second and at once when the free disk fell (watched). So the true bound of a step's disk is its diskMb plus
// what the computer takes until one look is done. That is no hard bound, and a faster disk takes more (docs/walls.md, section 1).
// Disk cannot be taken without being written (calls.mjs: RESERVES).
// What cannot be measured ends the step. Not seen: a file the step removed while it still holds it open, and one that never had a name
// (O_TMPFILE); for those and for everybody else the disk keeps a floor (docs/walls.md says it).
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { accessSync, chmodSync, closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, readlinkSync, renameSync, rmdirSync, statSync, statfsSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { OURS, program } from "./walls.mjs";

const MB = 1024 * 1024, EVERY_MS = 250, GLANCE_MS = 25, WALKED = 512, ENTRY = 4096;   // an empty file takes a place in the disk's table, too
/** The most a clean-up, or the look at what a step left, may take. Somebody else may keep writing into the folder, so neither goes on for
 *  ever: what is left then, or was not looked at, is said in the step's result. */
export const CLEAN_MS = 30000;
const GiB = 1024 * MB, DEFAULT = 5 * GiB;
/** The least an operator may declare: 1 GiB, so a step may still declare a disk of 512 MB, half of it (roomFault). A step may write
 *  all of its own disk, and steps that run at once each their own, so the disk of the steps that run at once is at most half the floor
 *  (roomFault, claimed): the other half is for what they hold beyond their disk until the watcher has looked, and for everybody else.
 *  That is no hard bound. Below the floor every step is ended, and the free disk is read every 25 ms and during a long look; but steps
 *  write on until they are ended, so the free disk can fall below the floor for a moment (docs/walls.md, section 1). */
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
const FOLDER = HOLD | constants.O_DIRECTORY, NO_FOLDER = ["ENOENT", "ENOTDIR", "ELOOP"], CHANGED = ["ENOENT", "ENOTDIR", "EISDIR", "ENOTEMPTY", "EEXIST"];
const by = (fd) => `/proc/self/fd/${fd}`, under = (folder, name) => Buffer.concat([Buffer.from(folder), Buffer.from("/"), name]);
const keyOf = (key, name) => createHash("sha256").update(key).update("/").update(name).digest("base64");
const taken = (kind) => Math.max(ENTRY, kind.blocks * 512);

/** What lies in the folder this descriptor holds: { key, at, size, folder }, or { key, at, fault } for what cannot be measured. key: the same
 *  for the same place at every look; at: a path to it that holds until the next one is asked for. A folder the step shut is opened again; one
 *  of another user that this one may not enter holds nothing of a step, which runs as this one. after: a folder is named once more,
 *  { key, at, after: true }, when everything below it was, so whoever removes folders meets the lower ones first. name, depth, kind: the
 *  entry's own name, how many folders below the held one it lies (1: right in it), and what the kernel says it is, the link itself for a link. */
function* within(fd, key, at, depth, after = false) {
  let names;
  for (let tried = 0; ; tried++) {
    try { names = readdirSync(by(fd), { encoding: "buffer" }); accessSync(by(fd), constants.X_OK); break; } catch (error) {
      if (fstatSync(fd).uid !== process.getuid()) { try { accessSync(by(fd), constants.X_OK); } catch { return; } }
      if (tried) { yield { key, at, fault: error.code ?? error.message, depth: depth - 1 }; return; }
      try { chmodSync(by(fd), 0o700); } catch { /* the second try says why */ }
    }
  }
  for (const name of names) {
    const one = under(by(fd), name), its = keyOf(key, name);
    let kind; try { kind = lstatSync(one); } catch (error) { if (error.code !== "ENOENT") yield { key: its, at: one, fault: error.code ?? error.message, name, depth }; continue; }
    yield { key: its, at: one, size: taken(kind), folder: kind.isDirectory(), name, depth, kind };
    if (!kind.isDirectory()) continue;
    if (depth === DEEPEST) { yield { key: its, at: one, fault: `more than ${DEEPEST} folders deep`, name, depth }; continue; }
    let inner; try { inner = openSync(one, HOLD | constants.O_DIRECTORY); } catch (error) {
      // gone or something else since the look above: the next look sees what it is now
      if (!["ENOENT", "ENOTDIR", "ELOOP"].includes(error.code)) yield { key: its, at: one, fault: error.code ?? error.message, name, depth };
      continue;
    }
    try { yield* within(inner, its, one, depth + 1, after); } finally { closeSync(inner); }
    if (after) yield { key: its, at: one, after: true };
  }
}
/** Every file and folder under these held places with the disk it takes; links are counted, never followed. */
function* held(roots, after = false) {
  for (const { fd, key } of roots) {
    const kind = fstatSync(fd); yield { key, at: by(fd), size: taken(kind), folder: kind.isDirectory(), kind };
    if (kind.isDirectory()) yield* within(fd, key, by(fd), 1, after);
  }
}
/** Empties a folder, whatever a step that has ended left in it (scratch.mjs removes its folders with it): what was shut is opened, and
 *  a folder in a folder is lifted to the top before it is read, so neither depth nor the length of a path keeps anything. Every folder is
 *  held by a descriptor that follows no link, as within() holds one: a name is never looked at first and trusted afterwards, so a folder
 *  that somebody swaps for a link meanwhile leads nowhere else. The link is removed itself, and nothing where it points is read, changed or
 *  removed. true when the folder is empty; false when it is not after cleanMs, since somebody kept writing into it: it ends either way. */
export function emptied(folder, { cleanMs = CLEAN_MS } = {}) {
  const top = openSync(folder, FOLDER), until = Date.now() + cleanMs;
  try {
    const lifted = `lifted-${randomBytes(6).toString("hex")}-`, list = (fd) => { chmodSync(by(fd), 0o700); return readdirSync(by(fd), { encoding: "buffer" }); };
    // a folder below a held one, held too; null for what is no folder (a link is none) or is gone
    const folderAt = (fd, name) => { try { return openSync(under(by(fd), name), FOLDER); } catch (error) { if (NO_FOLDER.includes(error.code)) return null; throw error; } };
    // a name that became something else since it was listed is left for the next round, which sees what it is now
    const gone = (remove, path) => { try { remove(path); } catch (error) { if (!CHANGED.includes(error.code)) throw error; } };
    let count = 0;
    for (let names; (names = list(top)).length;) for (const name of names) {
      if (Date.now() > until) return false;
      const one = folderAt(top, name);
      if (one === null) { gone(unlinkSync, under(by(top), name)); continue; }
      try {
        for (const inner of list(one)) {
          const deep = folderAt(one, inner);
          if (deep === null) { gone(unlinkSync, under(by(one), inner)); continue; }
          try { chmodSync(by(deep), 0o700); gone((path) => renameSync(path, under(by(top), Buffer.from(`${lifted}${count++}`))), under(by(one), inner)); } finally { closeSync(deep); }
        }
      } finally { closeSync(one); }
      gone(rmdirSync, under(by(top), name));
    }
    return true;
  } finally { closeSync(top); }
}
const freeAt = (path) => { const { bavail, bsize } = statfsSync(path); return bavail * bsize; };
/** Whether this computer tells when a file was made. /proc keeps no such time: where node shows 0 for it, the kernel was asked, and 0 means
 *  "none"; where node shows another number, it has put the time of the last change in its place, which says nothing of a file's birth. */
const BIRTHS = (() => { try { return statSync("/proc/self").birthtimeMs === 0; } catch { return false; } })();
/** A file itself, whatever its names: its device and its number there. */
const itself = (kind) => `${kind.dev}:${kind.ino}`;

/** Watches what a step adds under these paths; end is called once when it is more than diskMb, or cannot be measured, or the computer's disk
 *  is below the floor. fault: why they cannot be watched at all, before a step runs, or null. over(): why it was ended, or undefined, looked at
 *  once more at the call. close(): stops; when the watcher ended the step, for any of the three reasons, what was not there before is removed
 *  until what the step added is less than half its diskMb: its files, the largest first, then the folders it made that are empty by then, the
 *  lower ones first. It answers what could not be removed, in words, or null. left(places): notPlain() of these places, which knows what
 *  was there before the step.
 *  What was there before is known by the file itself and not by its path: its device, its number and the time it was made, so that a new
 *  file that got the number of a removed one is not taken for it. It is never removed and never shortened, under any name, and further
 *  names of it (hard links) are that file. A new file at an old name is the step's own, counted in full. What an old file grew by counts
 *  towards the step's disk, once; it stays, and close() says how much. Where no time of making is told (births false, or none on this
 *  file system), the number alone says which file it is, on the side that never removes: a new file with an old file's number is then taken
 *  for the old one, counts by what it holds more, and stays. What could not be measured goes whole only where nothing that was there
 *  before can lie in it, that is, when every file and folder known from before was met elsewhere; else it stays, and close() says so.
 *  A look walks every file, four times a second (EVERY_MS). Between two looks the free disk is read every GLANCE_MS, one call for each
 *  place and far cheaper than a look: when it fell by half of what the step may still add (at least 1 MB) since the last look, a look is
 *  made at once. A glance ends no step by itself, since other programs write, too.
 *  diskMb null: a step without limits. Nothing is watched; only what was there before is noted, for left().
 *  This is the watcher itself, and it looks on the loop of whoever calls it: watching() runs it in a thread of the step's own. */
export function watched(paths, diskMb, { end = () => {}, free = freeAt, floor = FLOOR.bytes ?? Infinity, glanceMs = GLANCE_MS, cleanMs = CLEAN_MS, births = BIRTHS } = {}) {   // a floor at fault ends every step
  const old = new Map(), was = new Map(), roots = [], limited = diskMb !== null, limit = limited ? diskMb * MB : Infinity; let why, fault = null, seen = null, room = limit;
  const born = (kind) => (births && kind.birthtimeMs > 0 ? kind.birthtimeMs : null);
  /** What is noted of this file from before the step, or undefined for one the step made. */
  const known = (kind) => { const one = old.get(itself(kind)); return one && (one.born === null || one.born === kind.birthtimeMs) ? one : undefined; };
  const shut = () => { for (const { fd } of roots.splice(0)) closeSync(fd); }, frees = () => roots.map(({ fd }) => free(by(fd)));
  try {
    // without limits an output that is not there yet is only not noted
    for (const path of paths) try { roots.push({ fd: openSync(path, HOLD), key: path }); } catch (error) { if (limited) throw error; }
    for (const one of held(roots)) {
      if (one.fault) fault ??= `what lies in its outputs already cannot be measured (${one.fault})`;
      if (!one.kind) continue;
      const id = itself(one.kind); old.set(id, { born: born(one.kind), size: Math.max(one.size, old.get(id)?.size ?? 0) });
      if (whatIs(one.kind)) was.set(one.key, same(one.kind, one.kind.isSymbolicLink() ? pointsTo(one.at) : undefined));
    }
    if (limited) seen = frees();
  } catch (error) { fault = `its outputs cannot be watched (${error.code ?? error.message})`; }
  const look = () => {
    if (why || fault || !limited) return;
    const now = frees(), full = "the disk of this computer is nearly full, so it was ended";
    if (now.some((one) => one < floor)) why = full;
    let added = 0, walked = 0; const met = new Set();
    if (!why) for (const { size, kind, fault: unmeasured } of held(roots)) {
      // a long walk does not make the floor late: the free disk is read again every WALKED entries of it
      if (++walked % WALKED === 0 && frees().some((one) => one < floor)) { why = full; break; }
      if (unmeasured) { why = `what it wrote cannot be measured (${unmeasured}), so it was ended`; break; }
      // what was there before counts by what it grew, once under however many names; everything else is the step's own, in full
      const before = known(kind), id = before && itself(kind);
      if (!before) added += size; else if (!met.has(id)) { met.add(id); added += Math.max(0, size - before.size); }
      if (added >= limit) { why = `it wrote more than its ${diskMb} MB and was ended`; break; }
    }
    seen = now; room = Math.max(0, limit - added);
    if (why) end();
  };
  const glance = () => {
    if (why || fault || seen === null) return;
    if (frees().some((one, at) => one < floor || seen[at] - one >= Math.max(MB, room / 2))) look();
  };
  const clocks = limited ? [setInterval(look, EVERY_MS), ...(glanceMs ? [setInterval(glance, glanceMs)] : [])] : []; for (const clock of clocks) clock.unref();
  const lighten = () => {
    const until = Date.now() + cleanMs, added = new Map(), faults = new Set(), stays = (error) => faults.add(error.code ?? error.message);
    const late = () => Date.now() > until && Boolean(faults.add(`not done after ${cleanMs / 1000} s`));
    let cut = false, grew = 0, odd = false; const met = new Set();
    // added: what the step made, by its place. met: what was there before and is still found. grew: what the old files hold more than before
    for (const { key, size, folder, kind, fault: unmeasured } of held(roots)) {
      if (late()) { cut = true; break; }
      if (unmeasured) { odd = true; continue; }
      const before = known(kind), id = before && itself(kind);
      if (!before) added.set(key, { size, folder }); else if (!met.has(id)) { met.add(id); if (!folder) grew += Math.max(0, size - before.size); }
    }
    // sum: what stays if every removal that is meant works, which decides what goes; real: what was not removed in fact, which is said.
    // What the old files grew by stays in any case, so it is part of what must come below half the step's disk
    if (cut) return `what it added was not looked through and stays (${[...faults].join(", ")})`;
    let sum = 0; for (const { size } of added.values()) sum += size;
    let real = sum; const enough = () => sum + grew < limit / 2, go = new Set();
    for (const [key, one] of [...added].filter(([, one]) => !one.folder).sort((a, b) => b[1].size - a[1].size)) { if (enough()) break; go.add(key); sum -= one.size; }
    if (go.size || odd || !enough()) {
      // each name is reached through the descriptor that holds its folder, and neither call follows a link: what changed since the look stays
      // a folder the step shut against writing is opened for this user, as emptied() opens one, through the descriptor that holds it
      const open = (at) => { try { const folder = at.subarray(0, at.lastIndexOf("/")); chmodSync(folder, (statSync(folder).mode & 0o7777) | 0o700); return true; } catch { return false; } };
      const gone = (remove, at) => {
        for (let tried = 0; ; tried++) try { remove(at); return true; } catch (error) {
          if (error.code === "ENOENT") return true;
          if (error.code === "EACCES" && !tried && open(at)) continue;
          if (!CHANGED.includes(error.code)) stays(error);
          return false;
        }
      };
      // every file and folder known from before was met where it could be measured: then none of them lies in what could not be
      const apart = met.size === old.size;
      for (const { key, at, after, fault: unmeasured } of held(roots, true)) {
        if (late()) break;
        if (unmeasured) {
          // a folder the step made that cannot be measured goes whole, but never with something in it that was there before
          if (apart && added.get(key)?.folder) try { if (emptied(at, { cleanMs: Math.max(0, until - Date.now()) })) rmdirSync(at); else late(); } catch (error) { stays(error); }
          else faults.add(apart ? unmeasured : `${unmeasured}, and what was there before may lie in it`);
        } else if (!after) { if (go.has(key) && gone(unlinkSync, at)) real -= added.get(key).size; }
        else if (!enough() && added.get(key)?.folder && gone(rmdirSync, at)) { sum -= added.get(key).size; real -= added.get(key).size; }
      }
    }
    const said = [];
    if (real >= limit / 2 || faults.size) said.push(`of what it added, about ${Math.ceil(real / MB)} MB could not be removed${real < limit / 2 ? "" : `, more than half its ${diskMb} MB`}${faults.size ? ` (${[...faults].join(", ")})` : ""}`);
    if (grew) said.push(`about ${Math.ceil(grew / MB)} MB of what it added stay in files that were there before, which are not shortened`);
    return said.length ? said.join("; ") : null;
  };
  return {
    get fault() { return fault; },
    // last: nothing of the step runs any more, so this look is the last one, and no clock asks for another behind it
    over: (last = false) => { if (last) for (const clock of clocks) clearInterval(clock); look(); return why; },
    close: () => { for (const clock of clocks) clearInterval(clock); try { return why ? lighten() : null; } finally { shut(); } },
    left: (places, options = {}) => notPlain(places, { lookMs: cleanMs, ...options, was }),
  };
}

/** What is done for a step once its programs are gone, in this order: its watcher stops and removes what a step that was ended wrote too
 *  much of; its own folder goes whole; then its outputs are looked through (places; null for a step that did not run).
 *  { stays, own, left }: what could not be removed of its outputs and why its own folder stays, each in words or null, and notPlain(). */
function ended(core, places, own, { cleanMs = CLEAN_MS } = {}) {
  let stays, kept = null;
  try { stays = core.close(); } catch (error) { stays = `what it added could not be looked through (${error.code ?? error.message})`; }
  if (own) try {
    if (emptied(own, { cleanMs })) rmdirSync(own); else kept = `it is not empty after ${cleanMs / 1000} s: something keeps writing into it`;
  } catch (error) {
    if (error.code === "ENOTDIR") { try { unlinkSync(own); } catch (other) { kept = other.code ?? other.message; } } else if (error.code !== "ENOENT") kept = error.code ?? error.message;
  }
  return { stays, own: kept, left: places ? core.left(places) : null };
}

// One step's watcher runs in a thread of the step's own. A look walks every file of the step's outputs, and so does the clean-up after it:
// with 100,000 files a look took 750 ms here. On the loop that runs the steps, that would hold up the time limit of every other step, and
// a look at one step would be late for the looks at the others. The thread ends the step itself (kill: the file of the step's control
// group that ends it), so a busy loop does not make that late either.
const EYE = "ogygia: the watcher of one step";
// A thread takes about 40 ms to start here, more than a short step takes in all. So a thread is not ended with its step: it rests and
// watches a later one, and only steps that run at the same moment have a thread each. Up to RESTING of them rest; a resting thread does
// not hold the process and ends with it. warmed() starts the first one before the first step asks for it.
const RESTING = 4, resting = [];
// with none of this process's own options: one that says how its first file is to be read (--input-type) would refuse the thread's file
const started = () => new Worker(new URL(import.meta.url), { workerData: { [EYE]: true }, execArgv: [] });
const quiet = () => {};
function rested(worker) {
  if (resting.length >= RESTING) { worker.postMessage({ what: "end" }); return; }
  const gone = () => { const at = resting.indexOf(worker); if (at >= 0) resting.splice(at, 1); };
  worker.on("error", quiet); worker.on("exit", gone); worker.unref(); resting.push(Object.assign(worker, { [EYE]: gone }));
}
function threaded() {
  const worker = resting.pop() ?? started();
  if (worker[EYE]) { worker.off("error", quiet); worker.off("exit", worker[EYE]); worker.ref(); }
  return worker;
}
/** Starts a watcher's thread ahead of the first step, where none rests yet. */
export function warmed() { if (isMainThread && !resting.length) rested(started()); }

/** watched() in a thread of its own: a promise of { fault, over(), close(places, own) }. fault as watched()'s. over(): a promise of why
 *  the step was ended, or undefined, after one last look, asked once the step's programs are gone. close(): a promise of ended()'s answer; the thread then rests. kill: the
 *  file that ends the step when "1" is written into it (cgroup.kill), written by the thread itself; end is called on this loop as well.
 *  A thread that fails or ends before it was closed ends the step, and every answer says so: a step is never left unwatched in silence.
 *  cleanMs: the most its clean-up and its look at what the step left may take, each (CLEAN_MS unless another).
 *  free: another measure of the free disk than the kernel's, for a test; a function cannot be handed to a thread, so the step is then
 *  watched on this loop. */
export function watching(paths, diskMb, { kill = null, end = () => {}, free, floor = FLOOR.bytes ?? Infinity, cleanMs = CLEAN_MS } = {}) {
  if (typeof free === "function") {
    const core = watched(paths, diskMb, { end, free, floor, cleanMs });
    return Promise.resolve({ fault: core.fault, over: async () => core.over(true), close: async (places = null, own = null) => ended(core, places, own, { cleanMs }) });
  }
  return new Promise((ready) => {
    const waiting = new Map(); let asked = 0, lost = null, closing = false;
    const worker = threaded();
    const ask = (what, more = {}) => new Promise((answer) => { if (lost) return answer(null); waiting.set(++asked, answer); worker.postMessage({ id: asked, what, ...more }); });
    const unwatched = () => `what it wrote was not watched any more (${lost}), so it was ended`;
    const eye = (fault) => ({
      fault,
      over: async () => { const said = await ask("over"); return said ? said.value : unwatched(); },
      close: async (places = null, own = null) => {
        closing = true; const said = await ask("close", { places, own });
        if (said) { worker.off("message", heard); worker.off("error", failed); worker.off("exit", exited); rested(worker); }
        return said ? said.value : { stays: `what it left was not looked through (${lost})`, own: `not removed by its watcher (${lost})`, left: places ? { count: 0, entries: [], more: 0, unfinished: `its outputs were not looked at (${lost})` } : null };
      },
    });
    const fail = (why) => {
      if (lost || (closing && !waiting.size)) return;
      lost = why; end(); for (const answer of waiting.values()) answer(null); waiting.clear();
      ready(eye(`its outputs cannot be watched (${why})`));
    };
    const heard = (said) => { if (said.ready) ready(eye(said.fault)); else if (said.ended) end(); else { const answer = waiting.get(said.id); waiting.delete(said.id); answer?.(said); } };
    const failed = (error) => fail(`its watcher failed: ${error.code ?? error.message}`), exited = () => fail("its watcher ended");
    // the thread holds this process until its step is closed: whoever waits for its answer must get one
    worker.on("message", heard); worker.on("error", failed); worker.on("exit", exited);
    worker.postMessage({ what: "watch", paths, diskMb, kill, floor, cleanMs });
  });
}

/** The thread's side of watching(): it waits for a step (watch), answers over and close, and waits for the next one, or ends (end). */
function serve() {
  let core = null, cleanMs;
  parentPort.on("message", ({ id, what, places, own, ...step }) => {
    if (what === "watch") {
      cleanMs = step.cleanMs;
      core = watched(step.paths, step.diskMb, { floor: step.floor, cleanMs, end: () => { try { if (step.kill) writeFileSync(step.kill, "1"); } catch { /* its group is gone: so is the step */ } parentPort.postMessage({ ended: true }); } });
      parentPort.postMessage({ ready: true, fault: core.fault });
    } else if (what === "over") parentPort.postMessage({ id, value: core.over(true) });
    else if (what === "close") { const value = ended(core, places, own, { cleanMs }); core = null; parentPort.postMessage({ id, value }); }
    else if (what === "end") parentPort.close();
  });
}

// What a step leaves in its outputs is foreign, too. The box holds, but whoever opens a result outside it follows a link the step left to any
// file of the computer, and waits for ever at a named pipe. So these are named in the step's result; result.mjs reads a result without them.
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g;
/** A name as a line of a result may show it: its control characters and what turns the reading direction written as \\u{...}, a backslash
 *  doubled, bytes that are no text as the replacement character, and cut after `long` characters. */
const shown = (name, long) => { const text = String(name).replace(/\\/g, "\\\\").replace(UNSEEN, (one) => `\\u{${one.codePointAt(0).toString(16)}}`); return text.length > long ? `${text.slice(0, long)}...` : text; };
const whatIs = (kind) => kind.isFile() || kind.isDirectory() ? null : kind.isSymbolicLink() ? "link" : kind.isFIFO() ? "pipe" : kind.isSocket() ? "socket" : "device";
const pointsTo = (at) => { try { return readlinkSync(at, { encoding: "buffer" }); } catch { return undefined; } };

/** What says that an entry is the one that was there before: its place on the disk, when it was last changed, and for a link where it
 *  points (to: as pointsTo() read it, never followed). A link cannot be pointed elsewhere without a new one being made, but the new one
 *  can have the old one's number and time: a file system hands a freed number out again (ext4 at once), and its clock moves in ticks of
 *  some milliseconds, so a link removed and made again within one tick has both. Then only where it points tells the two apart. A link
 *  made again in the same tick that points where the old one did says what the old one said, and is taken for it. null: a link that
 *  cannot be read, which is never the one that was there. */
const same = (kind, to) => (kind.isSymbolicLink() && to === undefined ? null : `${kind.dev}:${kind.ino}:${kind.ctimeMs}${kind.isSymbolicLink() ? `:${to.toString("base64")}` : ""}`);
/** Is this entry the one watched() noted at this key before the step? */
const wasThere = (was, key, kind, to) => { const now = same(kind, to); return now !== null && was?.get(key) === now; };

/** What lies in these places ({ pattern, path }: a step's outputs) and is neither a plain file nor a folder: a link, a named pipe, a socket,
 *  a device, and what could not be looked at. { count, entries: [{ path, kind, to, old }], more, unfinished } or null when there is none.
 *  count: how many there are, all of them, always. entries: at most `most` of them by name, the ones the step added first, then the ones
 *  that were there before it, each marked old: true (was: what was there before, as watched() noted it; without it none is old). So a
 *  link of the step's own is not hidden behind many that were there. more says how many names are
 *  left out, 0 when every one is named. path: the pattern and the way below it; to: where a link points, as it is written, never followed
 *  and never read; each at most `long` characters (shown). unfinished: only when the look did not get through in lookMs, in words:
 *  count and entries then hold what it saw until then. The box cannot tell an honest link from another, so every one is named. */
export function notPlain(places, { most = 32, long = 160, was = null, lookMs = CLEAN_MS } = {}) {
  const fresh = [], old = [], until = Date.now() + lookMs; let count = 0, unfinished = null;
  const note = (path, kind, to, before = false) => {
    count++; const list = before ? old : fresh;
    if (list.length < most) list.push({ path: shown(path, long), kind, ...(to === undefined ? {} : { to: shown(to, long) }), ...(before ? { old: true } : {}) });
  };
  for (const { pattern, path } of places) {
    if (unfinished) break;
    // an output the step did not make, or removed, is nothing a reader could meet
    let fd; try { fd = openSync(path, HOLD); } catch (error) { if (error.code !== "ENOENT") note(pattern, `cannot be looked at (${error.code ?? error.message})`); continue; }
    try {
      const top = fstatSync(fd), trail = [], below = (depth) => Buffer.concat([Buffer.from(pattern.replace(/\/*$/, "")), ...trail.slice(0, depth).flatMap((name) => [Buffer.from("/"), name])]);
      if (whatIs(top)) { const to = top.isSymbolicLink() ? pointsTo(path) : undefined; note(pattern, whatIs(top), to, wasThere(was, path, top, to)); }
      if (top.isDirectory()) for (const one of within(fd, path, by(fd), 1)) {
        if (Date.now() > until) { unfinished = `the look at its outputs was not done after ${lookMs / 1000} s: there may be more than these`; break; }
        if (one.name) trail[one.depth - 1] = one.name;
        if (one.fault) note(below(one.depth), `cannot be looked at (${one.fault})`);
        else if (whatIs(one.kind)) { const to = one.kind.isSymbolicLink() ? pointsTo(one.at) : undefined; note(below(one.depth), whatIs(one.kind), to, wasThere(was, one.key, one.kind, to)); }
      }
    } catch (error) { note(pattern, `cannot be looked at (${error.code ?? error.message})`); } finally { closeSync(fd); }
  }
  const entries = [...fresh, ...old].slice(0, most);
  return count || unfinished ? { count, entries, more: count - entries.length, ...(unfinished ? { unfinished } : {}) } : null;
}

// A step's words are foreign text: no escape sequence, no control character, nothing that turns the reading direction; each line is marked.
const ESCAPES = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b\n]*(?:\u0007|\u001b\\)?/g, CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g;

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

// in the thread watching() started: the step's own watcher
if (!isMainThread && workerData?.[EYE]) serve();
