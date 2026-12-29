// node --test box/doctor.test.mjs - the doctor says what a computer offers the box and what it lacks, on a planted /proc and /sys
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { LEAF, delegate, ownGroup } from "./delegated.mjs";
import { BWRAP_LEAST, HERE as THIS, NODE_LEAST, boxMissing, doctor } from "./doctor.mjs";
import { CGROUPS, GROUP, grouped } from "./limits.mjs";
import { leaveFree } from "./room.mjs";
import { scratch } from "./scratch.mjs";
import { BOX } from "./tiers.mjs";
import { PROGRAMS, noting, withValues } from "./walls.fixture.mjs";

const GB = 1024 ** 3, HERE = dirname(fileURLToPath(import.meta.url));
// Program texts for a node of its own. Each is a constant: no value is ever put into it. Its values come as ONE JSON argument after it
// (withValues in walls.fixture.mjs) and are read with JSON.parse(process.argv[1]), the address of the file it imports among them.
const SAYS_ITS_TREE = "const { limits } = JSON.parse(process.argv[1]); const { CGROUPS } = await import(limits); console.log(CGROUPS)";
const SAYS_ITS_TIER = "const { tiers } = JSON.parse(process.argv[1]); const { BOX } = await import(tiers); console.log(JSON.stringify(BOX))";
// while its step sleeps, this one looks into the group delegated.mjs named: the step's own group is there, with its memory limit
const RUNS_UNDER_DELEGATED = `const { box } = JSON.parse(process.argv[1]); const { runEntry } = await import(box); const fs = await import("node:fs"), { join } = await import("node:path"), group = process.env.OGYGIA_CGROUP;
    const own = fs.readFileSync("/proc/self/cgroup", "utf8").trim(), seen = new Promise((done) => setTimeout(() => done(fs.readdirSync(group).filter((one) => one.startsWith("ogygia-step-")).map((one) => fs.readFileSync(join(group, one, "memory.max"), "utf8").trim())), 700));
    const result = await runEntry(null, ["PATH"], [], { runtime: ["/usr", "/bin", "/sbin", "/lib", "/lib32", "/lib64", "/etc"] })({ run: ["sleep", "1.5"], outputs: [], reads: [], limits: { memoryMb: 64, cpus: 0.5, processes: 16, diskMb: 1, printKb: 4 }, wall: { room: "closed", lighterBecause: "a test of delegated.mjs" } }, { timeoutMs: 15000 });
    console.log(JSON.stringify({ own, group, code: result.code, refused: result.refused ?? null, steps: await seen, after: fs.readdirSync(group).filter((one) => one.startsWith("ogygia-step-")).length }))`;
// /proc/swaps: its heading alone, and with one active swap
const SWAPS = { none: "Filename\t\t\t\tType\t\tSize\t\tUsed\t\tPriority\n", on: "Filename\t\t\t\tType\t\tSize\t\tUsed\t\tPriority\n/var/swap                               file\t\t102396\t\t0\t\t-2\n" };

/** A computer that has every part the box needs, planted in a folder: its /proc, /sys, /dev, the box's group and a PATH. */
function planted(change = {}) {
  const root = scratch("doctor-"), put = (path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };
  const files = {
    "proc/sys/user/max_user_namespaces": "15000\n", "proc/sys/kernel/unprivileged_userns_clone": "1\n", "proc/cmdline": "console=serial0,115200 root=PARTUUID=0 rootwait\n",
    "proc/self/status": "Name:\tnode\nSeccomp:\t0\nSeccomp_filters:\t0\n", "proc/sys/kernel/seccomp/actions_avail": "kill_process kill_thread trap errno user_notif trace log allow\n",
    "sys/fs/cgroup/cgroup.controllers": "cpuset cpu io memory pids\n", "sys/kernel/security/lsm": "lockdown,capability,landlock,yama,apparmor\n",
    "group/cgroup.subtree_control": "cpu memory pids\n", "group/cgroup.procs": "", "proc/swaps": SWAPS.on, "bin/bwrap": "", "bin/prlimit": "", "bin/flock": "", "bin/python3": "", "dev/kvm": "", ...change.files };
  for (const [path, text] of Object.entries(files)) if (text !== null) put(path, text);
  const asked = [], look = { proc: join(root, "proc"), sys: join(root, "sys"), dev: join(root, "dev"), path: `/no/such/folder:${join(root, "bin")}`, arch: "arm", machine: "armv7l", node: "20.19.2",
    group: join(root, "group"), tmp: root, memory: 1 * GB, free: () => 12 * GB, floor: leaveFree(undefined), swapOffered: (group) => { asked.push(["swapOffered", group.slice(root.length)]); return true; },
    run: (file, args) => { asked.push([file.slice(root.length), ...args]); return file.endsWith("bwrap") ? { code: 0, out: `bubblewrap ${change.bwrap ?? "0.11.0"}\n` } : { code: 0, out: "6\n" }; }, ...change.look };
  return { look, root, asked };
}
const tried = () => { const steps = []; return { steps, step: async () => { steps.push(1); return null; } }; };
const line = (lines, name) => lines.find((one) => one.slice(4).startsWith(`${name} `)) ?? "";

