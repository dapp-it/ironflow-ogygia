// The confinement of Firecracker (confine.py): which files it lets through, and that a file of the computer, readable before, is refused after.
// A test that needs Landlock in this kernel says so and is skipped elsewhere; one that needs Firecracker itself runs where OGYGIA_FIRECRACKER
// names it (an absolute path). No test here starts a VM: none needs /dev/kvm for this user. The last ones hold the guide and GitHub's
// workflow to this folder, and say so where the folder lies without its repository.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, linkSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scratch } from "../box/scratch.mjs";
import { VM } from "../box/tiers.mjs";

const CONFINE = fileURLToPath(new URL("./confine.py", import.meta.url)), FIRECRACKER = process.env.OGYGIA_FIRECRACKER;
const python = (args, options = {}) => spawnSync("python3", ["-I", "-B", ...args], { encoding: "utf8", timeout: 60_000, ...options });
const confine = (...args) => python([CONFINE, ...args]);
/** Runs Python lines with confine.py loaded as c and the arguments in args; what it prints last is JSON. */
const inside = (lines, ...args) => {
  const done = python(["-c", "import json, os, sys\nsys.path.insert(0, sys.argv[1])\nimport confine as c\nargs = sys.argv[2:]\n" + lines, dirname(CONFINE), ...args]);
  assert.equal(done.status, 0, done.stderr);
  return JSON.parse(done.stdout.trim().split("\n").at(-1));
};
const abi = () => { const said = confine("abi"); return said.status === 0 ? Number(said.stdout) : 0; };
const LANDLOCK = VM || (abi() >= 3 ? false : "Landlock: this kernel has none, or one below version 3");
const MONITOR = LANDLOCK || (FIRECRACKER ? false : "Firecracker: none is declared here (OGYGIA_FIRECRACKER)");

/** The files of a VM that never boots, in a folder of its own, and one of the computer's beside it. */
function planted(change = (config) => config) {
  const dir = scratch("confine-"), at = (name) => join(dir, name);
  for (const name of ["kernel", "disk", "data", "monitor"]) writeFileSync(at(name), name.padEnd(512, "."), { mode: 0o755 });
  writeFileSync(at("host-file"), "a file of the computer".padEnd(512, "."));
  const config = change({ "boot-source": { kernel_image_path: at("kernel"), boot_args: "console=ttyS0" },
    drives: [{ drive_id: "rootfs", path_on_host: at("disk"), is_root_device: true, is_read_only: true }, { drive_id: "data", path_on_host: at("data"), is_root_device: false, is_read_only: false }],
    "machine-config": { vcpu_count: 1, mem_size_mib: 128 } }, at);
  writeFileSync(at("vm.json"), JSON.stringify(config));
  return { dir, at, vm: at("vm.json"), monitor: at("monitor") };
}

test("what is refused follows the kernel's version of Landlock, and one below 3 starts nothing", () => {
  const said = inside(`
import struct
def asked(abi):
    try:
        return [hex(one) for one in struct.unpack('=%dQ' % (len(c.handled(abi)) // 8), c.handled(abi))]
    except c.Refused as error:
        return str(error)
print(json.dumps({abi: asked(abi) for abi in (1, 2, 3, 4, 5, 6, 9)}))`);
  assert.deepEqual([said[3], said[4], said[5], said[6], said[9]], [["0x7fff"], ["0x7fff", "0x3"], ["0xffff", "0x3"], ["0xffff", "0x3", "0x3"], ["0xffff", "0x3", "0x3"]]);
  for (const old of [1, 2]) assert.match(said[old], new RegExp(`Landlock is version ${old}, and 3 is needed`));
});

test("a kernel without Landlock, with it switched off or with one too old starts no VM and says why", () => {
  const { vm, monitor } = planted();
  const said = inside(`
import contextlib, errno, io
os.execve = lambda *ignored: print('STARTED')
os.setsid = lambda: None
def start(answer):
    def call(number, *rest):
        if number == c.CREATE_RULESET and isinstance(answer, int) and answer > 0: return answer
        raise OSError(-answer, 'planted')
    c.call = call
    out = io.StringIO()
    with contextlib.redirect_stderr(out), contextlib.redirect_stdout(out): code = c.main(['start', *args])
    return [code, out.getvalue()]
print(json.dumps([start(-errno.ENOSYS), start(-errno.EOPNOTSUPP), start(2)]))`, monitor, vm);
  for (const [code, words] of said) { assert.equal(code, 2); assert.match(words, /^the tiny VM does not start: /); assert.doesNotMatch(words, /STARTED/); }
  assert.match(said[0][1], /built without it/); assert.match(said[1][1], /switched off/); assert.match(said[2][1], /version 2, and 3 is needed/);
});

