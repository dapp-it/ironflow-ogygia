// The box: what closes one step of code we did not write. Its walls (walls.mjs), its
// limits (limits.mjs), the disk and the words it may take (room.mjs) and the calls it may not ask (calls.mjs); the
// step's reads, outputs and folder of its own; its measuring parent. It reads node's own library and these files, nothing else.
// A program that runs steps through it may add its own to each (adds).
import { spawn } from "node:child_process";
import { closeSync, constants as fsConstants, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readlinkSync, realpathSync, rmSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { constants } from "node:os";
import { dirname, isAbsolute, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { GVISOR_ASKS, filter } from "./calls.mjs";
import { RUNTIME, START, STEP, around, declaration, programsFor } from "./gvisor.mjs";
import { CGROUPS, cleared, closedNow, grouped, limitFault } from "./limits.mjs";
import { CLAIMS, claimed, printed, roomFault, warmed, watching } from "./room.mjs";
import { FOLDERS, OURS, program, roomOf, wallFaults, wallMissing } from "./walls.mjs";
import { atEnd, drop, scratch as tempFolder } from "./scratch.mjs";

export const HOME = fileURLToPath(new URL("..", import.meta.url));   // this tree: . in a step's reads, a step's folder to run in
/** What the box sets for a step itself: its temp folder, and the evidence folder its outputs lie in. */
export const SET_BY_BOX = ["TMPDIR", "OGYGIA_OUT"];

// A list of texts, and an object of names. A text is no list: spread, it would give its letters, and "/" is one letter of every path.
const texts = (list) => Array.isArray(list) && list.every((one) => typeof one === "string");
const named = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
// The name in an environment whose value is no text and no number, or undefined: a list or an object there is never turned into a text.
const unvalued = (env) => Object.keys(env).find((name) => env[name] !== undefined && typeof env[name] !== "string" && !(typeof env[name] === "number" && Number.isFinite(env[name])));
const valueFault = (env, whose) => { const name = unvalued(env); return name === undefined ? null : `${whose} gives ${JSON.stringify(name)} a value that is no text and no number`; };
// A command: a list of at least one text, the command itself not empty, no word with a NUL in it.
const command = (argv) => texts(argv) && argv.length > 0 && argv[0] !== "" && argv.every((word) => !word.includes("\0"));

/** A step's whole environment: the names passed (passEnv) that are set here, then the entry's own env. Nothing else of the
 *  caller's reaches it. TMPDIR and OGYGIA_OUT are set by the box alone: passing or declaring one is refused, so no step names a temp
 *  folder outside its own or an evidence folder its outputs do not cover. A caller that sets more (adds.stepEnv) refuses more. */
export function stepEnv(passEnv, declared, from = process.env) {
  if (!texts(passEnv)) throw new Error("the names to pass on (passEnv) are no list of texts");
  if (!named(declared)) throw new Error("its env is no object of names and values");
  if (valueFault(declared, "its env")) throw new Error(valueFault(declared, "its env"));
  for (const name of [...passEnv, ...Object.keys(declared)]) if (SET_BY_BOX.includes(name)) throw new Error(`${name} is the box's own and never reaches a step`);
  const env = {};
  for (const name of passEnv) if (from[name] !== undefined) env[name] = from[name];
  return { ...env, ...declared };
}

/** A step's environment as bubblewrap reads it from a descriptor (--args): cleared, then each name set. So it holds inside the
 *  wall only: the programs that build the wall never run with it, and no value stands on a command line, which every user of this computer
 *  may read. A name or a value that would be read as something else is refused. */
export function handed(env) {
  const words = ["--clearenv"];
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) continue;
    if (!name || /[=\0]/.test(name) || String(value).includes("\0")) throw new Error(`its environment holds ${JSON.stringify(name)}, which is no name and value a program can be given`);
    words.push("--setenv", name, String(value));
  }
  return Buffer.from(words.map((word) => `${word}\0`).join(""));
}

/** What a confined step sees (its declared inputs): each path it reads bound read-only where it is, a link (the
 *  system's /bin -> usr/bin) made again as the same link, and nothing else of the box: no home folder, no other checkout. A read
 *  that does not exist yet (an answers file nobody wrote) is skipped by bwrap, never made. at: the folder the view is put together in. */
export function confined(read, at = "") {
  return read.flatMap((path) => {
    let link = null;
    try { if (lstatSync(path).isSymbolicLink()) link = readlinkSync(path); } catch { /* missing: --ro-bind-try skips it */ }
    return link === null ? ["--ro-bind-try", path, `${at}${path}`] : ["--symlink", link, `${at}${path}`];
  });
}

// The system's own folders: a link there, or right under /, is the system's (/bin -> usr/bin), since no step's output may lie there (outputsRefused).
const SYSTEM = ["/usr", "/etc", "/bin", "/sbin", "/lib", "/lib32", "/lib64", "/libx32"];
const inside = (path, folder) => path === folder || path.startsWith(folder === "/" ? "/" : `${folder}/`);
/** The first link on the way to this path that is not the system's own, or null; what does not exist ends the way. A system's link that is
 *  itself the path is made again as a link (confined) and shows nothing of where it points. */
function foreignLink(path) {
  let at = "/", rest = path.split(sep).filter(Boolean);
  for (let links = 0; rest.length;) {
    const next = join(at, rest.shift());
    let kind; try { kind = lstatSync(next); } catch (error) { if (error.code === "ENOENT") return null; throw error; }
    if (!kind.isSymbolicLink()) { at = next; continue; }
    if (dirname(next) !== "/" && !SYSTEM.some((folder) => inside(next, folder))) return next;
    if (!rest.length) return null;
    if (++links > 40) return next;
    const target = readlinkSync(next); rest = [...target.split(sep).filter(Boolean), ...rest];
    if (isAbsolute(target)) at = "/";
  }
  return null;
}
/** Why the step may not read what it declares, or null. Refused: a read reached through a link that is not the system's own, which an
 *  earlier step may have left in an output, and one that is itself a socket, a pipe or a device: read-only does not close those. Asked again
 *  before each part of a step. */
