// What one boxed step may take of the computer: a control group of its own (cgroup v2), made before the step starts and
// removed after it. A program's own limits do not hold it: Java with -Xmx64m took 1.5 GB outside its heap when we measured it.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { program } from "./walls.mjs";

// The cgroup v2 group the box makes its steps' groups in: the whole tree where this process may write it (a container of its own), or
// the group systemd delegated to an ordinary user, which delegated.mjs names in OGYGIA_CGROUP (a Raspberry Pi, for example, without root).
export const CGROUPS = process.env.OGYGIA_CGROUP || "/sys/fs/cgroup", GROUP = "world-step-";
// The PID namespace this process lives in, as the kernel numbers it, or null where /proc does not say. A worker's number means something
// only inside its namespace: seen from another container that shares the tree of control groups, the number of a worker that lives
// names nothing, or names another program. So a group's name carries both, and only a group of this namespace is ever cleared from here.
export const SPACE = (() => { try { return /^pid:\[(\d+)\]$/.exec(readlinkSync("/proc/self/ns/pid"))?.[1] ?? null; } catch { return null; } })();
const PERIOD = 100000, BOUNDS = { memoryMb: [16, 65536, true], cpus: [0.1, 64, false], processes: [4, 4096, true], diskMb: [1, 1048576, true], printKb: [1, 1048576, true] };

