// node --test box/calls.test.mjs - a boxed step may not ask the kernel for what no step needs, on each processor with a list
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ARCHES, ARM_OWN, GVISOR_ASKS, REVIEWED, filter, judgedOn, refusedOn, requestsOn, reservesOn } from "./calls.mjs";
import { NO_BWRAP, bubblewrap, triedElsewhere, walled } from "./walls.fixture.mjs";
import { runEntry as started, sandboxed } from "./box.mjs";
import { scratch } from "./scratch.mjs";
import { BOX } from "./tiers.mjs";

const runEntry = walled(started);

const RUNTIME = ["/usr", "/bin", "/sbin", "/lib", "/lib32", "/lib64", "/etc"], ROOM = { memoryMb: 2048, cpus: 4, processes: 256, diskMb: 100, printKb: 100 }, EPERM = 1, ENOSYS = 38, EOPNOTSUPP = 95, MARK = 99;
const HERE = process.arch, LISTED = Object.hasOwn(ARCHES, HERE) ? false : `there is no list of system calls for ${HERE}`;

// asks for its process number through the 32-bit door (int 0x80), which a 64-bit program may use too, in a process of its own; prints the
// number, or the signal that ended that process
const OLD_DOOR = `import ctypes, json, mmap, os, signal
r, w = os.pipe(); pid = os.fork()
if pid == 0:
  page = mmap.mmap(-1, 4096, prot=7); page.write(bytes.fromhex("b814000000cd80c3"))
  os.write(w, str(ctypes.CFUNCTYPE(ctypes.c_int)(ctypes.addressof(ctypes.c_char.from_buffer(page)))()).encode()); os._exit(0)
os.close(w); said = os.read(r, 20); _, end = os.waitpid(pid, 0)
print(json.dumps(int(said) if said else signal.Signals(os.WTERMSIG(end)).name if os.WIFSIGNALED(end) else None))`;
// asks the kernel for each [number, ...arguments] in a process of its own and prints what it answered (0 or the error), or the signal
// that ended that process
const ASK = `import ctypes, json, os, signal, sys
c = ctypes.CDLL(None, use_errno=True); out = []
for call in json.loads(sys.argv[1]):
  r, w = os.pipe(); pid = os.fork()
  if pid == 0:
    ctypes.set_errno(0); got = c.syscall(*[ctypes.c_long(one) for one in call]); os.write(w, str(ctypes.get_errno() if got == -1 else 0).encode()); os._exit(0)
  os.close(w); said = os.read(r, 9); os.close(r); _, end = os.waitpid(pid, 0)
  out.append(int(said) if said else signal.Signals(os.WTERMSIG(end)).name if os.WIFSIGNALED(end) else None)
print(json.dumps(out))`;
// flips "do not dump" on a file the step may write, through FS_IOC_FSSETXATTR (FS_XFLAG_NODUMP) and FS_IOC_SETFLAGS (FS_NODUMP_FL,
// an int: fs/ioctl.c), each from what its read says; prints what each set answered (0 or the error) and whether the file's flags changed
const FLIP = `import fcntl, json, os, struct, sys
fd = os.open(sys.argv[1], os.O_RDONLY); asks = json.loads(sys.argv[2]); out = []
def get(request, size):
  got = bytearray(size); fcntl.ioctl(fd, request, got); return bytes(got)
def ask(request, value):
  try: fcntl.ioctl(fd, request, value); return 0
  except OSError as error: return error.errno
x = get(asks["FS_IOC_FSGETXATTR"], 28); out += [ask(asks["FS_IOC_FSSETXATTR"], struct.pack("I", struct.unpack_from("I", x)[0] ^ 0x80) + x[4:]), get(asks["FS_IOC_FSGETXATTR"], 28) != x]
f = get(asks["FS_IOC_GETFLAGS"], 4); out += [ask(asks["FS_IOC_SETFLAGS"], struct.pack("I", struct.unpack("I", f)[0] ^ 0x40)), get(asks["FS_IOC_GETFLAGS"], 4) != f]
print(json.dumps(out))`;
// asks for 4 MB of disk without writing them, in a new file of the folder for each way: fallocate by its number with each mode, then each
// ioctl request with a struct space_resv (l_whence 0, l_start 0, l_len); prints what each answered (0 or the error) and the bytes the
// file takes on the disk afterwards. Last, a file of 1 MB that is written gets a hole punched into all of it (mode 3)
const RESERVE = `import ctypes, fcntl, json, os, struct, sys
c = ctypes.CDLL(None, use_errno=True); asks = json.loads(sys.argv[2]); out = []; SIZE = 4 * 1024 * 1024
def fresh(name):
  return os.open(os.path.join(sys.argv[1], name), os.O_CREAT | os.O_TRUNC | os.O_RDWR)
def fallocate(fd, mode, size):
  ctypes.set_errno(0); got = c.syscall(ctypes.c_long(asks["fallocate"]), ctypes.c_int(fd), ctypes.c_int(mode), *asks["wide"](size)); return ctypes.get_errno() if got == -1 else 0
for mode in asks["modes"]:
  fd = fresh("mode-%d" % mode); out.append([fallocate(fd, mode, SIZE), os.fstat(fd).st_blocks * 512]); os.close(fd)
for name, request in asks["requests"]:
  fd = fresh(name)
  try: fcntl.ioctl(fd, request, struct.pack("hhxxxxqqiI16x", 0, 0, 0, SIZE, 0, 0)); said = 0
  except OSError as error: said = error.errno
  out.append([said, os.fstat(fd).st_blocks * 512]); os.close(fd)
fd = fresh("hole"); os.write(fd, b"x" * 1024 * 1024); os.fsync(fd); full = os.fstat(fd).st_blocks * 512
out.append([fallocate(fd, 3, 1024 * 1024), full, os.fstat(fd).st_blocks * 512]); os.close(fd)
print(json.dumps(out))`;
// how this processor hands a 64-bit offset and length to fallocate: one word each, or on 32-bit arm two words each (EABI), low first
const WIDE = process.arch === "arm" ? "lambda size: [ctypes.c_long(0), ctypes.c_long(0), ctypes.c_long(size), ctypes.c_long(0)]" : "lambda size: [ctypes.c_long(0), ctypes.c_long(size)]";
// fallocate's modes that take disk (linux/falloc.h): allocate, keep size, zero range, unshare range, write zeroes; and a punched hole (2)
// without "keep size", which the kernel itself refuses. The requests are written here from the kernel's include/linux/falloc.h,
// _IOW('X', 40 | 42 | 57, struct space_resv), 48 bytes on all three processors, and not read from calls.mjs; 41 and 43 give disk back
const TAKING = [0, 1, 0x10, 0x11, 0x40, 0x80, 2], PUNCHED = 3, SPACE_RESV = 48;
const RESERVING = { FS_IOC_RESVSP: 0x40305828, FS_IOC_RESVSP64: 0x4030582a, FS_IOC_ZERO_RANGE: 0x40305839 }, GIVING_BACK = { FS_IOC_UNRESVSP: 0x40305829, FS_IOC_UNRESVSP64: 0x4030582b };
const answers = (calls, refusal) => asked([ASK, JSON.stringify(calls)], refusal);
function asked(script, refusal, write = []) {
  const file = join(scratch("calls-"), "filter"); if (refusal) writeFileSync(file, filter({ refusal }));
  const fd = refusal ? openSync(file, "r") : "ignore";
  const made = spawnSync(bubblewrap(), ["--unshare-all", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", ...write.flatMap((one) => ["--bind", one, one]), "--cap-drop", "ALL", ...(refusal ? ["--seccomp", "3"] : []), "--", "python3", "-c", ...script], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe", fd] });
  if (refusal) closeSync(fd);
  assert.equal(made.status, 0, made.stderr); return JSON.parse(made.stdout);
}