export function readsRefused(reads) {
  for (const { pattern, path } of reads) {
    try {
      if (foreignLink(path)) return `its read ${pattern} is reached through a link`;
      const kind = lstatSync(path);
      if (!kind.isFile() && !kind.isDirectory() && !kind.isSymbolicLink()) return `its read ${pattern} is no plain file and no folder`;
    } catch (error) { if (error.code !== "ENOENT") return `its read ${pattern} cannot be looked at (${error.code ?? error.message})`; }
  }
  return null;
}

/** Why a step may not read what it also writes, or null. An output is laid over what lies in it, so a read that is an output, or lies in one,
 *  would be writable there, whatever the declaration says of it. The other way round is the usual one: an output inside a read. */
export function readsWritten(reads, outputs) {
  for (const read of reads) {
    const over = outputs.find((one) => (one.folder ? inside(read.path, one.path) : read.path === one.path));
    if (over) return `its read ${read.pattern} lies in its output ${over.pattern}, where the step could change it`;
  }
  return null;
}

/** A pattern as it stands, or refused: .. leads out of the evidence, the checkout or the tree it is declared in. */
const staying = (pattern) => { if (typeof pattern !== "string" || !pattern || pattern.includes("\0") || pattern.split("/").includes("..")) throw new Error(`${JSON.stringify(pattern)} is no path of a step: it is empty or has a .. part`); return pattern; };

/** Where one read pattern points: . is this tree, {repo}/ the checkout it is in (repo, declared by the
 *  caller), {evidence}/ the evidence, an absolute path itself, any other path one in this tree. */
export function readOf(pattern, { evidence, home = HOME, repo = null }) {
  const bare = staying(pattern).endsWith("/") && pattern.length > 1 ? pattern.slice(0, -1) : pattern, trim = (path) => path.length > 1 ? path.replace(/\/+$/, "") : path;
  if (bare === ".") return trim(home);
  if (bare === "{repo}" || bare.startsWith("{repo}/")) {
    if (!repo) throw new Error(`${pattern}: no checkout is declared`);
    return trim(join(repo, bare.slice("{repo}".length)));
  }
  if (bare === "{evidence}" || bare.startsWith("{evidence}/")) {
    if (!evidence) throw new Error("no evidence folder is declared");
    return trim(join(evidence, bare.slice("{evidence}".length)));
  }
  return trim(isAbsolute(bare) ? normalize(bare) : join(home, bare));
}

/** What closes the box of a step with declared reads: no network but its own empty loopback, its own
 *  processes, IPC, host name and cgroup view, no capability, no nested user namespace, its own session, no core dump, and nothing of it
 *  outlives the process that started it (so a TERM at its time limit ends it at once). It is process 1 itself: with bwrap's own
 *  process 1 between, the measuring parent read 4 ms where the step used 428. Its memory, processors and processes are its task's declared limits (limits.mjs), and so is what it writes and prints (room.mjs). What no step needs to ask the
 *  kernel is refused (calls.mjs, read from descriptor 9). Not closed: a hole in what is left of the host kernel
 *  (the tiny VM). */
const CLOSED = ["--unshare-all", "--unshare-user", "--disable-userns", "--die-with-parent", "--as-pid-1", "--new-session", "--cap-drop", "ALL", "--seccomp", "9"];
/** What closes the box gVisor stands in: all of that but one word, since gVisor needs user namespaces of its own (calls.mjs, GVISOR_ASKS). It
 *  has no capability outside them. */
const NESTED = CLOSED.filter((word) => word !== "--disable-userns");
const SHARED_MEMORY = String(64 * 1024 * 1024), LIMITS = ["--core=0"];

/** What stays of /proc for a closed step, each with its reason. bubblewrap gives the step a /proc of its own, which shows its own processes
 *  only; but the files there that describe the whole computer are the computer's. So every entry that is not named here is covered
 *  (procCovered): not by a list of what to hide, which a newer kernel's entry would not be on. Each of these was tried here with about
 *  thirty ordinary programs; where one failed without it, the reason says so. What they tell, a step can ask the kernel for anyway
 *  (sysinfo, uname), or read from the processor itself. */
export const PROC_KEPT = {
  meminfo: "the computer's memory: free ends with an error without it, and runtimes size themselves by it",
  stat: "the processors' times: node ends at once without it; it also tells when the computer started and how many processes it has started",
  uptime: "how long the computer has run: uptime ends with an error without it",
  cpuinfo: "the processor's kind and number: compilers and numeric libraries read it to choose their code",
  loadavg: "the load: make -l and the runtimes' own calls for it read it",
  version: "the kernel's version, which uname tells as well: scripts read it here",
  filesystems: "the file systems the kernel knows: the C library and mount's helpers ask it",
  cgroups: "the kinds of control group the kernel knows: Java and other runtimes read it to find their limits",
  sys: "the kernel's settings (/proc/sys), as a whole and read-only: the C library and most runtimes read limits there, and random/uuid; with it random/boot_id, the same for every step until the computer starts again",
  self: "the step's own process", "thread-self": "the step's own thread",
};