/** Why these limits are none, or null: memoryMb, cpus, processes, and what room.mjs watches (diskMb, printKb), each a number in its bounds, and nothing beside them. */
export function limitFault(limits) {
  if (limits === undefined || limits === null || typeof limits !== "object") return "limits must name memoryMb, cpus, processes, diskMb and printKb";
  const other = Object.keys(limits).find((key) => !(key in BOUNDS));
  if (other !== undefined) return `limits knows no ${other}`;
  for (const [key, [least, most, whole]] of Object.entries(BOUNDS)) {
    const value = limits[key];
    if (typeof value !== "number" || !(value >= least && value <= most) || (whole && !Number.isInteger(value))) return `limits ${key} must be a ${whole ? "whole " : ""}number from ${least} to ${most}`;
  }
  return null;
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
// the groups of this process that are not removed yet
const OPEN = new Set();

/** Ends whatever is still in a group and removes it; the kernel lets go of a group a moment after its last process. */
async function removed(path) {
  try { writeFileSync(join(path, "cgroup.kill"), "1"); } catch (error) { if (error.code === "ENOENT") return; throw error; }
  for (let tried = 0; ; tried++) {
    try { rmdirSync(path); return; } catch (error) {
      if (error.code === "ENOENT") return;
      if (error.code !== "EBUSY" || tried === 100) throw error;
      await pause(20);
    }
  }
}

/** How a step's swap is held. offered: the kernel shows memory.swap.max in a step's group, and the step gets none. Where it
 *  does not (a kernel without swap accounting), memory.max alone holds a step only while no swap is active: swaps lists none after its
 *  heading. Active swap there, or a swaps that cannot be read, is refused by name. { set, says } or { refused }. */
export function swapHeld({ offered, swaps = "/proc/swaps" }) {
  if (offered) return { set: true, says: "the kernel bounds a step's swap (memory.swap.max): a step gets none" };
  let listed;
  try { listed = readFileSync(swaps, "utf8"); } catch (error) { return { refused: `${swaps} cannot be read (${error.code ?? error.message}), so nobody can say that no swap is active, and the kernel offers no memory.swap.max` }; }
  const active = listed.split("\n").slice(1).filter((line) => line.trim() !== "").length;
  return active === 0 ? { set: false, says: `the kernel offers no memory.swap.max and no swap is active (${swaps}): memory.max alone holds a step` }
    : { refused: `swap is active (${swaps}: ${active} of them) and the kernel offers no memory.swap.max, so a step's memory could go to swap past its limit: turn swap off, or boot a kernel with swap accounting (INSTALL.md)` };
}

/** A group with these limits, named for this worker: its number, the PID namespace it lives in (SPACE) where that is known, and a random
 *  end. Throws when this computer does not let us set them. swaps: the list of active swap swapHeld reads. */
export function grouped(limits, cgroups = CGROUPS, { swaps } = {}) {
  const path = join(cgroups, `${GROUP}${process.pid}-${SPACE ? `${SPACE}-` : ""}${randomBytes(6).toString("hex")}`), set = (name, value) => writeFileSync(join(path, name), String(value));
  mkdirSync(path); OPEN.add(path);
  try {
    const swap = swapHeld({ offered: existsSync(join(path, "memory.swap.max")), swaps });
    if (swap.refused) throw new Error(swap.refused);
    set("memory.max", limits.memoryMb * 1024 * 1024); if (swap.set) set("memory.swap.max", 0); set("memory.oom.group", 1);
    set("pids.max", limits.processes); set("cpu.max", `${Math.round(limits.cpus * PERIOD)} ${PERIOD}`);
  } catch (error) { rmdirSync(path); OPEN.delete(path); throw error; }
  return {
    // the shell puts itself into the group and becomes the command, so nothing of the step ever runs outside it; it opens the
    // system call filter (calls.mjs) as descriptor 9, where the box reads it; the shell is the system's own
    argv: (argv, calls) => [program("sh") ?? "/bin/sh", "-c", 'echo $$ > "$0/cgroup.procs" && exec 9< "$1" && shift && exec "$@"', path, calls, ...argv],
    over: () => (/^oom_kill [1-9]/m.test(readFileSync(join(path, "memory.events"), "utf8")) ? `it went over its memory limit of ${limits.memoryMb} MB and was ended` : undefined),
    // what the whole group used so far: its processors' time, and the most memory it held at once where the kernel says it (memory.peak, Linux 5.19)
    used: () => ({ cpuMs: Math.round(Number(/^usage_usec (\d+)/m.exec(readFileSync(join(path, "cpu.stat"), "utf8"))[1]) / 1000), peakRssKb: existsSync(join(path, "memory.peak")) ? Math.round(Number(readFileSync(join(path, "memory.peak"), "utf8")) / 1024) : null }),
    end: () => writeFileSync(join(path, "cgroup.kill"), "1"),
    // the file that ends the step when "1" is written into it: its watcher writes it from a thread of its own (room.mjs)
    kills: join(path, "cgroup.kill"),
    close: async () => { await removed(path); OPEN.delete(path); },
  };
}

/** Ends and removes every group this process still has, now and without the loop: for a process that is about to end (scratch.mjs, atEnd),
 *  by Ctrl-C for example, where nothing is awaited any more. Every program of its steps is in such a group, so this ends its steps. A group
 *  the kernel does not let go of within two seconds stays, and is named. */
export function closedNow() {
  for (const path of OPEN) try { writeFileSync(join(path, "cgroup.kill"), "1"); } catch { /* gone already */ }
  const wait = new Int32Array(new SharedArrayBuffer(4));
  for (let tried = 0; OPEN.size; tried++) {
    for (const path of OPEN) try { rmdirSync(path); OPEN.delete(path); } catch (error) {
      if (error.code === "ENOENT") OPEN.delete(path);
      else if (error.code !== "EBUSY" || tried === 100) { OPEN.delete(path); console.error(`a step's control group ${path} stays: ${error.code ?? error.message}`); }
    }
    if (OPEN.size) Atomics.wait(wait, 0, 0, 20);
  }
}

/** Clears what a killed worker left: groups of our name whose worker no longer lives, with every process still in them. A group that
 *  names another PID namespace than this one is never touched: its worker's number says nothing here, and it may be a group that a
 *  worker in another container has just made and not filled yet. Such a group, once its container is gone, is removed by hand. kill
 *  false: only groups that name this namespace and hold no process are removed, and nothing is ended; so the box does it by itself, for
 *  every runner's tree. A group that names no namespace (a box before 2.2.3 made it, or /proc says none) is cleared only when asked
 *  (kill). Answers the names removed. */
export async function cleared(cgroups = CGROUPS, { kill = true } = {}) {
  const left = readdirSync(cgroups).filter((name) => {
    const pid = Number(new RegExp(`^${GROUP}(\\d+)-`).exec(name)?.[1]), space = new RegExp(`^${GROUP}\\d+-(\\d+)-[^-]*$`).exec(name)?.[1] ?? null;
    if (!pid || (space === null ? !kill : space !== SPACE)) return false;
    try { process.kill(pid, 0); return false; } catch (error) { return error.code === "ESRCH"; }
  });
  if (!kill) return left.filter((name) => { try { rmdirSync(join(cgroups, name)); return true; } catch { return false; } });
  await Promise.all(left.map((name) => removed(join(cgroups, name))));
  return left;
}
