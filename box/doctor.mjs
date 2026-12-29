// node box/doctor.mjs - what this computer offers the box and what it lacks, one line per check, without root. Exit 0 when
// the box can close a step here: every part it needs is here and one step closed by the box ran; 1 when it cannot. Lines marked "--"
// are said only (the tiny VM, Landlock, the computer's memory) and do not decide; nor does the line of the room gvisor, which says ok, NO or that
// no runtime is declared, and tries one step there where one is. It writes nothing but these steps' own
// folders, which the box removes again, and their claims of disk in this user's state folder, given back again (room.mjs).
import { spawnSync } from "node:child_process";
import { accessSync, constants as fs, existsSync, mkdirSync, readFileSync, realpathSync, rmdirSync, statSync, statfsSync } from "node:fs";
import { machine, tmpdir, totalmem } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runEntry } from "./box.mjs";
import { ARCHES } from "./calls.mjs";
import { RUNTIME as DECLARED, runtimeFault } from "./gvisor.mjs";
import { CGROUPS, GROUP, swapHeld } from "./limits.mjs";
import { FLOOR, LEAVE_FREE_LEAST } from "./room.mjs";
import { scratch } from "./scratch.mjs";
import { FOLDERS, OURS } from "./walls.mjs";

/** The oldest node the box's code can run on: fs.statfsSync (room.mjs) came with 18.15.0, the newest of node's own functions it calls.
 *  GitHub runs the tests on node 24 and on exactly this one (ci.yml), and a user ran them on 26. Node.js 18 gets no more fixes from
 *  its makers (since 2025-04-30): INSTALL.md recommends 24. */
export const NODE_LEAST = "18.15.0";
/** bwrap --disable-userns (box.mjs) came with bubblewrap 0.8.0 (Debian's changelog of bubblewrap, 0.8.0-2: "the new --disable-userns"). */
export const BWRAP_LEAST = "0.8.0";
export const CONTROLLERS = ["memory", "pids", "cpu"], SECCOMP = ["kill_process", "errno", "allow"];
const GB = 1024 ** 3, LANDLOCK_ABI = "import ctypes; print(ctypes.CDLL(None, use_errno=True).syscall(444, None, 0, 1))";   // landlock_create_ruleset: 444 everywhere
const RUNTIME = ["/usr", "/bin", "/sbin", "/lib", "/lib32", "/lib64", "/etc"], LIMITS = { memoryMb: 64, cpus: 0.5, processes: 16, diskMb: 1, printKb: 1 };

const newer = (version, least) => { const [a, b] = [version, least].map((one) => one.split(".").map(Number)); for (let at = 0; at < 3; at++) if ((a[at] ?? 0) !== (b[at] ?? 0)) return (a[at] ?? 0) > (b[at] ?? 0); return true; };
const text = (path) => { try { return readFileSync(path, "utf8"); } catch { return null; } };
const writable = (path) => { try { accessSync(path, fs.W_OK); return true; } catch { return false; } };
const usable = (path) => { try { accessSync(path, fs.R_OK | fs.W_OK); return true; } catch { return false; } };
export const found = (name, path) => path.split(delimiter).filter(Boolean).map((folder) => join(folder, name)).find((file) => { try { return statSync(file).isFile(); } catch { return false; } }) ?? null;
/** Whether the kernel shows memory.swap.max in a step's group: the group's own file where memory reaches it, else in a child the doctor
 *  makes and removes again; why not, as text, when no group with memory can be made there. */
const swapOffered = (group) => {
  if (existsSync(join(group, "memory.max"))) return existsSync(join(group, "memory.swap.max"));
  const probe = join(group, `${GROUP}${process.pid}-doctor`);
  try { mkdirSync(probe); } catch (error) { return `${probe} cannot be made: ${error.code ?? error.message}`; }
  try { return existsSync(join(probe, "memory.max")) ? existsSync(join(probe, "memory.swap.max")) : `${group} hands its children no memory`; } finally { rmdirSync(probe); }
};
const ran = (file, args) => { const one = spawnSync(file, args, { env: OURS, encoding: "utf8", timeout: 10000 }); return { code: one.status, out: `${one.stdout ?? ""}${one.stderr ?? ""}` }; };

/** What this computer is, by default this one; a test hands in a planted /proc and /sys and the answers of the programs. */
export const HERE = { proc: "/proc", sys: "/sys", dev: "/dev", path: OURS.PATH, arch: process.arch, machine: machine(), node: process.versions.node,
  group: CGROUPS, tmp: tmpdir(), memory: totalmem(), free: (path) => { const { bavail, bsize } = statfsSync(path); return bavail * bsize; }, run: ran, swapOffered, floor: FLOOR, gvisor: DECLARED };