/** bubblewrap's words that cover what a closed step is not to read of /proc, to stand right after its --proc: every entry found there
 *  now but the process folders, PROC_KEPT and the links that lead into the step's own entries (mounts, net). A file is covered by an empty
 *  file and a folder by an empty folder (covers: { none, nothing }, the box's own, bound read-only), so the name is still there for a
 *  program that looks for it, and gives nothing. A step cannot take a cover away: it has no capability, gets no new user namespace, and
 *  mount and umount are refused (calls.mjs). proc: the box's own /proc, of the same kernel as the step's. A link that leads elsewhere cannot
 *  be covered, and throws: the step does not run. */
export function procCovered({ none, nothing }, proc = "/proc") {
  const words = [];
  for (const name of readdirSync(proc).sort()) {
    if (/^[0-9]+$/.test(name) || Object.hasOwn(PROC_KEPT, name)) continue;
    let kind; try { kind = lstatSync(join(proc, name)); } catch (error) { if (error.code === "ENOENT") continue; throw error; }   // gone since it was listed
    if (kind.isSymbolicLink()) {
      const to = readlinkSync(join(proc, name));
      if (["self", "thread-self"].includes(to.split("/")[0])) continue;
      throw new Error(`/proc/${name} is a link to ${to}, not into the step's own entries: the box cannot cover it`);
    }
    words.push("--ro-bind", kind.isDirectory() ? nothing : none, `/proc/${name}`);
  }
  return words;
}

/** The folders between an output and what else is bound or covered below it. Each is bound at its own place, which holds it there:
 *  a step cannot rename it, and so cannot carry a hidden path or another output of its own away and leave a link in its place. */
const between = (output, below) => below.filter((path) => path !== output && inside(path, output)).flatMap((path) => {
  const folders = [];
  for (let up = dirname(path); up !== output; up = dirname(up)) folders.push(up);
  return folders;
});

/** Where a step behind gVisor starts: this folder where its view holds it, else / (as bubblewrap does for a closed one). */
const standing = (folder, seen) => seen.some((path) => existsSync(path) && (inside(folder, path) || inside(path, folder))) ? folder : "/";

/** The wall's words (sandboxed) as the box starts them: the programs outside the wall by their absolute paths, the environment read
 *  from this descriptor (handed), and a closed step's limits (LIMITS, its file size) set out here, where nothing of the step's environment
 *  stands yet; the kernel hands them on, and no program inside can raise them. This is the only prlimit: inside the wall none is started,
 *  so a step's runtime need not hold one (a second one there held nothing: a step could put its own in its place). */
export function walled([, ...words], { fd, closed, fileMb = null }) {
  const limits = closed ? [program("prlimit"), ...LIMITS, ...(fileMb ? [`--fsize=${fileMb * 1024 * 1024}`] : []), "--"] : [];
  return [...limits, program("bwrap"), "--args", String(fd), ...words];
}

/** The hidden paths where they really lie, each once: the wall covers a path there, and nowhere else. A path named through a link, or one
 *  that is a link, is covered where it leads; so the step does not find it under its real name. One that is not there holds nothing and is
 *  left out. Refused with a sentence, never guessed: a hide that is no list, something in it that is no text, a path that is not
 *  absolute (the box does not guess the folder it would start from), and a path that cannot be looked at, since it could not be covered. */
export function hiddenOf(hide) {
  if (!Array.isArray(hide)) throw new Error("hide is no list of paths");
  return [...new Set(hide.flatMap((path) => {
    if (typeof path !== "string") throw new Error(`hide holds what is no text (${Array.isArray(path) ? "a list" : path === null ? "null" : typeof path})`);
    if (!isAbsolute(path)) throw new Error(`the hidden path ${JSON.stringify(path)} is not absolute: the box does not guess the folder it would start from`);
    try { return [realpathSync(path)]; } catch (error) {
      if (error.code === "ENOENT") return [];
      throw new Error(`the hidden path ${path} cannot be looked at (${error.code ?? error.message}), so it cannot be covered`);
    }
  }))];
}

/** The step's command inside a bubblewrap sandbox: with no declared reads (read null), the whole box READ-ONLY;
 *  with them, only the runtime and its reads (confined above), in a box closed by default (CLOSED above, its own /dev, read-only once
 *  everything is bound, with 64 MB of shared memory, a read-only root). Either way writable only its declared
 *  outputs (write) and its own folder (own: its temp folder and what the caller puts there), and for a closed step its shared memory
 *  (/dev/shm): that lies in memory, so its memory limit holds it and its disk limit does not count it. A device can be written through a
 *  read-only /dev, a new name there cannot be made. /proc is its own.
 *  The hidden paths are covered AFTER the outputs are bound, so an output that
 *  holds a hidden path never uncovers it; own is bound last, from inside the hidden steps folder. A hidden folder is covered by an empty
 *  tmpfs. What else is hidden, a file, a pipe or a socket, is covered by the box's empty file (blank), bound read-only: bubblewrap cannot put
 *  a folder there, and ended with "Not a directory" before anything of the step ran. A link is covered where it points. A step can
 *  neither read nor change what is covered, nor move it away. Without blank no words are made for a hidden path that is no folder: it is
 *  never left uncovered. Each hidden path is covered where it really lies (hiddenOf): a cover put at a link's own path would leave the
 *  file under its real name. Only hidden paths that
 *  exist are covered: a missing one holds nothing, and bwrap would create it. A step WITHOUT declared reads is not closed: it
 *  has the box's devices, network and processes, and Docker still answers inside, so it can still reach every file; closing
 *  the rest while that socket is there would only look like safety. gvisor (its runtime, and the descriptor of the step's declaration): the
 *  same view, put together in a folder of the box, and gVisor started, which serves it to the step; the command is in the declaration.
 *  covers: an empty file and an empty folder of the box, { none, nothing }: a closed step's /proc is covered with them (procCovered). The
 *  open wall is not covered, and behind gVisor the step reads gVisor's own /proc. */