test("the files let through are the ones the configuration names, each with the rights it needs", () => {
  const { at, vm, monitor } = planted((config, at) => ({ ...config, logger: { log_path: at("log") }, metrics: { metrics_path: at("metrics") }, vsock: { guest_cid: 3, uds_path: at("door/v.sock") } }));
  const [rights, logs] = inside("print(json.dumps(c.grants(*args)))", monitor, vm);
  const [EXECUTE, WRITE, READ, SOCKET, DEVICE] = [1, 2, 4, 1 << 9, 1 << 15];
  assert.deepEqual(rights, { [monitor]: READ | EXECUTE, [vm]: READ, "/dev/kvm": READ | WRITE | DEVICE, [at("kernel")]: READ, [at("disk")]: READ, [at("data")]: READ | WRITE,
    [at("log")]: READ | WRITE, [at("metrics")]: READ | WRITE, [at("door")]: SOCKET });
  assert.deepEqual(logs, [at("log"), at("metrics")]);
});

test("a configuration with something nobody here can name the files of starts no VM", () => {
  const { vm, monitor, at } = planted();
  const base = JSON.parse(readFileSync(vm, "utf8")), drive = (more) => ({ ...base, drives: [{ ...base.drives[0], ...more }] });
  for (const [config, words] of [
    [{ ...base, "network-interfaces": [] }, /network-interfaces is not known here/], [{ ...base, pmem: [] }, /pmem is not known here/],
    [drive({ format: "Vmdk" }), /drives: format is not known here/], [drive({ socket: at("x") }), /drives: socket is not known here/],
    [drive({ path_on_host: "disk" }), /no absolute path/], [drive({ path_on_host: `${at("a")}/../disk` }), /no absolute path/], [drive({ path_on_host: 7 }), /is no path/],
    [drive({ path_on_host: at("half-\ud800") }), /is no path this computer can name/],
    // the program and its configuration decide the next start: a guest that could write one of them as its disk would choose its own files then
    [drive({ path_on_host: vm, is_read_only: false }), /lets the VM write .*vm\.json, which decides its next start/],
    [drive({ path_on_host: monitor, is_read_only: false }), /lets the VM write .*monitor, which decides its next start/],
    // so do the kernel and an initrd: what the guest writes there is what the next VM boots; a log on one of them is refused for the same reason
    [drive({ path_on_host: at("kernel"), is_read_only: false }), /lets the VM write .*kernel, which decides its next start/],
    [{ ...drive({ path_on_host: at("data"), is_read_only: false }), "boot-source": { ...base["boot-source"], initrd_path: at("data") } }, /lets the VM write .*data, which decides its next start/],
    [{ ...base, logger: { log_path: at("kernel") } }, /lets the VM write .*kernel, which decides its next start/],
    [[], /is no JSON object/], [{ ...base, "boot-source": [] }, /not what Firecracker reads/],
  ]) {
    writeFileSync(vm, JSON.stringify(config));
    const done = confine("start", monitor, vm);
    assert.equal(done.status, 2, done.stderr); assert.match(done.stderr, words);
  }
  writeFileSync(vm, '{"logger": {}, "logger": {}}');
  assert.match(confine("start", monitor, vm).stderr, /names logger twice/);
});