test("a computer with every part the box needs: each line is ok, one closed step is tried, and the verdict says the box can close a step", async () => {
  const { look, asked } = planted(), { steps, step } = tried(), { lines, good } = await doctor(look, step);
  assert.equal(good, true, lines.join("\n")); assert.equal(steps.length, 1);
  assert.equal(lines.at(-1), "the box can close a step here");
  for (const name of ["processor", "node", "bubblewrap", "prlimit", "flock", "python3", "user namespaces", "cgroup v2", "the box's group", "swap", "seccomp", "disk", "a closed step"]) assert.match(line(lines, name), /^ok {2}/, name);
  assert.match(line(lines, "bubblewrap"), /0\.11\.0 .*0\.8\.0 or newer/); assert.match(line(lines, "disk"), /12\.0 GB free/); assert.match(line(lines, "Landlock"), /^-- {2}Landlock +on, ABI 6/);
  assert.deepEqual(asked, [["/bin/bwrap", "--version"], ["swapOffered", "/group"], ["/bin/python3", "-I", "-c", asked[2][3]]], "it asks bwrap its version, the box's group whether it bounds swap, python3 the Landlock ABI, nothing else");
});

test("each part the box needs, missing, is named; no step is tried and the box cannot close one", async () => {
  const cases = {
    processor: { look: { arch: "riscv64", machine: "riscv64" } }, node: { look: { node: "18.14.2" } }, bubblewrap: { files: { "bin/bwrap": null } }, "bubblewrap ": { bwrap: "0.7.0" },
    prlimit: { files: { "bin/prlimit": null } }, flock: { files: { "bin/flock": null } }, python3: { files: { "bin/python3": null } }, "user namespaces": { files: { "proc/sys/kernel/unprivileged_userns_clone": "0\n" } },
    "user namespaces ": { files: { "proc/sys/user/max_user_namespaces": "0\n" } }, "cgroup v2": { files: { "sys/fs/cgroup/cgroup.controllers": "cpu io pids\n", "proc/cmdline": "cgroup_disable=memory rootwait\n" } },
    "the box's group": { files: { "group/cgroup.subtree_control": "memory pids\n" } }, "the box's group ": { look: { group: "/no/such/group" } },
    swap: { look: { swapOffered: () => false } }, seccomp: { files: { "proc/self/status": "Name:\tnode\n" } }, "seccomp ": { files: { "proc/sys/kernel/seccomp/actions_avail": "kill_thread errno allow\n" } }, disk: { look: { free: () => 4 * GB } },
  };
  const said = {};
  for (const [name, change] of Object.entries(cases)) {
    const { look } = planted(change), { steps, step } = tried(), { lines, good } = await doctor(look, step);
    assert.equal(good, false, name); assert.equal(steps.length, 0, `${name}: no step is tried`);
    assert.match(line(lines, name.trim()), /^NO {2}/, name); assert.match(line(lines, "a closed step"), new RegExp(`^NO  a closed step +not tried: ${name.trim()} is missing`), name);
    assert.match(lines.at(-1), new RegExp(`^the box cannot close a step here: ${name.trim()}, a closed step$`), name);
    said[name] = line(lines, name.trim()).slice(21);
  }
  assert.match(said.node, new RegExp(`18\\.14\\.2; the box needs ${NODE_LEAST.replaceAll(".", "\\.")} or newer`)); assert.match(said["bubblewrap "], new RegExp(`0\\.7\\.0 .*${BWRAP_LEAST.replaceAll(".", "\\.")} or newer`));
  assert.match(said["cgroup v2"], /offers no memory; the kernel's command line turns memory off \(cgroup_disable=memory\): a Raspberry Pi kernel needs cgroup_enable=memory in cmdline\.txt/);
  assert.match(said["the box's group"], /hands its children no cpu/); assert.match(said.disk, /^4\.0 GB free in .+, against a floor of 5368709120 bytes \(5\.0 GB, the default\): below it the box ends every step \(room\.mjs\): TMPDIR can name a folder on a larger disk, or OGYGIA_LEAVE_FREE a lower floor in bytes, at least 1073741824$/);
  assert.match(said.processor, /riscv64 \(riscv64\): no list of system calls/);
  assert.match(said.swap, /^swap is active \(.+\/proc\/swaps: 1 of them\) and the kernel offers no memory\.swap\.max, .*: turn swap off, or boot a kernel with swap accounting \(INSTALL\.md\)$/);
});

test("a group this user may not write is named with the way to one that is delegated", { skip: process.getuid?.() === 0 ? "root may write any folder" : false }, async () => {
  for (const shut of ["group", "group/cgroup.procs"]) {
    const { look, root } = planted(); chmodSync(join(root, shut), 0o555);
    try {
      const { lines, good } = await doctor(look, tried().step);
      assert.equal(good, false, shut); assert.match(line(lines, "the box's group"), /is not this user's to write: run through box\/delegated\.mjs under systemd-run --user --scope -p Delegate=yes/, shut);
    } finally { chmodSync(join(root, shut), 0o755); }
  }
});

test("a closed step that does not run says why, and the box cannot close a step", async () => {
  const { look } = planted(), { lines, good } = await doctor(look, async () => "it ended with code 1, signal null");
  assert.equal(good, false); assert.match(line(lines, "a closed step"), /^NO {2}a closed step +it ended with code 1/);
});

test("what is said only does not decide: no KVM, no Landlock, AppArmor restricting, little memory, 32-bit programs on a 64-bit kernel", async () => {
  const { look } = planted({ files: { "dev/kvm": null, "sys/kernel/security/lsm": "capability,apparmor\n", "proc/sys/kernel/apparmor_restrict_unprivileged_userns": "1\n" }, look: { memory: 0.9 * GB, machine: "aarch64" } });
  const { lines, good } = await doctor(look, tried().step);
  assert.equal(good, true, lines.join("\n"));
  assert.match(line(lines, "/dev/kvm"), /^-- {2}\/dev\/kvm +not here; the tiny VM needs it and a 64-bit host/); assert.match(line(lines, "Landlock"), /not among the kernel's security modules/);
  assert.match(line(lines, "AppArmor"), /restricts user namespaces/); assert.match(line(lines, "memory"), /0\.9 GB; a step gets at most the memory it declares/);
  assert.match(line(lines, "processor"), /arm \(aarch64\): .*32-bit programs on a 64-bit kernel, so arm's list \(AArch32\)/);
  assert.match((await doctor(planted({ look: { machine: "armv7l" } }).look, tried().step)).lines.join("\n"), /firecracker_spec-v1\.19\.0\.yaml\), and this host is armv7l/);
});

test("the swap line says which case holds: the kernel bounds swap, or no memory.swap.max and no swap active, or not probed here; only active swap without the file decides", async () => {
  const at = (change) => doctor(planted(change).look, tried().step), swap = async (change) => { const { lines, good } = await at(change); return [line(lines, "swap"), good]; };
  assert.deepEqual(await swap({}), ["ok  swap             the kernel bounds a step's swap (memory.swap.max): a step gets none", true]);
  const [none, good] = await swap({ look: { swapOffered: () => false }, files: { "proc/swaps": SWAPS.none } });
  assert.match(none, /^ok {2}swap +the kernel offers no memory\.swap\.max and no swap is active \(.+\/proc\/swaps\): memory\.max alone holds a step$/); assert.equal(good, true);
  const [unknown, still] = await swap({ look: { swapOffered: () => "/g/ogygia-step-1-doctor cannot be made: EACCES" } });
  assert.equal(unknown, "--  swap             not probed (/g/ogygia-step-1-doctor cannot be made: EACCES); the box's group line says why"); assert.equal(still, true, "said only: the box's group decides");
  const plain = scratch("probe-"); assert.equal(THIS.swapOffered(plain), `${plain} hands its children no memory`); assert.deepEqual(readdirSync(plain), [], "the probe is removed again");
  writeFileSync(join(plain, "memory.max"), "max\n"); assert.equal(THIS.swapOffered(plain), false); writeFileSync(join(plain, "memory.swap.max"), "max\n"); assert.equal(THIS.swapOffered(plain), true);
  assert.equal(THIS.swapOffered(join(plain, "none")), `${join(plain, "none", `${GROUP}${process.pid}-doctor`)} cannot be made: ENOENT`);
  const [lost] = await swap({ look: { swapOffered: () => false }, files: { "proc/swaps": null } });
  assert.match(lost, /^NO {2}swap +.+\/proc\/swaps cannot be read \(ENOENT\), so nobody can say that no swap is active/);
});

test("on this computer the doctor's probe and a step's own group agree whether the kernel bounds swap, and where it does a step gets none", { skip: BOX }, async () => {
  const offered = THIS.swapOffered(CGROUPS), group = grouped({ memoryMb: 64, cpus: 0.5, processes: 16, diskMb: 1, printKb: 1 });
  try {
    const own = readdirSync(CGROUPS).filter((name) => name.startsWith(`${GROUP}${process.pid}-`));
    assert.equal(own.length, 1); assert.equal(existsSync(join(CGROUPS, own[0], "memory.swap.max")), offered);
    if (offered) assert.equal(readFileSync(join(CGROUPS, own[0], "memory.swap.max"), "utf8").trim(), "0");
    assert.equal(readdirSync(CGROUPS).filter((name) => name.endsWith("-doctor")).length, 0, "the doctor's probe is removed again");
  } finally { await group.close(); }
});

test("the disk line prints the free disk against the floor and names OGYGIA_LEAVE_FREE; a floor at fault is named and no step is tried", async () => {
  const small = await doctor(planted({ look: { free: () => 4 * GB, floor: leaveFree(String(GB)) } }).look, tried().step);
  assert.equal(small.good, true, small.lines.join("\n"));
  assert.match(line(small.lines, "disk"), /^ok {2}disk +4\.0 GB free in .+, against a floor of 1073741824 bytes \(1\.0 GB, OGYGIA_LEAVE_FREE\): below it the box ends every step \(room\.mjs\)$/);
  const { steps, step } = tried(), wrong = await doctor(planted({ look: { floor: leaveFree("1G") } }).look, step);
  assert.equal(wrong.good, false); assert.equal(steps.length, 0);
  assert.equal(line(wrong.lines, "disk"), `NO  disk             OGYGIA_LEAVE_FREE is "1G": a whole number of bytes, at least ${GB}, or unset for 5 GB`);
});

test("the gVisor line: no runtime declared is said only, a declared one that cannot be started says NO, one that can is tried; none of them decides", async () => {
  const at = async (gvisor, step = async () => null) => { const walls = [], { lines, good } = await doctor(planted({ look: { gvisor } }).look, async (wall) => { walls.push(wall?.room ?? "closed"); return step(wall); }); return [line(lines, "gVisor").replace(/ +/g, " "), good, walls]; };
  assert.deepEqual(await at(null), ["-- gVisor no runtime is declared (OGYGIA_GVISOR, INSTALL.md): a step that asks for the room gvisor does not run", true, ["closed"]]);
  assert.deepEqual(await at({ runsc: "/no/runsc", files: { "/no/runsc": "0" } }), ["NO gVisor a step that asks for the room gvisor does not run: /no/runsc is missing", true, ["closed"]]);
  const folder = scratch("runtime-"), runsc = join(folder, "runsc"); writeFileSync(runsc, "x"); chmodSync(runsc, 0o755); const runtime = { runsc, files: { [runsc]: createHash("sha256").update("x").digest("hex") } };
  assert.deepEqual(await at(runtime), [`ok gVisor one step ran behind it (${runsc})`, true, ["closed", "gvisor"]]);
  assert.deepEqual(await at(runtime, async (wall) => wall ? "it ended with code 128, signal null" : null), ["NO gVisor a step that asks for the room gvisor does not run: it ended with code 128, signal null", true, ["closed", "gvisor"]]);
  assert.deepEqual(await at(runtime, async (wall) => wall ? null : "no"), ["NO gVisor a step that asks for the room gvisor does not run: not tried: it stands inside the closed box", false, ["closed"]]);
});

test("boxMissing names the first missing part the box needs, and null when every part is here", () => {
  assert.equal(boxMissing(planted().look), null);
  assert.match(boxMissing(planted({ files: { "bin/bwrap": null } }).look), /^bubblewrap: bwrap is not in the folders the box starts its programs from/);
});

test("the group of this process is read from /proc/self/cgroup's cgroup v2 line, and the root group or none is refused", () => {
  const proc = scratch("proc-"), put = (text) => { mkdirSync(join(proc, "self"), { recursive: true }); writeFileSync(join(proc, "self/cgroup"), text); };
  put("0::/user.slice/user-1000.slice/user@1000.service/app.slice/run-u7.scope\n");
  assert.equal(ownGroup({ proc, tree: "/t" }), "/t/user.slice/user-1000.slice/user@1000.service/app.slice/run-u7.scope");
  put("0::/\n"); assert.throws(() => ownGroup({ proc }), /in the root group, which is nobody's to hand on; start it with: systemd-run --user --scope -p Delegate=yes/);
  put("12:memory:/x\n"); assert.throws(() => ownGroup({ proc }), /no cgroup v2 group/);
});

test("delegate moves the process into the group's leaf and hands memory, pids and cpu to the group's children; a group that lacks one, or that it may not write, is named", { skip: process.getuid?.() === 0 ? "root may write any folder" : false }, () => {
  const group = scratch("group-"); writeFileSync(join(group, "cgroup.controllers"), "cpuset cpu io memory pids\n");
  assert.equal(delegate(group, 4242), group);
  assert.equal(readFileSync(join(group, LEAF, "cgroup.procs"), "utf8"), "4242"); assert.equal(readFileSync(join(group, "cgroup.subtree_control"), "utf8"), "+memory +pids +cpu");
  const poor = scratch("poor-"); writeFileSync(join(poor, "cgroup.controllers"), "memory pids\n");
  assert.throws(() => delegate(poor, 1), /the group offers no cpu \(cgroup\.controllers: memory pids\): systemd's user instance does not delegate it here/);
  assert.equal(existsSync(join(poor, LEAF)), false, "and nothing is moved or made");
  const shut = scratch("shut-"); writeFileSync(join(shut, "cgroup.controllers"), "cpu memory pids\n"); chmodSync(shut, 0o555);
  try { assert.throws(() => delegate(shut, 1), /runner: EACCES; start it with: systemd-run --user --scope -p Delegate=yes/); } finally { chmodSync(shut, 0o755); }
});

test("OGYGIA_CGROUP names the group the box makes its steps' groups in, and without it the whole tree", () => {
  const ask = (env) => spawnSync(process.execPath, withValues(SAYS_ITS_TREE, { limits: new URL("./limits.mjs", import.meta.url).href }), { encoding: "utf8", env }).stdout.trim();
  assert.equal(ask({ PATH: process.env.PATH, OGYGIA_CGROUP: "/sys/fs/cgroup/user.slice/x.scope" }), "/sys/fs/cgroup/user.slice/x.scope");
  assert.equal(ask({ PATH: process.env.PATH }), "/sys/fs/cgroup");
});

test("started through a link to box/, the doctor still looks and delegated.mjs still answers: neither ends at once with nothing said", () => {
  const dir = scratch("linked-"); symlinkSync(HERE, join(dir, "box"));
  const typed = (...argv) => spawnSync(process.execPath, argv, { cwd: dir, encoding: "utf8" });
  const doctor = typed("box/doctor.mjs"), delegated = typed("box/delegated.mjs");
  assert.match(doctor.stdout, /^the box (can|cannot) close a step here/m, doctor.stderr); assert.equal(doctor.status, doctor.stdout.includes("the box can close a step here") ? 0 : 1);
  assert.match(delegated.stderr, /^usage: node box\/delegated\.mjs COMMAND\.\.\./); assert.equal(delegated.status, 2);
});

test("OGYGIA_TIER chooses the tests of tier 2: 2 runs them wherever, 1 leaves them out, unset asks the doctor; another value is refused", () => {
  const ask = (tier) => spawnSync(process.execPath, withValues(SAYS_ITS_TIER, { tiers: new URL("./tiers.mjs", import.meta.url).href }),
    { encoding: "utf8", env: { PATH: process.env.PATH, ...PROGRAMS, OGYGIA_CGROUP: "/no/such/group", ...(tier === undefined ? {} : { OGYGIA_TIER: tier }) } });
  assert.equal(ask("2").stdout.trim(), "false", "with 2 a missing part is red in the test, never a skip");
  assert.equal(JSON.parse(ask("1").stdout), "tier 2: left out by OGYGIA_TIER=1, the doctor's lines say why");
  assert.match(JSON.parse(ask(undefined).stdout), /^tier 2: [a-z/' 0-9]+: /, "unset: the first part the doctor finds missing");
  const other = ask("3"); assert.notEqual(other.status, 0); assert.match(other.stderr, /OGYGIA_TIER is "3": it is 1, 2 or unset/);
});

test("under delegated.mjs, in a group of its own, the box closes a step with its limits in that group, on this kernel", { skip: BOX }, () => {
  const group = join(CGROUPS, `ogygia-delegated-${process.pid}`), box = new URL("./box.mjs", import.meta.url).href;
  mkdirSync(group);
  try {
    const made = spawnSync("sh", ["-c", 'echo $$ > "$1/cgroup.procs" && shift && exec "$@"', "sh", group, process.execPath, join(HERE, "delegated.mjs"), process.execPath, ...withValues(RUNS_UNDER_DELEGATED, { box })], { encoding: "utf8", env: { PATH: process.env.PATH, ...PROGRAMS } });
    assert.equal(made.status, 0, made.stderr);
    const said = JSON.parse(made.stdout.split("\n").find((one) => one.startsWith("{")));
    assert.deepEqual({ ...said, own: said.own.endsWith(`/ogygia-delegated-${process.pid}/${LEAF}`) }, { own: true, group, code: 0, refused: null, steps: [String(64 * 1024 * 1024)], after: 0 });
    assert.deepEqual(readFileSync(join(group, "cgroup.subtree_control"), "utf8").trim().split(" ").sort(), ["cpu", "memory", "pids"]);
  } finally { if (existsSync(join(group, LEAF))) rmdirSync(join(group, LEAF)); rmdirSync(group); }
});

test("the box that test starts under delegated.mjs takes its programs from the folders this run names: with OGYGIA_PROGRAMS naming a folder that holds another bwrap, its step starts in that one", { skip: BOX }, () => {
  const seen = noting(fileURLToPath(import.meta.url), "under delegated.mjs, in a group of its own", scratch);
  assert.equal(seen.status, 0, seen.said); assert.match(seen.said, /^# pass 1$/m, "the one test ran there");
  const steps = seen.words.filter((words) => words.endsWith(" sleep 1.5"));
  assert.equal(steps.length, 1, `its step, sleep 1.5, started once in the bwrap that OGYGIA_PROGRAMS names; that one noted ${steps.length} such starts among ${seen.words.length}`);
});
