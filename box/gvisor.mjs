// gVisor, the runtime of the room gvisor (walls.mjs): which files it is, declared by the caller and checked before every start. gVisor
// is its makers' work and lies in no file of this repository; how to get it and declare it: INSTALL.md of the repository ogygia.
import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readSync, readdirSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";

const SUM = /^([0-9a-f]{64}) [ *](\/[^\0]*)$/, SIDE = "gvisor-bin";   // the folder beside runsc that it starts its other programs from

/** The runtime a declaration names, text as sha256sum prints it: a checksum and an absolute path on each line. One file is runsc, every other
 *  one lies in the folder beside it. { runsc, files: { path: checksum } } or { fault }. */
export function runtimeOf(text) {
  const files = {};
  for (const line of text.split("\n").filter((one) => one.trim())) {
    const [, sum, path] = SUM.exec(line) ?? [];
    if (!path || join(path) !== path) return { fault: `the line ${JSON.stringify(line.slice(0, 120))} is no checksum and absolute path, as sha256sum prints them` };
    if (files[path]) return { fault: `it names ${path} twice` };
    files[path] = sum;
  }
  const runsc = Object.keys(files).filter((path) => basename(path) === "runsc");
  if (runsc.length !== 1) return { fault: `it names ${runsc.length} files called runsc, not one` };
  const other = Object.keys(files).find((path) => path !== runsc[0] && dirname(path) !== join(dirname(runsc[0]), SIDE));
  return other ? { fault: `${other} is not runsc and does not lie in ${SIDE}/ beside it` } : { runsc: runsc[0], files };
}

/** The runtime the file named by OGYGIA_GVISOR declares; null when nothing is declared: no path and no name is guessed. */
export function declaredRuntime(file) {
  if (file === undefined) return null;
  if (!isAbsolute(file)) return { fault: `OGYGIA_GVISOR is ${JSON.stringify(file)}: the absolute path of a file with gVisor's checksums, or unset` };
  try { const runtime = runtimeOf(readFileSync(file, "utf8")); return runtime.fault ? { fault: `OGYGIA_GVISOR, ${file}: ${runtime.fault}` } : runtime; } catch (error) { return { fault: `OGYGIA_GVISOR, ${file}, cannot be read (${error.code ?? error.message})` }; }
}
export const RUNTIME = declaredRuntime(process.env.OGYGIA_GVISOR);

// A file is read once, and again when anything about it changed: the kernel sets the time of its last change (ctime), and an ordinary user cannot set it back.
// That time moves in steps of some milliseconds, so what was read of a file changed just before is not kept: a second change may carry the same time.
const READ = new Map(), SETTLED_MS = 1000;
function sumOf(path) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const kind = fstatSync(fd, { bigint: true }), key = [kind.dev, kind.ino, kind.size, kind.mtimeNs, kind.ctimeNs].join(" ");
    if (READ.get(path)?.key === key) return READ.get(path).sum;
    const hash = createHash("sha256"), piece = Buffer.allocUnsafe(1024 * 1024);
    for (let got; (got = readSync(fd, piece)) > 0;) hash.update(piece.subarray(0, got));
    const sum = hash.digest("hex"); if (Date.now() - Number(kind.ctimeMs) > SETTLED_MS) READ.set(path, { key, sum }); return sum;
  } finally { closeSync(fd); }
}

/** Why this runtime cannot be started, or null: nothing is declared, or a file is missing, reached through a link, not the one its checksum
 *  names, or lies among its programs and is not declared. */