test("a file of the computer can be read before and is refused after, and so is to write, empty, move or remove it, also for a program it starts", { skip: LANDLOCK }, () => {
  const { at, vm, monitor, dir } = planted();
  writeFileSync(at("other"), "x");
  const said = inside(`
def tries(name):
    def one(work):
        try: work(); return 'done'
        except PermissionError: return 'refused'
        except OSError as error: return error.strerror
    host, new = os.path.join(args[2], 'host-file'), os.path.join(args[2], 'new-' + name)
    def child():
        pid = os.fork()
        if pid == 0:
            os._exit({'opened': 0, 'refused': 13}.get(c.reads(host), 1))
        code = os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])
        if code: raise PermissionError if code == 13 else OSError(5, 'child')
    def run():
        pid = os.fork()
        if pid == 0:
            try: os.execv('/bin/true', ['true'])
            except PermissionError: os._exit(13)
            except OSError: os._exit(1)
        code = os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])
        if code: raise PermissionError if code == 13 else OSError(5, 'child')
    return {'read': one(lambda: open(host).close()), 'list': one(lambda: os.listdir(args[2])), 'write': one(lambda: open(host, 'a').close()), 'empty': one(lambda: os.truncate(host, 100)),
            'make': one(lambda: os.mkdir(new)), 'move': one(lambda: os.rename(os.path.join(args[2], 'other'), os.path.join(args[2], 'moved')) or os.rename(os.path.join(args[2], 'moved'), os.path.join(args[2], 'other'))), 'remove': one(lambda: os.unlink(os.path.join(args[2], 'gone-' + name))),
            'child': one(child), 'run': one(run)}
for name in ('before', 'after'): open(os.path.join(args[2], 'gone-' + name), 'w').close()
before = tries('before')
rights, _ = c.grants(*args[:2])
c.confine(rights)
own = {name: c.reads(os.path.join(args[2], name)) for name in ('kernel', 'disk', 'data', 'vm.json')}
def writes(name):
    try: os.close(os.open(os.path.join(args[2], name), os.O_RDWR)); return 'opened'
    except PermissionError: return 'refused'
print(json.dumps({'before': before, 'after': tries('after'), 'own': own, 'writes': {name: writes(name) for name in ('kernel', 'disk', 'data')}}))`, monitor, vm, dir);
  const all = (word) => Object.fromEntries(["read", "list", "write", "empty", "make", "move", "remove", "child", "run"].map((name) => [name, word]));
  assert.deepEqual(said.before, all("done"), "without the confinement each of them works, so a refusal below means something");
  assert.deepEqual(said.after, all("refused"));
  assert.deepEqual(said.own, { kernel: "opened", disk: "opened", data: "opened", "vm.json": "opened" });
  assert.deepEqual(said.writes, { kernel: "refused", disk: "refused", data: "opened" }, "only the disk declared writable is");
});

test("the check is checked: a path nobody could read proves nothing, a rule too wide is seen, and a confinement that holds nothing starts nothing", { skip: LANDLOCK }, () => {
  const { at, vm, monitor, dir } = planted();
  const good = confine("try", monitor, vm, at("host-file"), dir, "/etc/passwd");
  assert.equal(good.status, 0, good.stdout + good.stderr); assert.equal(good.stdout.match(/before opened, behind the confinement refused/g).length, 3);
  const absent = confine("try", monitor, vm, at("nothing"));
  assert.equal(absent.status, 1); assert.match(absent.stdout, /proves nothing/);
  const granted = confine("try", monitor, vm, at("kernel"));
  assert.equal(granted.status, 1); assert.match(granted.stdout, /NO .*kernel: before opened, behind the confinement opened/);
  // planted: the folder of the host's file is let through too; then nothing at all is confined
  const mistake = (lines) => inside(`
import contextlib, io
${lines}
out = io.StringIO()
with contextlib.redirect_stderr(out), contextlib.redirect_stdout(out): code = c.main(['try', *args])
print(json.dumps([code, out.getvalue()]))`, monitor, vm, at("host-file"));
  const wide = mistake(`
sent = c.call
def call(number, *rest):
    if number == c.RESTRICT_SELF:
        fd = os.open(os.path.dirname(args[2]), os.O_PATH)
        sent(c.ADD_RULE, rest[0], c.ctypes.c_int(1), c.struct.pack('=Qi', c.READ_FILE, fd), c.ctypes.c_uint32(0))
    return sent(number, *rest)
c.call = call`);
  assert.equal(wide[0], 1); assert.match(wide[1], /NO .*host-file: before opened, behind the confinement opened/);
  const none = mistake("sent = c.call\nc.call = lambda number, *rest: 0 if number == c.RESTRICT_SELF else sent(number, *rest)");
  assert.equal(none[0], 2); assert.match(none[1], /does not start: the confinement does not hold/);
});