export function sandboxed(argv, { write = [], hide = [], own = null, read = null, gvisor = null, covers = null, blank = null } = {}) {
  if (!texts(write) || (read !== null && !texts(read))) throw new Error("what a step reads and writes are lists of paths");
  const kinds = hiddenOf(hide).flatMap((path) => { try { return [{ path, folder: statSync(path).isDirectory() }]; } catch { return []; } }), present = kinds.map((one) => one.path);
  const closed = read !== null, places = [...new Set([...write, ...write.flatMap((path) => between(path, [...write, ...present]))])].sort((a, b) => a.length - b.length);
  const covered = (at = "") => kinds.flatMap(({ path, folder }) => {
    if (folder) return ["--tmpfs", `${at}${path}`];
    if (!blank) throw new Error(`the hidden path ${path} is no folder, and no empty file of the box is named to cover it with`);
    return ["--ro-bind", blank, `${at}${path}`];
  });
  if (gvisor) return ["bwrap", ...NESTED, "--proc", "/proc", ...around(gvisor.runtime, gvisor.fd), ...confined(read, STEP), ...places.flatMap((path) => ["--bind", path, `${STEP}${path}`]),
    ...covered(STEP), ...(own ? ["--bind", own, `${STEP}${own}`] : []), "--remount-ro", "/", "--", ...START];
  return ["bwrap", ...(closed ? [...CLOSED, ...confined(read), "--dev", "/dev", "--size", SHARED_MEMORY, "--tmpfs", "/dev/shm"] : ["--ro-bind", "/", "/", "--dev-bind", "/dev", "/dev"]), "--proc", "/proc", ...(closed && covers ? procCovered(covers) : []),
    ...places.flatMap((path) => ["--bind", path, path]), ...covered(),
    ...(own ? ["--bind", own, own] : []), ...(closed ? ["--remount-ro", "/dev", "--remount-ro", "/"] : []), "--", ...argv];
}

/** Where one output pattern points: a folder when it ends in /. made: the box makes it
 *  when it is missing, which it does only in the evidence and in the task's own tree, never at an absolute path. / is the computer's
 *  root, which outputsRefused refuses, and never the tree: that one is named ./ */
export function outputOf(pattern, { evidence, home = HOME }) {
  const folder = staying(pattern).endsWith("/"), bare = folder && pattern.length > 1 ? pattern.slice(0, -1) : pattern;
  if (bare === "{evidence}" || bare.startsWith("{evidence}/")) {
    if (!evidence) throw new Error("no evidence folder is declared");
    return { pattern, path: join(evidence, bare.slice("{evidence}".length)), folder, made: true };
  }
  return isAbsolute(bare) ? { pattern, path: bare, folder, made: false } : { pattern, path: join(home, bare), folder, made: true };
}

/** What the box is made of beside the system's folders: its own files, node, the folders of the programs it starts, its claims of disk. */
const OWN = [join(HOME, "box"), dirname(process.execPath), ...FOLDERS.folders, CLAIMS];

/** Makes what may be made, then why the step may not write its outputs, or null. Refused: a missing absolute output, a
 *  folder that is a file or the other way round, a path reached through a link (a step that wrote a link into the
 *  evidence must not widen the next step's outputs), an output in a hidden path, and one that would let a step change what the box itself
 *  is made of: the system's folders, or a place that holds or lies in one of own. The cause names the pattern only. */
export function outputsRefused(outputs, hide, own = OWN) {
  const there = (path) => { try { lstatSync(path); return true; } catch { return false; } };
  const real = (path) => { try { return realpathSync(path); } catch { return null; } };
  let hidden; try { hidden = hiddenOf(hide); } catch (error) { return error.message; }
  const ours = own.map((path) => real(path) ?? path);
  for (const one of outputs) {
    if (SYSTEM.some((folder) => inside(one.path, folder)) || ours.some((path) => inside(one.path, path) || inside(path, one.path))) return `its output ${one.pattern} holds, or lies in, what the box itself is made of`;
    if (one.made && !there(one.path)) {
      let up = dirname(one.path);
      while (!there(up)) up = dirname(up);
      if (real(up) !== up) return `its output ${one.pattern} is reached through a link`;
      mkdirSync(one.folder ? one.path : dirname(one.path), { recursive: true });
      if (!one.folder) closeSync(openSync(one.path, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | fsConstants.O_NOFOLLOW, 0o644));
    }
    if (!there(one.path)) return `its output ${one.pattern} does not exist; the worker makes outputs only in the evidence and in the task's own tree`;
    const kind = lstatSync(one.path);
    if (kind.isSymbolicLink() || real(one.path) !== one.path) return `its output ${one.pattern} is reached through a link`;
    if (one.folder ? !kind.isDirectory() : !kind.isFile()) return `its output ${one.pattern} is ${one.folder ? "no folder" : "no plain file"}`;
    if (hidden.some((path) => one.path === path || one.path.startsWith(`${path}/`))) return `its output ${one.pattern} lies in a path the worker hides`;
  }
  return null;
}

/** A step's measuring parent (python3 -I -S, the standard library only). Its first word is the descriptors it hands on, a comma between
 *  them (the step's environment for bubblewrap, a step's declaration for gVisor), or empty. It runs the step with no descriptor beyond that and 0-2 (subprocess closes the
 *  rest, so the step cannot write the numbers), and once the step's processes have
 *  exited it writes on its fd 3 what they used, from getrusage(RUSAGE_CHILDREN): CPU (user + system) and the largest
 *  resident set of any ONE of them in KiB; and the signal the step died of. A command that does not start exits 127. Its second word is
 *  the process that started it: it asks the kernel to be killed when that one ends (prctl PR_SET_PDEATHSIG), so the step's wall, which
 *  ends with this parent, ends too. Nothing starts when that cannot be asked, or when that process is gone already. */
