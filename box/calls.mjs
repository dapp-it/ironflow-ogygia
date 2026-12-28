// What a boxed step may not ask the kernel for: a seccomp filter of our own, handed to bubblewrap (--seccomp), which
// sets it just before the step starts. The box closes files, network and processes; this closes doors of the host kernel no
// step needs, since a hole in the kernel is the one way out of the box (the tiny VM will close that too).
// A refused call answers "not permitted" and the step goes on; a call that would take disk without writing it answers "not supported"
// (RESERVES). The list is what we refuse, not what we allow: node, python, git
// and Java each need different calls, and a list of allowed ones would break with their next version.
// One list for each processor named in ARCHES, x86_64, arm64 and 32-bit arm (EABI), each number read from its source. A call
// that names another processor in the kernel's arch field (the 32-bit door of x86_64, AArch32 on an arm64 kernel), and x32's numbers,
// end the process: their numbers name other calls, so nothing of this list would hold for them.
const EPERM = 1, ENOSYS = 38, EOPNOTSUPP = 95, X32 = 0x40000000, KILL = 0x80000000;   // KILL: SECCOMP_RET_KILL_PROCESS (linux/seccomp.h)

/** The processors with a list, by node's name for them (process.arch): the arch the kernel names in each call (AUDIT_ARCH_* of
 *  linux/audit.h), the column of its numbers below and where they were read. calls.test.mjs holds each column against its source. */
export const ARCHES = {
  x64: { audit: 0xc000003e, column: 0, x32: true, source: "the kernel's asm/unistd_64.h for x86_64 (Linux 6.8's headers here)" },
  arm64: { audit: 0xc00000b7, column: 1, source: "asm-generic/unistd.h, the table arm64 takes (Linux 6.8's headers here)" },
  arm: { audit: 0x40000028, column: 2, source: "Go's golang.org/x/sys/unix/zsysnum_linux_arm.go (the same bytes in x/sys v0.46.0 and v0.50.0, made from the arm headers of Linux 7.0 and 7.2); on a 32-bit Raspberry Pi OS the test reads asm/unistd-common.h itself" },
};
/** ARM's own calls (cacheflush, set_tls, ...) lie from 0x0f0000 (__ARM_NR_BASE; Go's runtime/sys_linux_arm.s:55). None is refused: each
 *  acts on the calling process only, its cache lines or its thread pointer, and a program needs them to run at all. */
export const ARM_OWN = { from: 0x0f0000, to: 0x0f07ff };

/** Refused whatever is asked, by name: [x86_64, arm64, arm]; null where that processor has no such call. A call new since Linux 5.1
 *  has one number on every processor (424 and up here); the test holds that too. */