test("a link, a folder or a missing file where the VM's own should lie starts no VM", { skip: LANDLOCK }, () => {
  for (const [name, plant, words] of [["linked", (path, at) => symlinkSync(at("host-file"), path), /is no file \(a link is refused too\)/], ["folder", (path) => mkdirSync(path), /is no file/], ["missing", () => {}, /No such file/]]) {
    const { at, vm, monitor } = planted((config, at) => ({ ...config, drives: [{ ...config.drives[0], path_on_host: at(name) }] }));
    plant(at(name), at);
    const done = confine("try", monitor, vm, at("host-file"));
    assert.equal(done.status, 2, name + done.stdout); assert.match(done.stderr, words);
    if (name === "missing") assert.equal(existsSync(at(name)), false, "a disk that is missing is never made");
  }
});

test("one file under two names starts no VM: a second name of the configuration, of the program, of the kernel or of another disk would add its rights to theirs", { skip: LANDLOCK }, () => {
  for (const [twin, words] of [["vm.json", /twin and .*vm\.json are one and the same file|vm\.json and .*twin are one and the same file/], ["monitor", /are one and the same file/], ["kernel", /are one and the same file/], ["data", /are one and the same file/]]) {
    const { at, vm, monitor } = planted((config, at) => ({ ...config, drives: [...config.drives, { drive_id: "twin", path_on_host: at("twin"), is_root_device: false, is_read_only: false }] }));
    linkSync(at(twin), at("twin"));
    const done = confine("try", monitor, vm, at("host-file"));
    assert.equal(done.status, 2, twin + done.stdout + done.stderr); assert.match(done.stderr, words, twin);
  }
});

test("a device let through opens for reading and writing, and a socket can be made in its folder and nothing else", { skip: LANDLOCK }, () => {
  const { at, vm, monitor } = planted((config, at) => ({ ...config, vsock: { guest_cid: 3, uds_path: at("door/v.sock") } }));
  mkdirSync(at("door"));
  // /dev/zero stands in for /dev/kvm, which this user may have no right to
  const said = inside(`
import socket
c.KVM = '/dev/zero'
rights, _ = c.grants(*args[:2])
c.confine(rights)
door = os.path.dirname(args[2])
def one(work):
    try: work(); return 'done'
    except PermissionError: return 'refused'
print(json.dumps([one(lambda: os.close(os.open('/dev/zero', os.O_RDWR))), one(lambda: os.close(os.open('/dev/full', os.O_RDWR))), one(lambda: socket.socket(socket.AF_UNIX).bind(args[2])),
                  one(lambda: open(os.path.join(door, 'file'), 'w')), one(lambda: os.listdir(door)), one(lambda: os.unlink(args[2]))]))`, monitor, vm, at("door/v.sock"));
  assert.deepEqual(said, ["done", "refused", "done", "refused", "refused", "refused"]);
});

test("Firecracker is started with nothing of the caller's: no environment, no open file, no input, no terminal; its logs stand ready", { skip: LANDLOCK }, () => {
  const { at, vm, monitor } = planted((config, at) => ({ ...config, logger: { log_path: at("log") } }));
  const said = inside(`
left = os.open(args[1], os.O_RDONLY); os.set_inheritable(left, True)
null = os.stat('/dev/null').st_rdev
def execve(path, argv, env):
    print(json.dumps({'argv': [path, *argv], 'env': env, 'left': os.get_inheritable(left), 'input': os.fstat(0).st_rdev == null, 'session': os.getsid(0) == os.getpid()}))
    sys.stdout.flush(); os._exit(0)
os.execve = execve
c.main(['start', *args])`, monitor, vm);
  assert.deepEqual(said, { argv: [monitor, monitor, "--no-api", "--config-file", vm], env: {}, left: false, input: true, session: true });
  assert.equal(statSync(at("log")).mode & 0o777, 0o600);
  const leader = python([CONFINE, "start", monitor, vm], { detached: true });
  assert.equal(leader.status, 2); assert.match(leader.stderr, /cannot leave your terminal/);
});