/** Runs a seccomp program as the kernel does, for the instructions filter() writes; any other instruction, a jump out of the program or
 *  an end without an answer throws. call: seccomp_data's number, arch and arguments. */
function verdict(program, { nr, arch, args = [] }) {
  const data = Buffer.alloc(64), steps = program.length / 8; data.writeUInt32LE(nr >>> 0, 0); data.writeUInt32LE(arch >>> 0, 4);
  args.forEach((one, at) => data.writeBigUInt64LE(BigInt.asUintN(64, BigInt(one)), 16 + 8 * at));
  let a = 0;
  for (let at = 0; at < steps;) {
    const code = program.readUInt16LE(at * 8), yes = program.readUInt8(at * 8 + 2), other = program.readUInt8(at * 8 + 3), k = program.readUInt32LE(at * 8 + 4);
    at += 1;
    if (code === 0x20) { assert.ok(k % 4 === 0 && k <= 60, `a load at ${k} lies outside seccomp_data`); a = data.readUInt32LE(k); }
    else if (code === 0x54) a = (a & k) >>> 0;
    else if (code === 0x15) at += a === k ? yes : other;
    else if (code === 0x35) at += a >= k ? yes : other;
    else if (code === 0x45) at += ((a & k) >>> 0) !== 0 ? yes : other;
    else if (code === 0x06) return k;
    else throw new Error(`instruction 0x${code.toString(16)} at ${at - 1} is not one filter() writes`);
  }
  throw new Error("the program ends without an answer");
}
const ERRNO = (errno) => 0x00050000 | errno, ALLOWED = 0x7fff0000, KILLED = 0x80000000, AUDIT_I386 = 0x40000003;
// the ioctl requests that change a file's flags, file_setattr's twins, and the reads beside them, which pass as file_getattr does;
// written here from linux/fs.h and the C long of each processor (8 bytes on x86_64 and arm64, 4 on arm), not read from calls.mjs
const FLAGS = { x64: { FS_IOC_FSSETXATTR: 0x401c5820, FS_IOC_SETFLAGS: 0x40086602, FS_IOC32_SETFLAGS: 0x40046602 }, arm: { FS_IOC_FSSETXATTR: 0x401c5820, FS_IOC_SETFLAGS: 0x40046602 } };
FLAGS.arm64 = FLAGS.x64;
const FLAG_READS = { x64: { FS_IOC_FSGETXATTR: 0x801c581f, FS_IOC_GETFLAGS: 0x80086601, FS_IOC32_GETFLAGS: 0x80046601 }, arm: { FS_IOC_FSGETXATTR: 0x801c581f, FS_IOC_GETFLAGS: 0x80046601 } };
FLAG_READS.arm64 = FLAG_READS.x64;
const READ = { x64: 0, arm64: 63, arm: 3 }, GETPID = { x64: 39, arm64: 172, arm: 20 };   // calls no list refuses, held against the same sources as the lists

test("the room gvisor lets gVisor ask six calls and new namespaces beyond a closed step, and nothing else; the closed room gets none of them", () => {
  const NEW = 0x7e020000, SIGCHLD = 17, own = Object.keys(GVISOR_ASKS.calls).sort(), words = (gvisor) => sandboxed(["true"], { read: [], gvisor });
  assert.deepEqual(own, ["chroot", "mount", "mount_setattr", "pivot_root", "ptrace", "umount2"]);
  for (const [arch, { audit }] of Object.entries(ARCHES)) {
    const closed = filter({ arch }), wider = filter({ arch, asks: GVISOR_ASKS }), ask = (program, nr, ...args) => verdict(program, { nr, arch: audit, args }), { clone } = judgedOn(arch), refused = refusedOn(arch), other = [];
    for (let nr = 0; nr <= REVIEWED.highest + 1; nr++) for (const args of [[], [SIGCHLD], [NEW], [16, 3], [0, 0x5412]]) if (ask(closed, nr, ...args) !== ask(wider, nr, ...args)) other.push(nr);
    assert.deepEqual([...new Set(other)].sort((a, b) => a - b), [...own.map((name) => refused[name]), clone].sort((a, b) => a - b), arch);
    for (const name of own) assert.deepEqual([ask(closed, refused[name]), ask(wider, refused[name])], [ERRNO(1), ALLOWED], `${arch} ${name}`);
    assert.deepEqual([ask(closed, clone, NEW), ask(wider, clone, NEW)], [ERRNO(1), ALLOWED], `${arch} clone`);
  }
  assert.ok(words(null).includes("--disable-userns")); const inside = words({ runtime: { runsc: "/g/runsc", files: { "/g/runsc": "0" } }, fd: 5 });
  assert.deepEqual(["--unshare-all", "--unshare-user", "--die-with-parent", "--as-pid-1", "--new-session", "--cap-drop", "--seccomp"].filter((word) => !inside.includes(word)), []); assert.equal(inside.includes("--cap-add"), false);
});