const CALLS = {
  // reading or steering another program
  ptrace: [101, 117, 26], process_vm_readv: [310, 270, 376], process_vm_writev: [311, 271, 377], kcmp: [312, 272, 378], pidfd_getfd: [438, 438, 438], process_madvise: [440, 440, 440],
  // another view of the files or of the computer
  mount: [165, 40, 21], umount2: [166, 39, 52], pivot_root: [155, 41, 218], chroot: [161, 51, 61], open_tree: [428, 428, 428], move_mount: [429, 429, 429], fsopen: [430, 430, 430],
  fsconfig: [431, 431, 431], fsmount: [432, 432, 432], fspick: [433, 433, 433], mount_setattr: [442, 442, 442], open_tree_attr: [467, 467, 467],
  statmount: [457, 457, 457], listmount: [458, 458, 458],   // they tell the mounts by their ids
  unshare: [272, 97, 337], setns: [308, 268, 375], name_to_handle_at: [303, 264, 370], open_by_handle_at: [304, 265, 371], fanotify_init: [300, 262, 367],
  listns: [470, 470, 470],   // it tells the computer's namespaces by their ids
  // the security modules' labels: which modules guard the computer, and the step's own label, read or changed
  lsm_get_self_attr: [459, 459, 459], lsm_set_self_attr: [460, 460, 460], lsm_list_modules: [461, 461, 461],
  // a file's flags changed (immutable, append-only, its project); its twins through ioctl are refused by their request (REQUESTS)
  file_setattr: [469, 469, 469],
  // large doors into the kernel that most known escapes went through
  bpf: [321, 280, 386], perf_event_open: [298, 241, 364], userfaultfd: [323, 282, 388], io_uring_setup: [425, 425, 425], io_uring_enter: [426, 426, 426], io_uring_register: [427, 427, 427],
  move_pages: [279, 239, 344], migrate_pages: [256, 238, 400], memfd_secret: [447, 447, null],
  // the kernel's key store, which no namespace separates
  add_key: [248, 217, 309], request_key: [249, 218, 310], keyctl: [250, 219, 311],
  // the computer itself: its kernel, modules, clock, name, disks and ports; on 32-bit arm the clock's 64-bit time calls too
  kexec_load: [246, 104, 347], kexec_file_load: [320, 294, 401], init_module: [175, 105, 128], finit_module: [313, 273, 379], delete_module: [176, 106, 129], create_module: [174, null, null],
  reboot: [169, 142, 88], swapon: [167, 224, 87], swapoff: [168, 225, 115], acct: [163, 89, 51], quotactl: [179, 60, 131], quotactl_fd: [443, 443, 443],
  settimeofday: [164, 170, 79], clock_settime: [227, 112, 262], clock_adjtime: [305, 266, 372], adjtimex: [159, 171, 124], clock_settime64: [null, null, 404], clock_adjtime64: [null, null, 405],
  sethostname: [170, 161, 74], setdomainname: [171, 162, 121], iopl: [172, null, null], ioperm: [173, null, null], modify_ldt: [154, null, null], syslog: [103, 116, 103], vhangup: [153, 58, 111],
  // old calls nobody should meet any more
  personality: [135, 92, 136], uselib: [134, null, 86], ustat: [136, null, 62], sysfs: [139, null, 135], _sysctl: [156, null, 149], nfsservctl: [180, 42, 169], lookup_dcookie: [212, 18, 249],
};
/** The highest call number reviewed, on every processor (from 424 on a call has one number everywhere): a call above it answers "not
 *  known" (ENOSYS), so a call a newer kernel adds opens nothing until it is reviewed and this number raised; ARM's own calls still pass.
 *  The calls from `from` up are each refused above or allowed here, with the reason; calls.test.mjs holds every source here to it. */
export const REVIEWED = {
  highest: 471, from: 455, source: "Go 1.27.3's golang.org/x/sys/unix/zsysnum_linux_{amd64,arm64,arm}.go, whose newest call is rseq_slice_yield, 471, on all three",
  go: "go1.27.3",   // the first line of that Go's VERSION: the tests read Go's tables against the review only where Go is this one
  allowed: {
    futex_wait: "waits on a futex of the process's own memory, as futex does", futex_requeue: "moves waiters between futexes of the process's own memory, as futex does",
    mseal: "seals mappings of the process's own memory against change", setxattrat: "sets an extended attribute of a file the step may write anyway, as setxattr does",
    getxattrat: "reads an extended attribute of a file the step may read anyway, as getxattr does", listxattrat: "lists the extended attributes of a file the step may read anyway, as listxattr does",
    removexattrat: "removes an extended attribute of a file the step may write anyway, as removexattr does", file_getattr: "reads a file's flags, as statx and ioctl FS_IOC_FSGETXATTR do",
    rseq_slice_yield: "gives back a time slice of the calling thread's own restartable sequence",
  },
};

/** The calls judged by what they ask (below), by name: [x86_64, arm64, arm]. */
const JUDGED = { clone: [56, 220, 120], clone3: [435, 435, 435], socket: [41, 198, 281], ioctl: [16, 29, 54] };
/** The ioctl requests refused, by name: [x86_64, arm64, arm]; null where it is another one's number there. Each is _IOC(direction, type,
 *  number, size) of asm-generic/ioctl.h, which all three take; calls.test.mjs holds each against linux/fs.h and Go's tables. */
const REQUESTS = {
  // typing into somebody's terminal (asm-generic/ioctls.h)
  TIOCSTI: [0x5412, 0x5412, 0x5412], TIOCLINUX: [0x541c, 0x541c, 0x541c],
  // a file's flags changed, file_setattr's twins (linux/fs.h): _IOW('X', 32, struct fsxattr), 28 bytes everywhere; _IOW('f', 2, long),
  // 8 bytes on x86_64 and arm64 and 4 on arm; and _IOW('f', 2, int), which a 64-bit kernel takes from a 32-bit program as the one with a
  // long (fs/ioctl.c, compat_ioctl; that door ends the process here) and which is refused from a 64-bit one too: it is that one on arm
  FS_IOC_FSSETXATTR: [0x401c5820, 0x401c5820, 0x401c5820], FS_IOC_SETFLAGS: [0x40086602, 0x40086602, 0x40046602], FS_IOC32_SETFLAGS: [0x40046602, 0x40046602, null],
};