test("a terminal as its output starts no VM: what is open before stays open, and through a terminal Firecracker could read what is typed there", () => {
  const { vm, monitor } = planted();
  const said = inside(`
import pty, select
def start(terminals, closed=()):
    master, slave = pty.openpty()
    read, write = os.pipe()
    pid = os.fork()
    if pid == 0:
        os.close(master); os.close(read)
        for fd in (1, 2): os.dup2(slave if fd in terminals else write, fd)
        for fd in closed: os.close(fd)
        os.execve = lambda *ignored: os.write(write, b'STARTED')
        try: code = c.main(['start', *args])
        except BaseException as error: code = 98; os.write(write, repr(error).encode())
        os._exit(code if isinstance(code, int) else 99)
    os.close(slave); os.close(write)
    said, open_ = b'', [master, read]
    while open_:
        for fd in select.select(open_, [], [], 30)[0] or open_:
            try: got = os.read(fd, 4096)
            except OSError: got = b''
            if got: said += got
            else: open_.remove(fd)
    return [os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]), said.decode()]
print(json.dumps([start([1]), start([2]), start([1, 2]), start([], [1])]))`, monitor, vm);
  for (const [code, words] of said) { assert.equal(code, 2, words); assert.match(words, /the tiny VM does not start: its (error )?output is /); assert.doesNotMatch(words, /STARTED/); }
  assert.match(said[0][1], /its output is a terminal, and what you type there could be read through it/); assert.match(said[1][1], /its error output is a terminal/);
  assert.match(said[2][1], /2>&1 \| cat/, "and it says what to do"); assert.match(said[3][1], /its output is closed/);
});

test("what it does not hold, as docs/tiny-vm.md says: a file's size can still be asked, and a service's socket still answers", { skip: LANDLOCK }, () => {
  const { at, vm, monitor } = planted();
  const said = inside(`
import socket
service = socket.socket(socket.AF_UNIX); service.bind(args[2] + '.sock'); service.listen()
rights, _ = c.grants(*args[:2])
c.confine(rights)
client = socket.socket(socket.AF_UNIX)
try: client.connect(args[2] + '.sock'); answered = True
except PermissionError: answered = False
print(json.dumps([c.reads(args[2]), os.stat(args[2]).st_size, answered]))`, monitor, vm, at("host-file"));
  assert.deepEqual(said, ["refused", 512, true], "a kernel that refuses the socket too is good news: then the page says so");
});

// Firecracker prints the time before its words; the last words are the error it ended with.
const ended = (done) => (done.stdout + done.stderr).split("\n").filter((line) => line.startsWith("Error: ")).at(-1);

test("Firecracker itself opens a file of the computer without the confinement, and is refused it behind it", { skip: MONITOR }, () => {
  const { at, vm } = planted();
  const other = at("other.json"), config = JSON.parse(readFileSync(vm, "utf8"));
  config.drives[0].path_on_host = at("host-file"); writeFileSync(other, JSON.stringify(config));
  const plain = spawnSync(FIRECRACKER, ["--no-api", "--config-file", other], { encoding: "utf8", timeout: 60_000 });
  assert.ok(ended(plain), plain.stdout + plain.stderr); assert.ok(!ended(plain).includes(at("host-file")), "it got past the file: " + ended(plain));
  // confined to the files of vm.json, then started with the other configuration, as if it had been taken over
  const behind = python(["-c", `import os, sys
sys.path.insert(0, sys.argv[1])
import confine as c
monitor, vm, other = sys.argv[2:]
rights, _ = c.grants(monitor, vm); rights[other] = c.READ; c.confine(rights)
os.execve(monitor, [monitor, '--no-api', '--config-file', other], {})`, dirname(CONFINE), FIRECRACKER, vm, other]);
  assert.match(ended(behind) ?? behind.stderr, /Permission denied/); assert.ok(ended(behind).includes(at("host-file")), ended(behind));
});