test("each processor's filter, read as the kernel reads it: its refused calls, its judged ones, everything else passes, another processor ends the process", () => {
  const AF = { unix: 1, inet: 2, inet6: 10, netlink: 16, packet: 17, vsock: 40 }, STREAM = 1, DGRAM = 2, RAW = 3, CLOEXEC = 0o2000000, USER = 0x10000000, SIGCHLD = 17;
  for (const [arch, { audit }] of Object.entries(ARCHES)) {
    const program = filter({ arch, refusal: MARK }), ask = (nr, ...args) => verdict(program, { nr, arch: audit, args }), { clone, clone3, socket, ioctl } = judgedOn(arch);
    assert.ok(program.length / 8 <= 4096, `${arch}: longer than the kernel takes`);
    for (const [name, number] of Object.entries(refusedOn(arch))) assert.equal(ask(number), ERRNO(MARK), `${arch} ${name}`);
    assert.equal(ask(clone3), ERRNO(ENOSYS), `${arch} clone3`);
    assert.equal(ask(clone, USER | SIGCHLD), ERRNO(MARK), `${arch} clone into a new user namespace`); assert.equal(ask(clone, SIGCHLD), ALLOWED, `${arch} a plain clone`);
    for (const [domain, type] of [[AF.inet, RAW], [AF.inet, RAW | CLOEXEC], [AF.netlink, RAW], [AF.packet, DGRAM], [AF.vsock, STREAM]]) assert.equal(ask(socket, domain, type, 0), ERRNO(MARK), `${arch} socket ${domain} ${type}`);
    for (const [domain, type] of [[AF.unix, STREAM], [AF.inet, STREAM], [AF.inet6, DGRAM | CLOEXEC]]) assert.equal(ask(socket, domain, type, 0), ALLOWED, `${arch} socket ${domain} ${type}`);
    for (const pushed of [0x5412, 0x541c]) assert.equal(ask(ioctl, 0, pushed), ERRNO(MARK), `${arch} ioctl ${pushed}`);
    // the kernel reads the request as an unsigned int (fs/ioctl.c), so its high half changes nothing
    for (const [name, request] of Object.entries(requestsOn(arch))) for (const sent of [request, 2 ** 32 + request]) assert.equal(ask(ioctl, 3, sent), ERRNO(MARK), `${arch} ioctl ${name} 0x${sent.toString(16)}`);
    assert.deepEqual(Object.entries(FLAGS[arch]).filter(([name, request]) => requestsOn(arch)[name] !== request), [], `${arch}: file_setattr's twins are refused by these numbers`);
    for (const [name, request] of Object.entries(FLAG_READS[arch])) assert.equal(ask(ioctl, 3, request), ALLOWED, `${arch} ioctl ${name}`);
    assert.equal(ask(ioctl, 0, 0x5401), ALLOWED, `${arch} ioctl TCGETS`); assert.equal(ask(READ[arch]), ALLOWED, `${arch} read`);
    for (const other of [...Object.values(ARCHES).map((one) => one.audit).filter((one) => one !== audit), AUDIT_I386, 0]) assert.equal(verdict(program, { nr: READ[arch], arch: other }), KILLED, `${arch}: a call of arch 0x${other.toString(16)}`);
  }
  assert.equal(verdict(filter({ arch: "x64", refusal: MARK }), { nr: 0x40000000 + 39, arch: ARCHES.x64.audit }), KILLED, "x32's numbers on x86_64");
});

test("disk is not taken without being written: fallocate, but for a punched hole, and each of its ioctl twins answer \"not supported\" on every processor", () => {
  for (const [arch, { audit }] of Object.entries(ARCHES)) {
    const { calls, requests } = reservesOn(arch), { ioctl } = judgedOn(arch);
    assert.deepEqual(Object.keys(calls), ["fallocate"], arch); assert.deepEqual(requests, RESERVING, `${arch}: the twins are refused by these numbers`);
    for (const [name, request] of Object.entries(RESERVING)) assert.equal(request, written("X", { FS_IOC_RESVSP: 40, FS_IOC_RESVSP64: 42, FS_IOC_ZERO_RANGE: 57 }[name], SPACE_RESV), name);
    // the answer is "not supported" whatever a refused call answers, and for gVisor's own programs as for a closed step
    for (const program of [filter({ arch }), filter({ arch, refusal: MARK }), filter({ arch, asks: GVISOR_ASKS })]) {
      const ask = (nr, ...args) => verdict(program, { nr, arch: audit, args });
      for (const mode of [...TAKING, 0x08, 0x20, 0x03 | 0x10, 0x04, 0xff, 2 ** 31]) assert.equal(ask(calls.fallocate, 3, mode, 0, 4096), ERRNO(EOPNOTSUPP), `${arch} fallocate mode 0x${mode.toString(16)}`);
      // the kernel reads the mode as an int, so its high half changes nothing
      for (const mode of [PUNCHED, 2 ** 32 + PUNCHED]) assert.equal(ask(calls.fallocate, 3, mode, 0, 4096), ALLOWED, `${arch}: a punched hole gives disk back`);
      for (const [name, request] of Object.entries(RESERVING)) for (const sent of [request, 2 ** 32 + request]) assert.equal(ask(ioctl, 3, sent), ERRNO(EOPNOTSUPP), `${arch} ioctl ${name} 0x${sent.toString(16)}`);
      for (const [name, request] of Object.entries(GIVING_BACK)) assert.equal(ask(ioctl, 3, request), ALLOWED, `${arch} ioctl ${name}`);
    }
  }
});

test("a call above the highest one reviewed answers \"not known\" on every processor, so a newer kernel's call opens nothing; ARM's own calls still pass", () => {
  for (const [arch, { audit }] of Object.entries(ARCHES)) {
    const program = filter({ arch, refusal: MARK }), ask = (nr) => verdict(program, { nr, arch: audit });
    for (const nr of [REVIEWED.highest + 1, REVIEWED.highest + 2, 1000, 0xffff, ARM_OWN.from - 1, ARM_OWN.to + 1, 0x3fffffff]) assert.equal(ask(nr), ERRNO(ENOSYS), `${arch} ${nr}`);
    assert.equal(ask(REVIEWED.highest), ALLOWED, `${arch}: the highest reviewed call, ${REVIEWED.highest}, is allowed`);
    for (const nr of [ARM_OWN.from, ARM_OWN.to]) assert.equal(ask(nr), arch === "arm" ? ALLOWED : ERRNO(ENOSYS), `${arch} 0x${nr.toString(16)}`);
  }
});

test("ARM's own calls pass the 32-bit arm filter: a program needs set_tls and cacheflush to run at all", () => {
  const program = filter({ arch: "arm" });
  for (let nr = ARM_OWN.from; nr <= ARM_OWN.to; nr++) assert.equal(verdict(program, { nr, arch: ARCHES.arm.audit }), ALLOWED, `0x${nr.toString(16)}`);
});