/** Each check: name, need (the box needs it; otherwise it is said only), ok (true, false, or null for said only) and what it says. */
export function checks(look = HERE) {
  const at = (...parts) => join(...parts), out = [], say = (name, need, ok, says) => out.push({ name, need, ok, says });
  const { proc, sys, dev, path, arch, node, group } = look;
  const where = FOLDERS.fault ?? `the folders the box starts its programs from (${path}; OGYGIA_PROGRAMS names others)`;
  const listed = Object.hasOwn(ARCHES, arch), compat = arch === "arm" && look.machine === "aarch64";
  say("processor", true, listed, listed ? `${arch} (${look.machine}): the box has a list of system calls for it${compat ? "; 32-bit programs on a 64-bit kernel, so arm's list (AArch32)" : ""}` : `${arch} (${look.machine}): no list of system calls, so the box refuses every closed step`);
  say("node", true, newer(node, NODE_LEAST), `${node}; the box needs ${NODE_LEAST} or newer, its tests ran on 18.15.0, 24 and 26`);
  const bwrap = found("bwrap", path), version = bwrap ? /bubblewrap (\d+\.\d+\.\d+)/.exec(look.run(bwrap, ["--version"]).out)?.[1] ?? null : null;
  say("bubblewrap", true, Boolean(version && newer(version, BWRAP_LEAST)), !bwrap ? `bwrap is not in ${where} (the package bubblewrap)` : !version ? `${bwrap} does not say its version` : `${version} at ${bwrap}; the box needs ${BWRAP_LEAST} or newer (--disable-userns)`);
  for (const [name, what] of [["prlimit", "the kernel's limit on a file's size (util-linux)"], ["flock", "the lock on the claims of disk of this user's boxes on this computer (util-linux, room.mjs)"], ["python3", "the measuring parent of a step"]]) {
    const file = found(name, path); say(name, true, Boolean(file), file ? `${file}: ${what}` : `not in ${where}: ${what}`);
  }
  const most = Number(text(at(proc, "sys/user/max_user_namespaces"))), clone = text(at(proc, "sys/kernel/unprivileged_userns_clone"));
  const userns = most > 0 && (clone === null || clone.trim() === "1");
  say("user namespaces", true, userns, userns ? `an ordinary user may make them (max_user_namespaces ${most}${clone === null ? "" : ", unprivileged_userns_clone 1"})` : clone !== null && clone.trim() !== "1" ? "kernel.unprivileged_userns_clone is 0: ordinary users may not make them" : `max_user_namespaces is ${Number.isNaN(most) ? "not there" : most}`);
  const armor = text(at(proc, "sys/kernel/apparmor_restrict_unprivileged_userns"));
  if (armor !== null) say("AppArmor", false, null, armor.trim() === "1" ? "restricts user namespaces (Ubuntu): bwrap needs a profile that lets it; the closed step below says whether it does" : "does not restrict user namespaces");
  const offered = text(at(sys, "fs/cgroup/cgroup.controllers")), cmdline = text(at(proc, "cmdline")) ?? "";
  const memoryOff = /\bcgroup_disable=memory\b/.test(cmdline) && !/\bcgroup_enable=memory\b/.test(cmdline);
  const lacking = offered === null ? CONTROLLERS : CONTROLLERS.filter((one) => !offered.split(/\s+/).includes(one));
  say("cgroup v2", true, offered !== null && !lacking.length, offered === null ? "no cgroup v2 tree at /sys/fs/cgroup" : lacking.length ? `the tree offers no ${lacking.join(", ")}${lacking.includes("memory") ? memoryOff ? "; the kernel's command line turns memory off (cgroup_disable=memory): a Raspberry Pi kernel needs cgroup_enable=memory in cmdline.txt" : "; on a Raspberry Pi, cgroup_enable=memory in cmdline.txt may be needed (not verified)" : ""}` : `memory, pids and cpu (${offered.trim()})`);
  const handed = text(at(group, "cgroup.subtree_control")), unhanded = handed === null ? CONTROLLERS : CONTROLLERS.filter((one) => !handed.split(/\s+/).includes(one));
  const mine = existsSync(group) && writable(group) && writable(at(group, "cgroup.procs"));
  say("the box's group", true, mine && !unhanded.length, !existsSync(group) ? `${group} does not exist` : !mine ? `${group} is not this user's to write: run through box/delegated.mjs under systemd-run --user --scope -p Delegate=yes` : unhanded.length ? `${group} hands its children no ${unhanded.join(", ")} (cgroup.subtree_control)` : `${group}: this user makes a step's group there, with memory, pids and cpu`);
  const offersSwap = look.swapOffered(group), swap = typeof offersSwap === "string" ? null : swapHeld({ offered: offersSwap, swaps: at(proc, "swaps") });
  say("swap", swap !== null, swap === null ? null : !swap.refused, swap === null ? `not probed (${offersSwap}); the box's group line says why` : swap.refused ?? swap.says);
  const status = text(at(proc, "self/status")) ?? "", actions = text(at(proc, "sys/kernel/seccomp/actions_avail"));
  const missing = actions === null ? SECCOMP : SECCOMP.filter((one) => !actions.split(/\s+/).includes(one));
  say("seccomp", true, /^Seccomp:/m.test(status) && !missing.length, !/^Seccomp:/m.test(status) ? "the kernel has no seccomp (no Seccomp: line in /proc/self/status)" : actions === null ? "no seccomp filters (no /proc/sys/kernel/seccomp/actions_avail)" : missing.length ? `the kernel's filters lack ${missing.join(", ")}` : `filters, with ${SECCOMP.join(", ")}`);
  let free = null, unmeasured = null; try { free = look.free(look.tmp); } catch (error) { unmeasured = error.code ?? error.message; }
  const { floor } = look, enough = free !== null && !floor.fault && free >= floor.bytes;
  say("disk", true, enough, floor.fault ?? (free === null ? `${look.tmp} cannot be measured (${unmeasured})` : `${(free / GB).toFixed(1)} GB free in ${look.tmp}, against a floor of ${floor.bytes} bytes (${(floor.bytes / GB).toFixed(1)} GB, ${floor.from}): below it the box ends every step (room.mjs)${enough ? "" : `: TMPDIR can name a folder on a larger disk, or OGYGIA_LEAVE_FREE a lower floor in bytes, at least ${LEAVE_FREE_LEAST}`}`));
  const lsm = text(at(sys, "kernel/security/lsm")), abi = lsm?.split(",").includes("landlock") && found("python3", path) ? Number(look.run(found("python3", path), ["-I", "-c", LANDLOCK_ABI]).out.trim()) : null;
  say("Landlock", false, null, lsm === null ? "not readable here (/sys/kernel/security/lsm): the box does not use it; the tiny VM will" : !lsm.split(",").includes("landlock") ? `not among the kernel's security modules (${lsm.trim()}); the box does not use it` : `on, ABI ${abi > 0 ? abi : "not readable"}; the box does not use it; the tiny VM will`);
  const kvm = at(dev, "kvm"), vm = ["x86_64", "aarch64"].includes(look.machine);
  say("/dev/kvm", false, null, `${!existsSync(kvm) ? "not here" : usable(kvm) ? "this user may read and write it" : "here, not this user's"}; the tiny VM needs it and a 64-bit host: Firecracker's v1.19.0 release names x86_64 and aarch64 only (its API description, firecracker_spec-v1.19.0.yaml)${vm ? "" : `, and this host is ${look.machine}`}`);
  say("memory", false, null, `${(look.memory / GB).toFixed(1)} GB; a step gets at most the memory it declares, and the program that runs it takes its own beside that`);
  return out;
}