export const MEASURE = [
  "import ctypes, json, os, resource, subprocess, sys",
  "if ctypes.CDLL(None, use_errno=True).prctl(1, 9, 0, 0, 0) != 0 or os.getppid() != int(sys.argv[2]):",
  "    sys.exit(127)",
  "try:",
  "    step = subprocess.run(sys.argv[3:], pass_fds=[int(fd) for fd in sys.argv[1].split(',') if fd])",
  "except OSError:",
  "    sys.exit(127)",
  "use = resource.getrusage(resource.RUSAGE_CHILDREN)",
  "os.write(3, json.dumps({'cpuMs': round((use.ru_utime + use.ru_stime) * 1000), 'peakRssKb': use.ru_maxrss,",
  "                        'signal': -step.returncode if step.returncode < 0 else None}).encode())",
  "sys.exit(step.returncode if step.returncode >= 0 else 128 - step.returncode)",
].join("\n");

const signalNamed = (number) => Object.keys(constants.signals).find((name) => constants.signals[name] === number) ?? null;

/** The cost handed in with a result: the members that were measured, none invented; undefined when nothing was. */
export function measured(cost) {
  if (!cost) return undefined;
  const kept = Object.fromEntries(Object.entries(cost).filter(([, value]) => value !== null && value !== undefined));
  return Object.keys(kept).length ? kept : undefined;
}

/** Two parts of one step (run, then): wall time added, CPU added only when both were measured, the larger peak. */
export function summed(first, second) {
  const both = (name, join) => first[name] == null || second[name] == null ? null : join(first[name], second[name]);
  return { wallMs: first.wallMs + second.wallMs, cpuMs: both("cpuMs", (a, b) => a + b), peakRssKb: both("peakRssKb", Math.max) };
}

// Runs one command in its own process group with exactly env; at timeoutMs TERM, a minute later KILL (graceMs).
// cost.wallMs always; with measure, cost.cpuMs and cost.peakRssKb from the measuring parent (null when it
// could not report: the group was killed, or it did not start).
// handed is what bubblewrap reads from descriptor handedTo(measure), or a list of such, each from the next descriptor. python3 is the system's own, by its absolute path.
// With prints (room.mjs) the command reads nothing and prints into them. Else it holds our own input and log, and whoever holds the
// log can empty it.
const handedTo = (measure) => measure ? 4 : 3;
export function runCommand(argv, { cwd = HOME, env = stepEnv(["PATH", "HOME"], {}), timeoutMs, graceMs = 60000, measure = false, prints = null, handed = [] } = {}) {
  return new Promise((resolve) => {
    const started = Date.now(), pieces = [handed ?? []].flat();
    const command = measure ? [program("python3") ?? "/usr/bin/python3", "-I", "-S", "-c", MEASURE, pieces.map((_, at) => handedTo(measure) + at).join(","), String(process.pid), ...argv] : argv;
    const child = spawn(command[0], command.slice(1), { cwd, env, stdio: [...(prints ? ["ignore", "pipe", "pipe"] : ["inherit", "inherit", "inherit"]), ...(measure ? ["pipe"] : []), ...pieces.map(() => "pipe")], detached: true });
    // a wall that did not start reads nothing: the command's own end says so
    pieces.forEach((piece, at) => child.stdio[handedTo(measure) + at]?.on("error", () => {}).end(piece));
    if (prints) for (const from of [1, 2]) child.stdio[from].on("data", (chunk) => prints.take(chunk, from));
    let timedOut = false, hard, report = "";
    if (measure) child.stdio[3].on("data", (chunk) => { report += chunk; });
    const soft = setTimeout(() => { timedOut = true; process.kill(-child.pid, "SIGTERM"); hard = setTimeout(() => process.kill(-child.pid, "SIGKILL"), graceMs); }, timeoutMs);
    const cost = (used) => ({ wallMs: Date.now() - started, cpuMs: used?.cpuMs ?? null, peakRssKb: used?.peakRssKb ?? null });
    child.on("error", () => { clearTimeout(soft); clearTimeout(hard); resolve({ code: 127, signal: null, timedOut, cost: cost(null) }); });
    // measured: "close" comes after fd 3 is read to its end; the step never holds fd 3, so it is not kept open by a leftover
    child.on(measure || prints ? "close" : "exit", (code, signal) => {
      clearTimeout(soft); clearTimeout(hard);
      let used = null;
      try { used = report ? JSON.parse(report) : null; } catch { used = null; }
      const died = used?.signal ? signalNamed(used.signal) : null;
      resolve({ code: died ? null : code, signal: died ?? signal, timedOut, cost: cost(used) });
    });
  });
}

// The steps that run now, each with its paths. A step's paths are looked at (outputsRefused, readsRefused) and then bound by name, so
// nobody may move them in between: a step waits while one of its paths lies below an output of a step that runs, or a path of such a step below
// one of its outputs. The same output for both is no matter: a step cannot replace the folder it was given. Steps of another process are not seen
// (docs/walls.md).
const RUNNING = new Set();
const below = (paths, outputs) => paths.some((path) => outputs.some((output) => path !== output && inside(path, output)));
async function alone(mine, timeoutMs, run) {
  for (const until = Date.now() + timeoutMs; [...RUNNING].some((one) => below(mine.paths, one.outputs) || below(one.paths, mine.outputs));) {
    if (Date.now() >= until) return run("a step that runs now writes a folder one of its paths lies in, or the other way round, and did not end in time");
    await new Promise((next) => setTimeout(next, 50));
  }
  RUNNING.add(mine);
  try { return await run(null); } finally { RUNNING.delete(mine); }
}