test("on the Raspberry Pi's own header, ARM's own calls are the ones the filter lets pass", { skip: existsSync(ARM_HEADER()) ? false : `the header of 32-bit arm, ${ARM_HEADER()}, is not on this computer (it is on a 32-bit Raspberry Pi OS with linux-libc-dev)` }, () => {
  const text = readFileSync(ARM_HEADER(), "utf8"), base = Number(/#define __ARM_NR_BASE\s+\(__NR_SYSCALL_BASE\s*\+\s*(0x[0-9a-f]+)\)/i.exec(text)?.[1]);
  const own = [...text.matchAll(/#define __ARM_NR_(\w+)\s+\(__ARM_NR_BASE\s*\+\s*(\d+)\)/g)].map(([, name, offset]) => [name, base + Number(offset)]);
  assert.equal(base, ARM_OWN.from); assert.ok(own.some(([name]) => name === "set_tls") && own.some(([name]) => name === "cacheflush"), JSON.stringify(own));
  for (const [name, nr] of own) assert.ok(nr >= ARM_OWN.from && nr <= ARM_OWN.to, name);
});

/** Where each processor's numbers are read on this computer: the first file of its list that exists, or null. */
function ARM_HEADER() { return "/usr/include/arm-linux-gnueabihf/asm/unistd-common.h"; }
// Where Go is: GOROOT when it is set, as Go itself takes it, else the two usual places.
const GO_ROOTS = process.env.GOROOT ? [process.env.GOROOT] : ["/usr/local/go", "/usr/lib/go"], GO_DIR = "src/cmd/vendor/golang.org/x/sys/unix";
const GO_TABLE = (name, roots = GO_ROOTS) => roots.map((root) => join(root, GO_DIR, name));
/** The source REVIEWED names for each processor: Go's table. */
const REVIEWED_TABLE = { x64: "zsysnum_linux_amd64.go", arm64: "zsysnum_linux_arm64.go", arm: "zsysnum_linux_arm.go" };
const goRelease = (version) => /^go(\d+)\.(\d+)(?:\.(\d+))?$/.exec(version)?.slice(1, 4).map((one) => Number(one ?? 0)) ?? null;
const goNewer = (a, b) => { const [x, y] = [goRelease(a), goRelease(b)]; if (!x || !y) return false; for (let at = 0; at < 3; at++) if (x[at] !== y[at]) return x[at] > y[at]; return false; };
/** Go's table `name` as the review read it: { file } in the first Go here whose VERSION is REVIEWED.go; else { why }, the reason
 *  a test skips: another Go's table is not the one reviewed, an older one lacks calls the lists hold, and a newer one owes a review. */
function goTable(arch, name, roots = GO_ROOTS) {
  const found = roots.filter((root) => existsSync(join(root, GO_DIR, name)));
  if (!found.length) return { why: `no source of ${arch}'s numbers on this computer: ${GO_TABLE(name, roots).join(", ")}` };
  const version = (root) => { try { return readFileSync(join(root, "VERSION"), "utf8").split("\n")[0].trim(); } catch (error) { return `a Go without VERSION (${error.code})`; } };
  const same = found.find((root) => version(root) === REVIEWED.go);
  if (same) return { file: join(same, GO_DIR, name) };
  const other = version(found[0]), owed = goNewer(other, REVIEWED.go) ? `; ${other} is newer, so a review is owed: read its table, then raise REVIEWED` : "";
  return { why: `no source of ${arch}'s numbers as the review read them: the Go at ${found[0]} is ${other}, the review read ${REVIEWED.go}${owed}` };
}
const HEADERS = { x64: ["/usr/include/x86_64-linux-gnu/asm/unistd_64.h"], arm64: ["/usr/include/aarch64-linux-gnu/asm/unistd_64.h", "/usr/include/asm-generic/unistd.h"], arm: [ARM_HEADER()] };
/** Each processor's numbers on this computer: the first of its kernel headers here; for arm without one, Go's table as the review read it.
 *  { file } or { why }, the reason a test skips. */
function source(arch) {
  const header = HEADERS[arch].find((file) => existsSync(file));
  return header ? { file: header } : arch === "arm" ? goTable(arch, REVIEWED_TABLE.arm) : { why: `no source of ${arch}'s numbers on this computer: ${HEADERS[arch].join(", ")}` };
}
const sourceOf = (arch) => source(arch).file ?? null;
/** name: number, from a kernel header (N or (__NR_SYSCALL_BASE + N); arm's unistd-eabi.h beside unistd-common.h) or a Go table (SYS_NAME = N). */
function numbersIn(file) {
  const files = file.endsWith("unistd-common.h") ? [file, file.replace("unistd-common.h", "unistd-eabi.h")].filter((one) => existsSync(one)) : [file];
  const text = files.map((one) => readFileSync(one, "utf8")).join("\n");
  const found = file.endsWith(".go") ? [...text.matchAll(/\bSYS_(\w+)\s*=\s*(\d+)/g)] : [...text.matchAll(/#define __NR_(\w+)\s+(?:\(__NR_SYSCALL_BASE\s*\+\s*)?(\d+)\)?\s*$/gm)];
  return Object.fromEntries(found.map(([, name, number]) => [name.toLowerCase(), Number(number)]));
}
const ALL = (arch) => ({ ...refusedOn(arch), ...judgedOn(arch), ...reservesOn(arch).calls }), NAMES = new Set(Object.keys(ARCHES).flatMap((arch) => Object.keys(ALL(arch))));

for (const arch of Object.keys(ARCHES)) {
  test(`every call ${arch}'s source names from ${REVIEWED.from} to the highest reviewed is refused or allowed with its reason, and none lies above it`, { skip: source(arch).why ?? false }, () => {
    const own = Object.entries(numbersIn(sourceOf(arch))).filter(([name, number]) => name !== "syscalls" && number < ARM_OWN.from), refused = refusedOn(arch), judged = judgedOn(arch);
    assert.deepEqual(own.filter(([, number]) => number > REVIEWED.highest), [], `${arch}: ${sourceOf(arch)} names calls above ${REVIEWED.highest}: review them, then raise REVIEWED`);
    const open = own.filter(([name, number]) => number >= REVIEWED.from && number <= REVIEWED.highest && refused[name] !== number && judged[name] !== number && !REVIEWED.allowed[name]);
    assert.deepEqual(open, [], `${arch}: reviewed by neither list`);
    for (const [name, why] of Object.entries(REVIEWED.allowed)) { assert.ok(why.length > 20, name); assert.equal(refused[name], undefined, `${name} is allowed and refused`); }
  });
}

test("Go's tables are read against the review only where Go is the version the review read; another is a named skip, a newer one owes a review", () => {
  const go = (version, newest) => {
    const root = scratch("go-"); mkdirSync(join(root, GO_DIR), { recursive: true }); writeFileSync(join(root, "VERSION"), `${version}\ntime 2026-01-01T00:00:00Z\n`);
    for (const name of Object.values(REVIEWED_TABLE)) writeFileSync(join(root, GO_DIR, name), `package unix\n\nconst (\n\tSYS_READ = 3\n\tSYS_NEWEST = ${newest}\n)\n`);
    return root;
  };
  const older = go("go1.24.0", 462), newer = go("go1.99.0", 480), same = go(REVIEWED.go, 480), none = join(older, "none");
  assert.deepEqual(goTable("x64", REVIEWED_TABLE.x64, [older]), { why: `no source of x64's numbers as the review read them: the Go at ${older} is go1.24.0, the review read ${REVIEWED.go}` });
  assert.deepEqual(goTable("arm", REVIEWED_TABLE.arm, [newer]), { why: `no source of arm's numbers as the review read them: the Go at ${newer} is go1.99.0, the review read ${REVIEWED.go}; go1.99.0 is newer, so a review is owed: read its table, then raise REVIEWED` });
  assert.deepEqual(goTable("arm64", REVIEWED_TABLE.arm64, [older, same]), { file: join(same, GO_DIR, REVIEWED_TABLE.arm64) }, "the Go the review read, wherever it stands among them");
  assert.deepEqual(goTable("x64", REVIEWED_TABLE.x64, [none]), { why: `no source of x64's numbers on this computer: ${join(none, GO_DIR, REVIEWED_TABLE.x64)}` });
  assert.equal(numbersIn(goTable("x64", REVIEWED_TABLE.x64, [same]).file).newest, 480, "a table of the reviewed version is read as it is: one naming 480 turns the pin red");
  assert.equal(GO_ROOTS[0], process.env.GOROOT || "/usr/local/go", "GOROOT, when it is set, is the one Go");
});

// the filter answers "not known" only above REVIEWED.highest and lets a call of no list pass, so a highest above the source's
// newest call would open every call in between that nobody reviewed. It is the newest call of the source the review read, no more.
for (const arch of Object.keys(ARCHES)) {
  const { file: table, why } = goTable(arch, REVIEWED_TABLE[arch]);
  test(`${arch}: the highest call reviewed, ${REVIEWED.highest}, is the newest call of the Go table the review read`, { skip: why ?? false }, () => {
    const newest = Math.max(...Object.entries(numbersIn(table)).filter(([name, number]) => name !== "syscalls" && number < ARM_OWN.from).map(([, number]) => number));
    assert.equal(REVIEWED.highest, newest, `${arch}: ${table} (${REVIEWED.go}) names ${newest} as its newest call, and REVIEWED.highest says ${REVIEWED.highest} (${REVIEWED.source})`);
  });
}

for (const arch of Object.keys(ARCHES)) {
  test(`${arch}'s numbers are its source's, and a call left out is not in it`, { skip: source(arch).why ?? false }, () => {
    const source = sourceOf(arch), own = numbersIn(source), ours = ALL(arch);
    for (const [name, number] of Object.entries(ours)) if (own[name] !== undefined) assert.equal(number, own[name], `${arch} ${name} in ${source}`);
    // a call newer than this source has one number on every processor (424 and up): the test below holds it against a newer source
    assert.deepEqual(Object.keys(ours).filter((name) => own[name] === undefined && ours[name] < 424), [], `every older call of the list is in ${source}`);
    // a 64-bit table also defines 32-bit time calls (403-423) for its compat half: those are not this processor's own
    const left = [...NAMES].filter((name) => !(name in ours));
    assert.deepEqual(left.filter((name) => own[name] !== undefined && !(arch === "arm64" && own[name] >= 403 && own[name] <= 423)), [], `${arch}: left out, yet in ${source}`);
    assert.equal(READ[arch], own.read, `${arch} read`); assert.equal(GETPID[arch], own.getpid, `${arch} getpid`);
  });
}

// an ioctl request is _IOC(direction, type, number, size) of asm-generic/ioctl.h: 8 bits of number, 8 of type, 14 of size, then
// the direction (write: 1). The headers here give x86_64's; Go's tables, made from each processor's headers, give each processor's.
const IOCTL_HEADERS = ["/usr/include/asm-generic/ioctl.h", "/usr/include/linux/fs.h", "/usr/include/asm-generic/ioctls.h"];
const LONG = { x64: 8, arm64: 8, arm: 4 }, FSXATTR = 28;   // the C long of each ABI (LP64, LP64, ILP32); struct fsxattr: five __u32, 8 bytes
const ERRORS_TABLE = { x64: "zerrors_linux_amd64.go", arm64: "zerrors_linux_arm64.go", arm: "zerrors_linux_arm.go" };
const written = (letter, number, bytes) => 2 ** 30 + bytes * 2 ** 16 + letter.charCodeAt(0) * 2 ** 8 + number;
/** _IOW of an asm-generic/ioctl.h, its widths read from the header. */
function writtenBy(header) {
  const value = (name) => Number(new RegExp(`#\\s*define\\s+${name}\\s+(\\d+)U?\\s`).exec(header)?.[1]);
  const [nr, type, size, write] = ["_IOC_NRBITS", "_IOC_TYPEBITS", "_IOC_SIZEBITS", "_IOC_WRITE"].map(value);
  return (letter, number, bytes) => write * 2 ** (nr + type + size) + bytes * 2 ** (nr + type) + letter.charCodeAt(0) * 2 ** nr + number;
}
/** The bytes of an ioctl's argument as linux/fs.h names it: long, int, or a struct of __u32, __u64 and unsigned char fields without padding. */
function sizeOf(header, type, long) {
  if (type === "long" || type === "int") return type === "long" ? long : 4;
  const body = new RegExp(`^struct ${type.replace(/^struct /, "")} \\{([^}]*)\\}`, "m").exec(header)?.[1] ?? "";
  const fields = [...body.matchAll(/^\s*(__u32|__u64|unsigned char)\s+\w+(?:\[(\d+)\])?;/gm)], sizes = fields.map(([, kind, count]) => ({ __u32: 4, __u64: 8, "unsigned char": 1 })[kind] * Number(count ?? 1));
  assert.ok(fields.length && fields.length === (body.match(/;/g) ?? []).length, `${type}: a field this test cannot size`);
  const all = sizes.reduce((sum, one) => sum + one, 0); assert.equal(all % Math.max(...fields.map(([, kind]) => ({ __u32: 4, __u64: 8, "unsigned char": 1 })[kind])), 0, `${type} would be padded`);
  return all;
}

for (const arch of Object.keys(ARCHES)) {
  const headers = arch === "x64" && IOCTL_HEADERS.every((one) => existsSync(one)), go = goTable(arch, ERRORS_TABLE[arch]);
  const skip = headers || go.file ? false : `no source of ${arch}'s ioctl requests on this computer: ${arch === "x64" ? `${IOCTL_HEADERS.join(", ")}; ` : ""}${go.why}`;
  test(`${arch}'s refused ioctl requests are their sources': linux/fs.h and the ioctl headers here, Go's table of ${arch} as the review read it`, { skip }, () => {
    const ours = requestsOn(arch);
    if (headers) {
      const [ioc, fs, plain] = IOCTL_HEADERS.map((one) => readFileSync(one, "utf8")), made = writtenBy(ioc);
      assert.equal(made("X", 32, FSXATTR), written("X", 32, FSXATTR), "this computer's _IOW is asm-generic's"); assert.equal(sizeOf(fs, "struct fsxattr", LONG[arch]), FSXATTR);
      for (const [name, number] of Object.entries(ours)) {
        const given = new RegExp(`^#define\\s+${name}\\s+(0x[0-9a-f]+)\\s*$`, "im").exec(plain), formed = new RegExp(`^#define\\s+${name}\\s+_IOW\\('(.)',\\s*(\\d+),\\s*([^)]+)\\)`, "m").exec(fs);
        assert.ok(given || formed, `${name} is in neither ${IOCTL_HEADERS[2]} nor ${IOCTL_HEADERS[1]}`);
        assert.equal(number, given ? Number(given[1]) : made(formed[1], Number(formed[2]), sizeOf(fs, formed[3].trim(), LONG[arch])), `${arch} ${name}`);
      }
    }
    if (go.file) {
      const theirs = Object.fromEntries([...readFileSync(go.file, "utf8").matchAll(/^\s*(\w+)\s*=\s*(0x[0-9a-f]+)\s*$/gim)].map(([, name, value]) => [name, Number(value)]));
      for (const name of ["TIOCSTI", "TIOCLINUX", "FS_IOC_SETFLAGS"]) assert.equal(ours[name], theirs[name], `${arch} ${name} in ${go.file}`);
      // Go names no FS_IOC_FSSETXATTR: its FS_IOC_SETFLAGS, _IOW('f', 2, long), says the processor takes asm-generic's _IOC, and the rest follow
      assert.equal(theirs.FS_IOC_SETFLAGS, written("f", 2, LONG[arch]), `${arch}: ${go.file} does not take asm-generic's _IOC`);
      assert.equal(ours.FS_IOC_FSSETXATTR, written("X", 32, FSXATTR)); assert.equal(ours.FS_IOC32_SETFLAGS ?? ours.FS_IOC_SETFLAGS, written("f", 2, 4));
    }
  });
}

test("a kernel header is read in both of its forms, N and (__NR_SYSCALL_BASE + N), with arm's EABI half beside its common one", () => {
  const dir = scratch("headers-"), common = join(dir, "unistd-common.h");
  writeFileSync(common, "#define __NR_restart_syscall (__NR_SYSCALL_BASE + 0)\n#define __NR_ptrace (__NR_SYSCALL_BASE+ 26)\n#define __ARM_NR_BASE (__NR_SYSCALL_BASE+0x0f0000)\n");
  writeFileSync(join(dir, "unistd-eabi.h"), "#define __NR_fadvise64_64 (__NR_SYSCALL_BASE + 270)\n");
  writeFileSync(join(dir, "unistd_64.h"), "#define __NR_read 0\n#define __NR_mount\t165\n");
  assert.deepEqual(numbersIn(common), { restart_syscall: 0, ptrace: 26, fadvise64_64: 270 });
  assert.deepEqual(numbersIn(join(dir, "unistd_64.h")), { read: 0, mount: 165 });
});

// The kinds of call the lists refuse, written here and not read from calls.mjs: every call of a source in one of them is refused, so a call
// a newer kernel adds to a refused kind (open_tree_attr, Linux 7.2's tables) is refused, or this test is red.
const KINDS = [/^(mount|umount2|pivot_root|chroot|open_tree(_attr)?|move_mount|fs(open|config|mount|pick)|mount_setattr|statmount|listmount)$/, /^(unshare|setns|listns)$/,
  /^lsm_\w+$/, /^file_setattr$/,
  /^(ptrace|process_vm_(readv|writev)|kcmp|pidfd_getfd|process_madvise)$/, /^(bpf|perf_event_open|userfaultfd|io_uring_\w+)$/, /^(add_key|request_key|keyctl)$/,
  /^(kexec_\w+|init_module|finit_module|delete_module|create_module)$/, /^(settimeofday|clock_settime|clock_adjtime|adjtimex)(64)?$/];
for (const arch of Object.keys(ARCHES)) {
  test(`every call of ${arch}'s source of a kind the lists refuse is refused`, { skip: source(arch).why ?? false }, () => {
    const own = numbersIn(sourceOf(arch)), refused = refusedOn(arch);
    const open = Object.entries(own).filter(([name, number]) => KINDS.some((kind) => kind.test(name)) && !(arch === "arm64" && number >= 403 && number <= 423)).filter(([name]) => refused[name] !== own[name]);
    assert.deepEqual(open, [], `${arch}: of a refused kind in ${sourceOf(arch)}, and not refused`);
  });
}

test("each processor's arch is the kernel's AUDIT_ARCH_ value", { skip: existsSync("/usr/include/linux/audit.h") && existsSync("/usr/include/linux/elf-em.h") ? false : "linux/audit.h or linux/elf-em.h is not on this computer" }, () => {
  const text = readFileSync("/usr/include/linux/audit.h", "utf8") + readFileSync("/usr/include/linux/elf-em.h", "utf8");
  const value = (name) => Number(new RegExp(`#define ${name}\\s+(0x[0-9a-f]+|\\d+)`, "i").exec(text)?.[1]);
  const flags = { x64: ["EM_X86_64", "__AUDIT_ARCH_64BIT", "__AUDIT_ARCH_LE"], arm64: ["EM_AARCH64", "__AUDIT_ARCH_64BIT", "__AUDIT_ARCH_LE"], arm: ["EM_ARM", "__AUDIT_ARCH_LE"] };
  for (const [arch, parts] of Object.entries(flags)) {
    assert.match(text, new RegExp(`#define AUDIT_ARCH_${{ x64: "X86_64", arm64: "AARCH64", arm: "ARM" }[arch]}\\s+\\(${parts.join("\\|")}\\)`), arch);
    assert.equal(ARCHES[arch].audit, parts.reduce((all, part) => (all | value(part)) >>> 0, 0), arch);
  }
});

test("since Linux 5.1 a new call has one number on every processor: from 424 on, the sources here agree name for name", { skip: Object.keys(ARCHES).filter(sourceOf).length >= 2 ? false : "fewer than two sources of numbers on this computer" }, () => {
  const tables = Object.keys(ARCHES).filter(sourceOf).map((arch) => [arch, numbersIn(sourceOf(arch))]), shared = {};
  for (const [arch, numbers] of tables) for (const [name, number] of Object.entries(numbers)) if (number >= 424 && name !== "syscalls") {   // __NR_syscalls is the count, no call
    if (shared[number] && shared[number].name !== name) assert.fail(`${number} is ${shared[number].name} on ${shared[number].arch} and ${name} on ${arch}`);
    shared[number] = { name, arch };
  }
  // 25: what the oldest headers this is run with name, those of Linux 5.15 (Ubuntu 22.04): 424 to 448. A newer header names more, and
  // every one of them is compared below, name for name; the 25 only says that a source was read at all and not an empty one.
  assert.ok(Object.keys(shared).length >= 25, `${Object.keys(shared).length} calls from 424 on`);
  // up to the newest call a source here names (an older header or Go names fewer; above it, the Go table the review read holds them)
  const newest = Math.max(...Object.keys(shared).map(Number).filter((number) => number < ARM_OWN.from));
  for (const arch of Object.keys(ARCHES)) for (const [name, number] of Object.entries(ALL(arch))) if (number >= 424 && number <= newest) assert.equal(shared[number]?.name, name, `${arch} ${name}`);
});

test("on a processor without a list there is no filter, and the step is refused", { skip: BOX }, async () => {
  for (const arch of ["riscv64", "s390x", "toString", "__proto__"]) assert.throws(() => filter({ arch }), new RegExp(`no list of system calls for ${arch}`));
  const result = await runEntry(scratch("ev-"), ["PATH"], [], { runtime: RUNTIME, calls: () => filter({ arch: "riscv64" }) })({ run: ["true"], outputs: [], reads: [], limits: ROOM }, { timeoutMs: 5000 });
  assert.equal(result.refused, "there is no list of system calls for riscv64");
});

test("every refused call is caught by its number on this processor: with a marked answer each gives the mark, without the filter none does", { skip: LISTED || BOX }, () => {
  const refused = refusedOn(HERE), names = Object.keys(refused), calls = names.map((name) => [refused[name], 0, 0, 0, 0, 0]);
  const marked = answers(calls, MARK), plain = answers(calls);
  assert.deepEqual(names.filter((name, at) => marked[at] !== MARK), []);
  assert.deepEqual(names.filter((name, at) => plain[at] === MARK), []);
});

test("a socket of the old type 10 (SOCK_PACKET), which the kernel turns into a packet socket, is refused by every processor's filter, whatever flag stands beside it", () => {
  const AF = { unix: 1, inet: 2, inet6: 10 }, STREAM = 1, DGRAM = 2, SEQPACKET = 5, PACKET = 10, CLOEXEC = 0o2000000, NONBLOCK = 0o4000;
  for (const [arch, { audit }] of Object.entries(ARCHES)) {
    const program = filter({ arch, refusal: MARK }), ask = (...args) => verdict(program, { nr: judgedOn(arch).socket, arch: audit, args });
    for (const domain of Object.values(AF)) for (const flags of [0, CLOEXEC, NONBLOCK, CLOEXEC | NONBLOCK]) assert.equal(ask(domain, PACKET | flags, 0), ERRNO(MARK), `${arch} socket ${domain} ${PACKET | flags}`);
    assert.equal(ask(AF.inet, PACKET, 0x0300), ERRNO(MARK), `${arch}: with the protocol "every packet"`);
    for (const type of [STREAM, DGRAM, SEQPACKET, STREAM | CLOEXEC | NONBLOCK]) assert.equal(ask(AF.unix, type, 0), ALLOWED, `${arch}: the plain type ${type} passes as before`);
  }
});

test("asked of this kernel, a socket of the old type 10 gets the filter's answer, not the kernel's own", { skip: LISTED || BOX }, () => {
  const { socket } = judgedOn(HERE), AF = { unix: 1, inet: 2, inet6: 10 }, PACKET = 10, CLOEXEC = 0o2000000;
  assert.deepEqual(answers([[socket, AF.inet, PACKET, 0], [socket, AF.inet, PACKET | CLOEXEC, 0x0300], [socket, AF.inet6, PACKET, 0], [socket, AF.unix, PACKET, 0]], MARK), [MARK, MARK, MARK, MARK]);
});

test("what these tests ask the kernel, they ask through the bubblewrap the box starts: with OGYGIA_PROGRAMS naming a folder that holds another bwrap it is that one, never the first on PATH; where the folders hold none, such a test is left out with that reason, and is red with it where tier 2 is forced", { skip: LISTED || BOX }, () => {
  const seen = triedElsewhere(fileURLToPath(import.meta.url), "asked of this kernel, a socket of the old type 10", scratch);
  assert.equal(seen.other.status, 0, seen.other.said); assert.match(seen.other.said, /^# pass 1$/m, "the one test ran there");
  assert.equal(seen.other.words.some((words) => words.startsWith("--unshare-all --ro-bind / / --dev /dev --proc /proc ")), true, "its helper started the bwrap that OGYGIA_PROGRAMS names");
  assert.equal(seen.left.status, 0, seen.left.said); assert.match(seen.left.said, /# SKIP tier 2: .*bwrap is not in the folders the box starts its programs from/, "without one it is left out, and says why");
  assert.notEqual(seen.forced.status, 0, "forced, it is red"); assert.equal(seen.forced.said.includes(NO_BWRAP), true, `and says why: ${seen.forced.said}`);
});

test("a new namespace, a raw or an odd socket and a pushed keystroke are refused by what is asked, the plain call is not", { skip: LISTED || BOX }, () => {
  const { clone, clone3, socket, ioctl } = judgedOn(HERE), USER = 0x10000000, SIGCHLD = 17, AF = { unix: 1, inet: 2, inet6: 10, netlink: 16, packet: 17, vsock: 40 }, STREAM = 1, DGRAM = 2, RAW = 3, CLOEXEC = 0o2000000;
  const odd = [[clone, USER | SIGCHLD, 0, 0, 0, 0], [clone3, 0, 0], [socket, AF.inet, RAW, 1], [socket, AF.inet, RAW | CLOEXEC, 1], [socket, AF.netlink, RAW, 0], [socket, AF.packet, DGRAM, 0], [socket, AF.vsock, STREAM, 0], [ioctl, 0, 0x5412, 0], [ioctl, 0, 0x541c, 0]];
  assert.deepEqual(answers(odd, MARK), [MARK, ENOSYS, MARK, MARK, MARK, MARK, MARK, MARK, MARK]);
  assert.deepEqual(answers([[socket, AF.unix, STREAM, 0], [socket, AF.inet, STREAM, 0], [socket, AF.inet6, DGRAM | CLOEXEC, 0], [GETPID[HERE]]], MARK), [0, 0, 0, 0]);
});

test("a step cannot change its own file's flags by ioctl, file_setattr's twins: each set is refused by its number, and without the filter each changes the file", { skip: LISTED || BOX }, () => {
  const dir = scratch("flags-"), file = join(dir, "own"), asks = JSON.stringify({ ...FLAGS[HERE], ...FLAG_READS[HERE] }); writeFileSync(file, "mine");
  assert.deepEqual(asked([FLIP, file, asks], 0, [dir]), [0, true, 0, true], "without the filter both get through, or this test proves nothing");
  assert.deepEqual(asked([FLIP, file, asks], MARK, [dir]), [MARK, false, MARK, false]);
});

test("a step cannot take disk without writing it: fallocate and each ioctl twin answer \"not supported\" and the file takes nothing; without the filter each takes its 4 MB; a hole is still punched", { skip: LISTED || BOX }, () => {
  const dir = scratch("reserve-"), names = Object.keys(RESERVING), MB4 = 4 * 1024 * 1024;
  const asks = `{"fallocate": ${reservesOn(HERE).calls.fallocate}, "wide": ${WIDE}, "modes": ${JSON.stringify(TAKING)}, "requests": ${JSON.stringify(names.map((name) => [name, RESERVING[name]]))}}`;
  const script = RESERVE.replace("json.loads(sys.argv[2])", "eval(sys.argv[2])"), ways = [...TAKING.map((mode) => `fallocate mode 0x${mode.toString(16)}`), ...names];
  const open = asked([script, dir, asks], 0, [dir]), closed = asked([script, dir, asks], MARK, [dir]);
  // without the filter: what this kernel and this file system take at all (a mode they do not know answers an error of their own)
  const took = ways.filter((way, at) => open[at][0] === 0 && open[at][1] >= MB4);
  assert.ok(took.includes("fallocate mode 0x0") && took.includes("fallocate mode 0x1"), `without the filter fallocate takes disk here, or this test proves nothing: ${JSON.stringify(open)}`);
  for (const name of names) assert.ok(took.includes(name), `without the filter ${name} takes disk here, or this test proves nothing: ${JSON.stringify(open)}`);
  assert.deepEqual(open.slice(0, ways.length).filter(([said, bytes]) => said !== 0 && bytes >= MB4), [], "what answers an error took nothing");
  assert.deepEqual(closed.slice(0, ways.length), ways.map(() => [EOPNOTSUPP, 0]), "under the filter each way answers \"not supported\", and no file takes a block");
  for (const [said, full, after] of [open.at(-1), closed.at(-1)]) { assert.equal(said, 0, "a punched hole"); assert.ok(full >= 1024 * 1024 && after < full / 2, `the hole gave disk back: ${full} then ${after}`); }
});

test("x86_64's other doors, the 32-bit one and x32's numbers, end the process that asks", { skip: HERE === "x64" ? BOX : `x86_64's doors; this processor is ${HERE}` }, () => {
  assert.deepEqual(answers([[0x40000000 + 39]], MARK), ["SIGSYS"]);
  assert.equal(asked([OLD_DOOR], MARK), "SIGSYS"); assert.ok(asked([OLD_DOOR]) > 0, "open without the filter, so it was asked");
});

/** The node these tests run with, for a step: { node, runtime }. Where it lies in what `runtime` shows a step, runtime stays as it is. A
 *  Node.js installed with nvm lies in the home folder, which the box rightly shows no step; then the step is shown that one version's own
 *  folder too (…/v26.1.0 of …/v26.1.0/bin/node), read-only as all of runtime is. Never more: where that folder is the home folder or holds
 *  it, as for a node at ~/bin/node, the test is red and says so. within: is path this folder or below it. */
const within = (path, folder) => path === folder || path.startsWith(folder === "/" ? "/" : `${folder}/`);
function nodeFor(runtime, node = realpathSync(process.execPath), home = realpathSync(homedir())) {
  if (runtime.filter(existsSync).some((one) => within(node, realpathSync(one)))) return { node, runtime };
  const version = dirname(dirname(node));
  assert.ok(!within(home, version), `node lies at ${node}: to show it to a step, ${version} would have to be shown, which is the home folder or holds it. Run these tests with a node in a version's folder of its own, as nvm makes it`);
  return { node, runtime: [...runtime, version] };
}

test("a step is shown a node from the home folder by its own version's folder alone, never the home folder or a folder above it", () => {
  const usr = realpathSync("/usr");
  assert.deepEqual(nodeFor(["/usr", "/no/such/folder"], `${usr}/bin/node`, "/home/me"), { node: `${usr}/bin/node`, runtime: ["/usr", "/no/such/folder"] }, "a node in runtime: nothing is added");
  assert.deepEqual(nodeFor(["/usr"], "/home/me/.nvm/versions/node/v26.1.0/bin/node", "/home/me").runtime, ["/usr", "/home/me/.nvm/versions/node/v26.1.0"], "nvm: the one version, not .nvm");
  assert.deepEqual(nodeFor(["/usr"], `${usr}local/v1/bin/node`, "/home/me").runtime, ["/usr", `${usr}local/v1`], "/usrlocal is not in /usr");
  for (const node of ["/home/me/bin/node", "/home/me/node", "/home/node", "/node"]) assert.throws(() => nodeFor(["/usr"], node, "/home/me"), /is the home folder or holds it/, node);
});

test("a boxed step runs under the filter, and what our steps are made of still works: node, python with threads, git, Java", { skip: LISTED || BOX }, async () => {
  const java = "/usr/local/sdkman/candidates/java/current/bin/java", evidence = scratch("ev-");
  // five steps at once: each declares 20 MB, so with the steps of the box's other tests they fit in half of the least floor, 1 GiB
  // node is started by its real path: the one these tests run with, wherever PATH would find another
  const { node, runtime } = nodeFor(RUNTIME);
  const run = (argv) => runEntry(evidence, ["PATH", "HOME"], [], { runtime })({ run: argv, outputs: ["{evidence}/out/"], reads: [], limits: { ...ROOM, diskMb: 20 } }, { timeoutMs: 30000 });
  const results = await Promise.all([
    run(["bash", "-c", 'grep ^Seccomp: /proc/self/status > "$OGYGIA_OUT/out/status"; unshare -U true 2> "$OGYGIA_OUT/out/unshare"; ls /proc/self/fd > "$OGYGIA_OUT/out/open"']),
    run([node, "-e", 'const { Worker } = require("node:worker_threads"); const s = require("node:net").createServer().listen(0, "127.0.0.1", () => { s.close(); require("node:child_process").execFileSync("true"); new Worker("", { eval: true }).on("exit", (c) => process.exit(c)); })']),
    run(["python3", "-c", "import threading, subprocess, socket, tempfile; t = threading.Thread(target=print); t.start(); t.join(); subprocess.run(['true'], check=True); socket.create_server(('127.0.0.1', 0)).close(); tempfile.TemporaryFile()"]),
    ...(existsSync("/usr/bin/git") ? [run(["git", "--version"])] : []), ...(existsSync(java) ? [run([java, "-version"])] : [])]);
  assert.deepEqual(results.map((one) => one.code), results.map(() => 0));
  assert.match(readFileSync(join(evidence, "out/status"), "utf8"), /^Seccomp:\s+2$/m);
  assert.match(readFileSync(join(evidence, "out/unshare"), "utf8"), /not permitted/i);
  assert.deepEqual(readFileSync(join(evidence, "out/open"), "utf8").trim().split("\n"), ["0", "1", "2", "3"], "the filter's file is closed again (3 is ls reading the folder)");
});

test("every step has a filter file of its own, which it cannot see, and nothing of it stays", { skip: LISTED || BOX }, async () => {
  const steps = scratch("steps-"), evidence = scratch("ev-"), run = runEntry(evidence, ["PATH"], [], { runtime: RUNTIME, steps });
  const step = (out) => run({ run: ["bash", "-c", `ls -d "$TMPDIR"/../../* > "$OGYGIA_OUT/out/${out}"; sleep 1`], outputs: ["{evidence}/out/"], reads: [], limits: ROOM }, { timeoutMs: 20000 });
  const both = Promise.all([step("a"), step("b")]); let seen = 0, ended = false; both.finally(() => { ended = true; });
  while (!ended) { seen = Math.max(seen, readdirSync(steps).filter((name) => name.endsWith(".calls")).length); await new Promise((next) => setTimeout(next, 20)); }
  assert.deepEqual((await both).map((one) => one.code), [0, 0]); assert.equal(seen, 2);
  for (const out of ["a", "b"]) assert.equal(readFileSync(join(evidence, "out", out), "utf8").trim().split("\n").length, 1, "only its own folder");
  assert.deepEqual(readdirSync(steps), []);
});

test("a closed step is asked for no more than before: what the room gvisor lets gVisor ask is refused to it", { skip: BOX || LISTED }, async () => {
  const evidence = scratch("closed-"), { ptrace } = refusedOn(HERE), { clone } = judgedOn(HERE), asked = []; mkdirSync(join(evidence, "out"));
  const run = started(evidence, ["PATH"], [], { runtime: RUNTIME, calls: (more) => { asked.push(more); return filter(more); } });
  // ptrace(PTRACE_TRACEME) harms nobody and works wherever it may be asked; a new user namespace without --disable-userns too
  const result = await run({ run: ["bash", "-c", 'python3 -c "$1" "$2" > "$OGYGIA_OUT/out/said"', "-", ASK, JSON.stringify([[ptrace, 0, 0, 0, 0], [clone, 0x10000000 | 17, 0, 0, 0, 0]])], outputs: ["{evidence}/out/"], reads: [], limits: ROOM, wall: { room: "closed", lighterBecause: "a test of this wall" } }, { timeoutMs: 20000 });
  assert.equal(result.code, 0, result.refused); assert.deepEqual(JSON.parse(readFileSync(join(evidence, "out/said"), "utf8")), [EPERM, EPERM]); assert.deepEqual(asked, [undefined]);
});