/** Why the box cannot close a step here, by the first part it needs that is missing, or null. The tests of tier 2 ask it (tiers.mjs). */
export function boxMissing(look = HERE) {
  const one = checks(look).find((check) => check.need && !check.ok);
  return one ? `${one.name}: ${one.says}` : null;
}

/** One step closed by the box, or one behind another wall: null when it ran, else why not. */
export async function closedStep(wall = { room: "closed", lighterBecause: "the doctor tries the closed wall" }) {
  const result = await runEntry(scratch("doctor-"), ["PATH"], [], { runtime: RUNTIME, say: () => {} })({ run: ["true"], outputs: [], reads: [], limits: LIMITS, wall }, { timeoutMs: 15000 });
  return result.code === 0 && !result.over ? null : result.refused ?? `it ended with code ${result.code}, signal ${result.signal}${result.over ? `: ${result.over}` : ""}`;
}

/** The lines and the verdict. step: how a closed step is tried, once every part it needs is here, and one behind gVisor, once its runtime is. */
export async function doctor(look = HERE, step = closedStep) {
  const all = checks(look), missing = all.filter((check) => check.need && !check.ok);
  const why = missing.length ? `not tried: ${missing.map((check) => check.name).join(", ")} ${missing.length === 1 ? "is" : "are"} missing` : await step();
  all.push({ name: "a closed step", need: true, ok: why === null, says: why ?? "the box closed one step here and removed what it made" });
  const { gvisor } = look, fault = gvisor && (why === null ? runtimeFault(gvisor) ?? await step({ room: "gvisor" }) : "not tried: it stands inside the closed box");
  all.push({ name: "gVisor", need: false, ok: gvisor ? fault === null : null, says: !gvisor ? "no runtime is declared (OGYGIA_GVISOR, INSTALL.md): a step that asks for the room gvisor does not run" : fault === null ? `one step ran behind it (${gvisor.runsc})` : `a step that asks for the room gvisor does not run: ${fault}` });
  const good = all.every((check) => !check.need || check.ok);
  const lines = all.map((check) => `${check.ok === null ? "--" : check.ok ? "ok" : "NO"}  ${check.name.padEnd(16)} ${check.says}`);
  lines.push(good ? "the box can close a step here" : `the box cannot close a step here: ${all.filter((check) => check.need && !check.ok).map((check) => check.name).join(", ")}`);
  return { lines, good };
}

// started as a program, also where box/ is reached through a link
const started = () => { try { return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; } };
if (started()) {
  const { lines, good } = await doctor();
  console.log(lines.join("\n")); process.exitCode = good ? 0 : 1;
}