test("Firecracker gets as far behind the confinement as without it, with a log, a socket and a writable disk", { skip: MONITOR }, () => {
  const run = (start) => {
    const { at, vm } = planted((config, at) => ({ ...config, logger: { log_path: at("log") }, metrics: { metrics_path: at("metrics") }, vsock: { guest_cid: 3, uds_path: at("door/v.sock") } }));
    mkdirSync(at("door"));
    const said = ended(start(vm)); assert.ok(said); assert.ok(existsSync(at("door/v.sock")), "it made its socket"); assert.match(readFileSync(at("log"), "utf8"), /exit_code=/);
    return said.replaceAll(dirname(vm), "");
  };
  assert.equal(run((vm) => confine("start", FIRECRACKER, vm)), run((vm) => spawnSync(FIRECRACKER, ["--no-api", "--config-file", vm], { encoding: "utf8", timeout: 60_000 })));
});

const HOME = fileURLToPath(new URL("..", import.meta.url));

test("the guide names the launcher by its sha256, in both languages: who copies it for another user checks these very bytes", (t) => {
  if (!existsSync(join(HOME, "docs/tiny-vm.md"))) return t.diagnostic("vm/ lies here without its repository, so there is no guide to hold");
  const digest = createHash("sha256").update(readFileSync(CONFINE)).digest("hex");
  for (const page of ["docs/tiny-vm.md", "docs/de/tiny-vm.md"]) {
    const named = [...readFileSync(join(HOME, page), "utf8").matchAll(/^echo "([0-9a-f]{64})  \$T\/confine\.py" \| sha256sum -c/gm)].map(([, one]) => one);
    assert.deepEqual(named, [digest], `${page} checks the launcher against the digest of vm/confine.py as it is here`);
  }
});

/** Each line of a page that begins a start, parts E and W, with the lines after it. */
const starts = (page) => { const lines = readFileSync(join(HOME, page), "utf8").split("\n"); return lines.flatMap((line, at) => (/^timeout /.test(line) ? [{ at: at + 1, after: lines.slice(at + 1, at + 4) }] : [])); };

test("the guide's two starts end with their first process: behind each timeout stands the kill at its death, or a killed timeout leaves the VM running", (t) => {
  if (!existsSync(join(HOME, "docs/tiny-vm.md"))) return t.diagnostic("vm/ lies here without its repository, so there is no guide to hold");
  for (const page of ["docs/tiny-vm.md", "docs/de/tiny-vm.md"]) {
    const found = starts(page);
    assert.equal(found.length, 2, `${page} starts something twice, in parts E and W`);
    for (const { at, after } of found) assert.equal(after[0], "  setpriv --pdeathsig KILL -- \\", `${page}, the line after line ${at}`);
  }
});

test("the guide's two starts bound the number of processes: the VM's line names the same number as the worker's, or Firecracker may start as many as its user may", (t) => {
  if (!existsSync(join(HOME, "docs/tiny-vm.md"))) return t.diagnostic("vm/ lies here without its repository, so there is no guide to hold");
  for (const page of ["docs/tiny-vm.md", "docs/de/tiny-vm.md"])
    for (const { at, after } of starts(page)) assert.equal(after[1], "  prlimit --nofile=256:256 --core=0:0 --cpu=60 --nproc=64 -- \\", `${page}, the second line after line ${at}`);
});

test("GitHub holds these tests to a floor of their own: every test here that needs no Firecracker, so one of them lost or left out is red there", (t) => {
  if (!existsSync(join(HOME, ".github"))) return t.diagnostic("vm/ lies here without its repository, so there is no workflow to hold");
  const workflow = readFileSync(join(HOME, ".github/workflows/ci.yml"), "utf8"), own = readFileSync(fileURLToPath(import.meta.url), "utf8");
  const all = own.match(/^test\(/gm).length, monitor = own.match(/^test\(.*, \{ skip: MONITOR \}, /gm).length;
  assert.equal(monitor, 2, "two tests need Firecracker itself");
  assert.equal(Number(/^ {10}FLOOR_VM: '(\d+)'$/m.exec(workflow)?.[1]), all - monitor, "the floor is the number of tests that run without Firecracker");
  assert.match(workflow, /^ {10}counted vm "" "\$FLOOR_VM" "\$known_vm" vm \|\| bad=1$/m, "and the workflow runs them with OGYGIA_TIER unset, so each asks the kernel itself");
  for (const reason of [LANDLOCK, MONITOR].filter((one) => typeof one === "string" && !one.startsWith("tier 3: ")))
    assert.ok(workflow.includes(reason.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")), `the workflow knows the reason "${reason}"`);
});