// steps: a folder only the box sees: the caller's, or one the runner makes for its first step and removes with its last, so that a program
// with a runner for each task keeps no folder for each. Each step gets a fresh folder in it with its own temp folder (TMPDIR), the
// run and its then share it; the whole folder is hidden from every step and only the step's own is bound back, so a step can
// neither read nor change another step's files. The temp folder keeps its real path, so what a step hands Docker from it
// is there for Docker too. Removed once the step has handed in. The step writes nothing but its
// declared outputs (entry.outputs) and that folder. repo: the checkout {repo}/ reads point into, when the caller has one. home: the
// tree . and every other relative read and output point into, and where the step runs: this tree (HOME) unless the caller has its own.
// gvisor: gVisor's runtime for the room gvisor (gvisor.mjs): the one OGYGIA_GVISOR declares, unless another.
// cleanMs: the most the clean-up after a step, and the look at what it left, may take, each; 30 s unless another (room.mjs, CLEAN_MS).
// adds: what a caller adds to every step:
//   stepEnv(passEnv, declared)  the step's environment, refusing at least what this file's stepEnv refuses
//   refused(entry)              why the step may not run, or null; asked before its limits are set
//   enter(entry, own)           once its folder is made: {env, argv(argv), after(result) -> {result, noted}, close()}
// the longest time a timer of node holds; a longer one would fire after one millisecond
const TIMER = 2 ** 31 - 1;

/** Why this is no step the box can run, or null. Its command (run), and what follows it (then) when there is one, are each a list of at
 *  least one text: the command, not empty, then its words, none with a NUL in it. Its time limit (timeoutMs) is a whole number of
 *  milliseconds from 1 to what a timer holds. Its outputs and its reads are lists of texts, its env an object. Nothing here is guessed: a
 *  text is not cut into letters, a missing limit is not "at once". */
export function stepFault(entry, timeoutMs) {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) return "a step is declared as an object: its run, outputs, reads, limits and wall";
  // a list that is written as a text is no list: its letters are never taken as paths, of which "/" would be one
  if (entry.outputs !== undefined && entry.outputs !== null && !texts(entry.outputs)) return "its outputs are no list of paths: each path is a text of its own in a list";
  if (entry.reads !== undefined && !texts(entry.reads)) return "its reads are no list of paths: each path is a text of its own in a list";
  if (entry.env !== undefined && entry.env !== null && !named(entry.env)) return "its env is no object of names and values";
  if (entry.env && valueFault(entry.env, "its env")) return valueFault(entry.env, "its env");
  if (!command(entry.run)) return "its run is no list of at least one text: the command, then its words";
  if (entry.then !== undefined && entry.then !== null && !command(entry.then)) return "its then is no list of at least one text: the command, then its words";
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > TIMER) return `it names no time limit: timeoutMs must be a whole number of milliseconds from 1 to ${TIMER}`;
  return null;
}

/** Why a runner that was given this runs no step, or null. Its lists (passEnv, hide, runtime) are lists of texts; its folders are paths
 *  written as texts; gVisor's runtime is what gvisor.mjs reads from a file of checksums; what it calls is a function. Looked at for every
 *  step, so a runner that was made wrong refuses each one with a sentence and throws nothing. */
function runnerFault({ evidence, passEnv, hide, steps, runtime, repo, home, cgroups, gvisor, free, cleanMs, say, adds }) {
  const list = [["passEnv", passEnv], ["hide", hide], ["runtime", runtime]].find(([, one]) => !texts(one));
  if (list) return `the runner's ${list[0]} is no list of texts`;
  const none = (one) => one === null || one === undefined;
  const path = [["evidence", evidence, true], ["steps", steps, true], ["repo", repo, true], ["home", home, false], ["cgroups", cgroups, false]].find(([, one, may]) => !(typeof one === "string" || (may && none(one))));
  if (path) return `the runner's ${path[0]} is no path written as a text`;
  const runtimeOfGvisor = (one) => named(one) && (typeof one.fault === "string" || (typeof one.runsc === "string" && named(one.files) && Object.values(one.files).every((sum) => typeof sum === "string")));
  if (!none(gvisor) && !runtimeOfGvisor(gvisor)) return "the runner's gvisor is no runtime of gVisor as gvisor.mjs reads it from a file of checksums";
  if (!named(adds) || ["stepEnv", "refused", "enter"].some((name) => adds[name] !== undefined && typeof adds[name] !== "function")) return "the runner's adds is no object of functions (stepEnv, refused, enter)";
  if (typeof say !== "function" || (free !== undefined && typeof free !== "function")) return `the runner's ${typeof say !== "function" ? "say" : "free"} is no function`;
  if (cleanMs !== undefined && !(typeof cleanMs === "number" && !Number.isNaN(cleanMs))) return "the runner's cleanMs is no number of milliseconds";
  return null;
}