export function runtimeFault(runtime = RUNTIME) {
  if (!runtime) return "no runtime of gVisor is declared (OGYGIA_GVISOR)";
  if (runtime.fault) return runtime.fault;
  for (const [path, sum] of Object.entries(runtime.files)) {
    try {
      if (realpathSync(path) !== path) return `${path} is reached through a link`;
      const kind = lstatSync(path);
      if (!kind.isFile() || !(kind.mode & 0o111)) return `${path} is no program`;
      if (sumOf(path) !== sum) return `${path} is not the file its checksum names`;
    } catch (error) { return error.code === "ENOENT" ? `${path} is missing` : `${path} cannot be read (${error.code ?? error.message})`; }
  }
  const side = join(dirname(runtime.runsc), SIDE);
  try {
    const more = readdirSync(side).map((name) => join(side, name)).find((path) => !runtime.files[path]);
    if (more) return `${more} lies among gVisor's programs and no checksum is declared for it`;
  } catch (error) { if (error.code !== "ENOENT") return `${side} cannot be read (${error.code ?? error.message})`; }
  return null;
}

/** Where the step's own view of the files is put together inside the box: gVisor serves it to the step as its root. */
export const STEP = "/step";
const AT = "/gvisor", BUNDLE = "/bundle", STATE = String(16 * 1024 * 1024);
// directfs off: gVisor's file server opens, moves and removes files, not its kernel. It stands where the box bound them, so what is bound at its
// place stays there (box.mjs, between): with directfs on, a step moved a folder that holds a hidden path away. No socket and no pipe of the
// computer is opened (host-uds, and host-fifo by default), no layer over the files, and its groups are the box's.
const FLAGS = ["--rootless", "--network=none", "--platform=systrap", "--ignore-cgroups", "--directfs=false", "--overlay2=none", "--host-uds=none", "--host-fifo=none", "--root=/run"];

/** gVisor's own part of the box, as bubblewrap's words: only its declared files, /dev/null, an empty /tmp and a small /run, in memory, for its state,
 *  and the declaration of the step, read from this descriptor. */
export const around = ({ runsc, files }, fd) => ["--dev-bind", "/dev/null", "/dev/null", "--size", STATE, "--tmpfs", "/run", "--dir", "/tmp",
  ...Object.keys(files).flatMap((path) => ["--ro-bind", path, join(AT, path.slice(dirname(runsc).length))]), "--perms", "0400", "--ro-bind-data", String(fd), `${BUNDLE}/config.json`];
export const START = [`${AT}/runsc`, ...FLAGS, "run", "--bundle", BUNDLE, "step"];

/** The step as gVisor reads it (an OCI runtime configuration): its command, its environment, a read-only root, its outputs writable, a /dev that
 *  is read-only as a closed step's is, with its shared memory beside it, and a
 *  user without any capability. processes and fileMb: held by gVisor's kernel. */
export function declaration({ argv, env, cwd, writes, processes, fileMb, sharedMemory }) {
  const limit = (type, most) => ({ type, hard: most, soft: most });
  return Buffer.from(JSON.stringify({ ociVersion: "1.0.0", hostname: "step", root: { path: STEP, readonly: true },
    process: { terminal: false, user: { uid: 0, gid: 0 }, args: argv, cwd, env: Object.entries(env).filter(([, value]) => value !== undefined).map(([name, value]) => `${name}=${value}`), noNewPrivileges: true, capabilities: {},
      rlimits: [limit("RLIMIT_CORE", 0), limit("RLIMIT_FSIZE", fileMb * 1024 * 1024), limit("RLIMIT_NPROC", processes)] },
    mounts: [{ destination: "/proc", type: "proc", source: "proc" }, { destination: "/dev", type: "tmpfs", source: "tmpfs", options: ["ro"] }, { destination: "/dev/shm", type: "tmpfs", source: "tmpfs", options: [`size=${sharedMemory}`] },
      ...writes.map((path) => ({ destination: path, type: "bind", source: `${STEP}${path}`, options: ["rw", "rbind"] }))],
    linux: { namespaces: ["pid", "network", "ipc", "uts", "mount"].map((type) => ({ type })) } }));
}

/** The programs the step's group may hold for a step that declares so many: gVisor runs each of the step's in one of its own and serves it with up to
 *  one more thread, and has about 40 threads itself (measured on 16 processors: 36 to 42 for a step that does nothing, 2 more for each of 60). */
export const programsFor = (processes) => 2 * processes + 64;
