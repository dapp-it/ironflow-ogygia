// node box/delegated.mjs COMMAND... - runs a command whose steps the box closes in the cgroup v2 group systemd delegated to this process,
// as an ordinary user and without root, for example on a Raspberry Pi:
//   systemd-run --user --scope -p Delegate=yes --quiet -- node box/delegated.mjs node box/doctor.mjs
// It moves itself into a leaf of its own group (runner), hands memory, pids and cpu to the group's children, sets OGYGIA_CGROUP to the
// group for the command (limits.mjs makes each step's group there) and ends with the command's exit code. A group it may not change is
// named, and nothing runs.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { constants } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const CONTROLLERS = ["memory", "pids", "cpu"], LEAF = "runner";
const HOW = "start it with: systemd-run --user --scope -p Delegate=yes --quiet -- node box/delegated.mjs ...";

/** The group a process is in (this one unless another), from the cgroup v2 line of /proc/<pid>/cgroup, as a folder of the cgroup tree. */
export function ownGroup({ proc = "/proc", tree = "/sys/fs/cgroup", pid = "self" } = {}) {
  const line = readFileSync(join(proc, String(pid), "cgroup"), "utf8").split("\n").find((one) => one.startsWith("0::"));
  if (line === undefined) throw new Error("this process is in no cgroup v2 group: /proc/self/cgroup has no 0:: line");
  const path = line.slice(3).trim();
  if (path === "/" || path === "") throw new Error(`this process is in the root group, which is nobody's to hand on; ${HOW}`);
  return join(tree, path);
}

/** Moves the process into a leaf of the group and hands the controllers to the group's children; answers the group. A group that
 *  does not offer one of them is named before anything is moved. */
export function delegate(group, pid = process.pid) {
  const write = (file, text) => {
    try { writeFileSync(join(group, file), text); } catch (error) { throw new Error(`${join(group, file)}: ${error.code ?? error.message}; this group is not delegated to this user, ${HOW}`); }
  };
  let offered = null; try { offered = readFileSync(join(group, "cgroup.controllers"), "utf8").trim(); } catch (error) { throw new Error(`${join(group, "cgroup.controllers")}: ${error.code ?? error.message}; ${HOW}`); }
  const lacking = CONTROLLERS.filter((one) => !offered.split(/\s+/).includes(one));
  if (lacking.length) throw new Error(`the group offers no ${lacking.join(", ")} (cgroup.controllers: ${offered}): systemd's user instance does not delegate it here (Delegate= of user@.service), and the box's limits need memory, pids and cpu`);
  try { mkdirSync(join(group, LEAF), { recursive: true }); } catch (error) { throw new Error(`${join(group, LEAF)}: ${error.code ?? error.message}; ${HOW}`); }
  write(join(LEAF, "cgroup.procs"), String(pid));
  write("cgroup.subtree_control", CONTROLLERS.map((one) => `+${one}`).join(" "));
  return group;
}

// started as a program, also where box/ is reached through a link
const started = () => { try { return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; } };
if (started()) {
  const command = process.argv.slice(2);
  if (!command.length) { console.error(`usage: node box/delegated.mjs COMMAND...; ${HOW}`); process.exit(2); }
  let group;
  try { group = delegate(ownGroup()); } catch (error) { console.error(`delegated.mjs: ${error.message}`); process.exit(1); }
  const ran = spawnSync(command[0], command.slice(1), { stdio: "inherit", env: { ...process.env, OGYGIA_CGROUP: group } });
  if (ran.error) { console.error(`delegated.mjs: ${command[0]}: ${ran.error.code ?? ran.error.message}`); process.exit(127); }
  process.exit(ran.status ?? 128 + (constants.signals[ran.signal] ?? 0));
}