// the trees of control groups a runner of this process was made for
const CLEARED = new Set();
export const runEntry = (evidence, passEnv, hide = [], { measure = false, steps: given = null, runtime = [], repo = null, home = HOME, cgroups = CGROUPS, calls = filter, gvisor = RUNTIME, free, cleanMs, say = (text) => process.stdout.write(text), adds = {} } = {}) => {
  warmed();   // a watcher's thread starts now, before the first step asks for one
  // what ends the process ends its steps and removes their groups first (Ctrl-C, SIGTERM, a closed terminal: scratch.mjs)
  atEnd(closedNow);
  // what a worker that is gone left in this tree of control groups: its empty groups go, once for each tree, and nothing is ended
  if (typeof cgroups === "string" && !CLEARED.has(cgroups)) { CLEARED.add(cgroups); cleared(cgroups, { kill: false }).catch(() => {}); }
  // the folder of this runner's steps: the caller's, or its own, which is there only while one of its steps runs
  let mine = null, busy = 0;
  const entered = (at) => { busy++; return at ?? (mine ??= tempFolder("box-steps-")); };
  const left = () => { if (--busy || !mine) return; const folder = mine; mine = null; try { drop(folder); } catch (error) { console.error(`the folder of a runner's steps ${folder} stays: ${error.code ?? error.message}`); } };
  return async (entry, how) => {
  let started = Date.now(); const timeoutMs = how?.timeoutMs;
  const not = (why) => ({ code: null, signal: null, timedOut: false, cost: { wallMs: Date.now() - started, cpuMs: null, peakRssKb: null }, refused: why });
  // what is no step at all is refused first: nothing of it is run, and nothing is made for it
  // and so is every step of a runner that was given something else than it takes: a text for passEnv, hide or runtime is never cut into letters
  const unfit = stepFault(entry, timeoutMs) ?? runnerFault({ evidence, passEnv, hide, steps: given, runtime, repo, home, cgroups, gvisor, free, cleanMs, say, adds });
  if (unfit) return not(unfit);
  // the box's own word on the environment is a refusal; what a caller's own stepEnv throws is the caller's, and stays thrown
  let env;
  if (adds.stepEnv) { env = adds.stepEnv(passEnv, entry.env ?? {}); if (!named(env)) return not("the caller's stepEnv gave no object of names and values"); if (valueFault(env, "the caller's stepEnv")) return not(valueFault(env, "the caller's stepEnv")); }
  else try { env = stepEnv(passEnv, entry.env ?? {}); } catch (error) { return not(error.message); }
  // the wall it declares, the strongest when it declares none; one that is not here is never replaced by a lighter one
  const missing = () => wallMissing(entry, undefined, gvisor), unwalled = wallFaults(entry)[0];
  if (unwalled) return not(unwalled);
  // a folder of the caller that is not there is a refusal like a path that leads elsewhere
  const real = (path, what) => { try { return path ? realpathSync(path) : path; } catch (error) { throw new Error(`the ${what} ${path} cannot be used (${error.code ?? error.message})`); } };
  const itsOwn = roomOf(entry) === "gvisor", ours = [...OWN, cgroups, ...(gvisor?.runsc ? [dirname(gvisor.runsc)] : [])];
  let base, tree, checkout, stepsAt = null, outputs, reads = null;
  try {
    base = real(evidence, "evidence folder"); tree = real(home, "tree"); checkout = real(repo, "checkout");
    // the folder of the steps where it really lies, since it is hidden there; and every hidden path can be covered, or the step does not run
    if (given !== null && given !== undefined) stepsAt = real(given, "folder of the steps");
    hiddenOf(hide);
    handed(env); outputs = (entry.outputs ?? []).map((pattern) => outputOf(pattern, { evidence: base, home: tree }));
    if (entry.reads !== undefined) reads = [...runtime, ...entry.reads].map((pattern) => ({ pattern, path: readOf(pattern, { evidence: base, home: tree, repo: checkout }) }));
  } catch (error) { return not(error.message); }
  // what the caller gave is looked at before what this computer lacks: a wrong step is wrong on every computer
  const lacking = missing() ?? (measure && !program("python3") ? "python3, which measures a step, is missing on this computer" : null);
  if (lacking) return not(lacking);
  const written = outputs.map((one) => one.path), read = reads?.map((one) => one.path) ?? null;
  const one = async (crossed, steps) => {
    if (crossed) return not(crossed);
    started = Date.now();
    // asked before each part of the step, since its run may have moved what its then is bound to
    const moved = () => outputsRefused(outputs, [...hide, steps], ours) ?? readsRefused(reads ?? []) ?? missing();
    const refused = moved() ?? readsWritten(reads ?? [], outputs) ?? adds.refused?.(entry) ?? null;
    if (refused) return not(refused);
    // a boxed step has the limits its task declares, or it does not run
    let group = null, asked = null, room = null;
    if (entry.reads !== undefined) {
      try { asked = itsOwn ? calls({ asks: GVISOR_ASKS }) : calls(); } catch (error) { return not(error.message); }
      if (limitFault(entry.limits)) return not(`it declares no limits (${limitFault(entry.limits)})`);
      const short = roomFault(entry.limits.diskMb); if (short) return not(short);
      try { group = grouped(itsOwn ? { ...entry.limits, processes: programsFor(entry.limits.processes) } : entry.limits, cgroups); } catch (error) { return not(`its limits cannot be set here (${error.code ?? error.message})`); }
    }
    // from here on whatever happens, a caller's enter that throws too, the step's group, its folder and the files beside it go
    let own = null, asking = null, blank = null, covers = null, opened = null, prints = null, eye = null, done, ran = false, after = null;
    try {
      own = tempFolder("step-", steps); const scratch = join(own, "tmp");
      mkdirSync(scratch, { mode: 0o700 });
      // its system call filter lies beside its folder, never in it: the step could rewrite it there before its then
      asking = `${own}.calls`; if (asked) writeFileSync(asking, asked, { mode: 0o600 });
      // what covers lies beside its folder too, read-only: an empty file for every step, laid over a hidden path that is no folder (sandboxed),
      // and for a closed step's /proc that file and an empty folder
      blank = `${own}.none`; writeFileSync(blank, "", { mode: 0o400 });
      covers = asked && !itsOwn ? { none: blank, nothing: `${own}.nothing` } : null;
      if (covers) mkdirSync(covers.nothing, { mode: 0o500 });
      opened = adds.enter ? await adds.enter(entry, own) : null;
      // what a caller's enter gives is looked at like the step itself: its env, and what it makes of each command
      if (opened?.env !== undefined && opened.env !== null && !named(opened.env)) return not("the env the caller's enter() gives is no object of names and values");
      if (opened?.env && valueFault(opened.env, "the caller's enter()")) return not(valueFault(opened.env, "the caller's enter()"));
      if (opened?.argv && ![entry.run, ...(entry.then ? [entry.then] : [])].every((argv) => command(opened.argv(argv)))) return not("what the caller's enter() makes of a command is no list of at least one text");
      // OGYGIA_OUT is the evidence where it really lies, where its outputs are bound: a path through a link is no folder inside the box
      Object.assign(env, { ...opened?.env, TMPDIR: scratch, ...(evidence ? { OGYGIA_OUT: base } : {}) });
      const within = group ? (argv) => group.argv(argv, asking) : (argv) => argv, fileMb = group ? entry.limits.diskMb : null;
      const words = opened?.argv ? (argv) => { const made = opened.argv(argv); if (!command(made)) throw new Error("what the caller's enter() makes of a command is no list of at least one text"); return made; } : (argv) => argv, view = { write: written, hide: [...hide, steps], own, read, covers, blank }, fd = handedTo(measure), how = (ms) => ({ cwd: tree, env: OURS, timeoutMs: ms, measure, prints });
      const part = itsOwn ? async (argv, ms) => {
        const before = group.used().cpuMs, step = declaration({ argv: words(argv), env, cwd: standing(tree, [...read, ...written, own]), writes: [...written, own].sort((a, b) => a.length - b.length), processes: entry.limits.processes, fileMb, sharedMemory: SHARED_MEMORY });
        // the file size is held by gVisor's kernel: its own memory is a file as well, larger than a step's may be
        const ran = await runCommand(within(walled(sandboxed(null, { ...view, gvisor: { runtime: gvisor, fd: fd + 1 } }), { fd, closed: true })), { ...how(ms), handed: [handed({}), step] });
        // the measuring parent misses the step's memory, and in some runs most of its processors' time, so the group says what the step used, gVisor's part with it
        if (!measure) return ran;
        const { cpuMs, peakRssKb } = group.used(); return { ...ran, cost: { ...ran.cost, cpuMs: cpuMs - before, peakRssKb } };
      } : (argv, ms) => runCommand(within(walled(sandboxed(words(argv), view), { fd, closed: read !== null, fileMb })), { ...how(ms), handed: handed(env) });
      // the step's watcher, in a thread of its own (room.mjs): no look at this step holds up another step's time limit. A step without
      // limits is not watched; what lies in its outputs before it runs is still noted, for what it leaves
      prints = group && printed(entry.limits.printKb, say); eye = await watching([...written, own], group ? entry.limits.diskMb : null, { kill: group?.kills ?? null, end: group?.end, free, cleanMs });
      // its disk is counted with the running steps' from here on; looked at again, since a caller's enter may have waited
      room = group && claimed(entry.limits.diskMb); if (room?.fault ?? (group && eye.fault)) return not(room.fault ?? eye.fault);
      const shifted = moved(); if (shifted) return not(shifted);   // looked at again: a caller's enter may have waited
      ran = true;
      const first = await part(entry.run, timeoutMs);
      let result = first;
      if (first.code === 0 && !first.timedOut && entry.then) {
        const why = moved(), second = why ? null : await part(entry.then, Math.max(1, timeoutMs - (Date.now() - started)));
        result = why ? { ...not(`its then did not run: ${why}`), cost: first.cost } : { ...second, cost: summed(first.cost, second.cost) };
      }
      const over = group ? group.over() ?? await eye.over() : undefined, kept = opened?.after ? opened.after(result) : { result, noted: null }, counted = { ...kept.result, ...(over ? { over } : {}) };
      const noted = [counted.noted, prints?.noted(), kept.noted].filter(Boolean).join("; ");
      done = noted ? { ...counted, noted } : counted;
    } finally {
      opened?.close?.(); prints?.close(); room?.release?.();
      try { await group?.close(); } catch (error) { console.error(`a step's control group stays: ${error.message}`); }
      // its watcher's last work, in its thread, once the step's processes are gone: what a step that was ended wrote too much of is removed;
      // the step's own folder goes, what the step shut in it opened first; and its outputs are looked through for what is no plain file and
      // no folder (room.mjs: ended, notPlain). A folder that cannot go stays, said here and in the result
      // a step that never got its watcher (its folder could not be made, or a caller's enter threw) has its folder removed here
      after = eye ? await eye.close(ran ? outputs.map(({ pattern, path }) => ({ pattern, path })) : null, own) : { stays: null, own: null, left: null };
      try { for (const file of [asking, blank]) if (file) rmSync(file, { force: true }); if (covers) rmSync(covers.nothing, { recursive: true, force: true }); if (own && !after.own) drop(own); } catch (error) { after.own ??= error.code ?? error.name; }
      if (after.own) console.error(`a step's own folder ${own} stays: ${after.own}`);
    }
    // what could not be removed is said in the result, and so is what the step left that is no plain file: named, never refused, since a
    // link may be an honest one
    const noted = [done.noted, after.stays, after.own && `its own folder ${own} stays: ${after.own}`].filter(Boolean).join("; ");
    return { ...done, ...(noted ? { noted } : {}), ...(after.left ? { notPlain: after.left } : {}) };
  };
  return alone({ outputs: outputs.filter((one) => one.folder).map((one) => one.path), paths: [...written, ...(read ?? [])] }, timeoutMs, async (crossed) => { const steps = entered(stepsAt); try { return await one(crossed, steps); } finally { left(); } });
  };
};