/** Disk taken without being written. The sum of what a step writes is looked at from outside (room.mjs), and a look takes time: these
 *  take any number of files of a step's full size in a few milliseconds, each at no cost, so between two looks a step held hundreds of
 *  times its disk. They answer "not supported" (EOPNOTSUPP), the answer of a file system that cannot do it: the C library's
 *  posix_fallocate then writes the blocks itself, as it does on such a file system, and what is written takes the disk's time, which a look
 *  can follow. A program that asks the kernel directly and has no other way gets the error. By name: [x86_64, arm64, arm].
 *  calls: fallocate, judged by its mode: every mode takes disk (allocate, keep size, zero range, unshare range, write zeroes) or moves a
 *  file's blocks (collapse, insert), but for the one that gives disk back, a punched hole (PUNCH), which passes.
 *  requests: fallocate's twins through ioctl, which fs/ioctl.c hands to the same code (ioctl_preallocate): each is
 *  _IOW('X', number, struct space_resv) of the kernel's include/linux/falloc.h, 48 bytes on all three processors.
 *    FS_IOC_RESVSP ('X', 40) and FS_IOC_RESVSP64 ('X', 42): fallocate with "keep size", XFS's old names for it, taken by every file system;
 *    FS_IOC_ZERO_RANGE ('X', 57): fallocate with "zero range", which takes the blocks of the range too.
 *  Their two others, FS_IOC_UNRESVSP ('X', 41) and FS_IOC_UNRESVSP64 ('X', 43), punch a hole and pass. The same requests of a 32-bit
 *  program on x86_64 (44 bytes) come through the door that ends the process. io_uring's fallocate is refused with io_uring (CALLS). */
const RESERVES = {
  calls: { fallocate: [285, 47, 352] },
  requests: { FS_IOC_RESVSP: [0x40305828, 0x40305828, 0x40305828], FS_IOC_RESVSP64: [0x4030582a, 0x4030582a, 0x4030582a], FS_IOC_ZERO_RANGE: [0x40305839, 0x40305839, 0x40305839] },
};
/** fallocate's one mode that passes: FALLOC_FL_PUNCH_HOLE | FALLOC_FL_KEEP_SIZE (linux/falloc.h), the only one the kernel takes a hole in. */
const PUNCH = 0x02 | 0x01;

const column = (table, arch) => Object.fromEntries(Object.entries(table).map(([name, numbers]) => [name, numbers[ARCHES[arch].column]]).filter(([, number]) => number !== null));

/** The refused calls of one processor, name: number, only the calls it has; throws for a processor without a list. */
export function refusedOn(arch) {
  if (!Object.hasOwn(ARCHES, arch)) throw new Error(`there is no list of system calls for ${arch}`);
  return column(CALLS, arch);
}
/** The four judged calls of one processor, name: number. */
export const judgedOn = (arch) => (refusedOn(arch), column(JUDGED, arch));
/** The ioctl requests refused on one processor, name: request. */
export const requestsOn = (arch) => (refusedOn(arch), column(REQUESTS, arch));
/** What takes disk without writing it on one processor, answered "not supported": { calls: name: number, requests: name: request }. */
export const reservesOn = (arch) => (refusedOn(arch), { calls: column(RESERVES.calls, arch), requests: column(RESERVES.requests, arch) });
/** x86_64's list, under a name of its own. */
export const REFUSED = refusedOn("x64");

const LOAD = 0x20, AND = 0x54, EQUAL = 0x15, AT_LEAST = 0x35, ANY_BIT = 0x45, ANSWER = 0x06, ALLOW = 0x7fff0000;
const NUMBER = 0, ARCH = 4, ARG = (at) => 16 + 8 * at;   // seccomp_data; the low half of an argument is all that is read here
// socket types refused in every domain: 3 is raw; 10 is the old SOCK_PACKET, which the kernel turns into a packet socket whatever domain is named
const NAMESPACES = 0x7e020000, RAW = 3, PACKET = 10, DOMAINS = [1, 2, 10];

/** What the room gvisor lets gVisor ask beyond a closed step, each with its reason; without any one of them gVisor does not start
 *  (gvisor.test.mjs tries each). The step's own calls go to gVisor's kernel; these are the calls of gVisor's programs, in the box's own
 *  user namespace, where they reach nothing of the computer. The room closed gets none of it. */
export const GVISOR_ASKS = {
  calls: {
    ptrace: "its platform systrap attaches to the empty processes it runs the step's code in", mount: "each of its two halves, the kernel and the file server, builds a root of its own that holds only what it serves",
    mount_setattr: "it makes those mounts read-only, all below them too", umount2: "it lets go of the root it came from", pivot_root: "it moves into the root it built", chroot: "its kernel's processes go into an empty folder",
  },
  namespaces: "each of its two halves starts in new namespaces of its own (clone with CLONE_NEW...), a user namespace first",
};

/** The filter's program, as the kernel reads it, for one processor (this one unless another). refusal: the error a refused call answers.
 *  asks: what passes although it is on the list (GVISOR_ASKS); nothing unless it is handed in. */
export function filter({ arch = process.arch, refusal = EPERM, asks = {} } = {}) {
  const refused = refusedOn(arch), { clone, clone3, socket, ioctl } = judgedOn(arch), requests = requestsOn(arch), reserves = reservesOn(arch), own = ARCHES[arch];
  const no = 0x00050000 | refusal, unknown = 0x00050000 | ENOSYS, unsupported = 0x00050000 | EOPNOTSUPP, steps = [];
  // when: [kind, value]; the answer follows at once, otherwise the next step
  const say = (answer) => steps.push([ANSWER, 0, 0, answer]), load = (at) => steps.push([LOAD, 0, 0, at]);
  const when = (kind, value, answer) => { steps.push([kind, 0, 1, value]); say(answer); };
  // a call judged by what it asks: the checks are skipped for every other number, and end with an answer
  const judged = (number, checks) => { const at = steps.push([EQUAL, 0, 0, number]) - 1; checks(); steps[at][2] = steps.length - at - 1; };
  load(ARCH); steps.push([EQUAL, 1, 0, own.audit]); say(KILL);   // another processor's numbers name other calls: the process ends
  load(NUMBER); if (own.x32) when(AT_LEAST, X32, KILL);           // and so do x32's
  // a call above the highest reviewed is "not known"; on 32-bit arm, ARM's own calls lie above it and pass
  const newer = steps.push([AT_LEAST, 0, 0, REVIEWED.highest + 1]) - 1;
  if (arch === "arm") { steps.push([AT_LEAST, 0, 2, ARM_OWN.from]); steps.push([AT_LEAST, 1, 0, ARM_OWN.to + 1]); say(ALLOW); }
  say(unknown); steps[newer][2] = steps.length - newer - 1;
  for (const [name, number] of Object.entries(refused)) if (!Object.hasOwn(asks.calls ?? {}, name)) when(EQUAL, number, no);
  when(EQUAL, clone3, unknown);                                   // its flags cannot be read here: "not known", so programs ask clone instead
  judged(clone, () => { load(ARG(0)); if (!asks.namespaces) when(ANY_BIT, NAMESPACES, no); say(ALLOW); });
  judged(socket, () => {
    load(ARG(1)); steps.push([AND, 0, 0, 0xf]); when(EQUAL, RAW, no); when(EQUAL, PACKET, no);
    load(ARG(0)); for (const domain of DOMAINS) when(EQUAL, domain, ALLOW); say(no);
  });
  // the low half of the request is all the kernel reads of it (fs/ioctl.c: an unsigned int)
  judged(ioctl, () => { load(ARG(1)); for (const request of Object.values(requests)) when(EQUAL, request, no); for (const request of Object.values(reserves.requests)) when(EQUAL, request, unsupported); say(ALLOW); });
  // the mode is an int, the low half of its argument; gVisor's programs get the same answer: what a step behind gVisor asks its kernel for is asked of this one by them
  judged(reserves.calls.fallocate, () => { load(ARG(1)); when(EQUAL, PUNCH, ALLOW); say(unsupported); });
  say(ALLOW);
  const program = Buffer.alloc(steps.length * 8);
  steps.forEach(([code, yes, other, value], at) => { program.writeUInt16LE(code, at * 8); program.writeUInt8(yes, at * 8 + 2); program.writeUInt8(other, at * 8 + 3); program.writeUInt32LE(value >>> 0, at * 8 + 4); });
  return program;
}
