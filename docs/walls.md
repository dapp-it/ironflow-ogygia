# The walls: what a step stands behind, and what the closed box is meant to hold

A step that runs code we did not write runs behind a wall. This page says which walls there are, the rules a step's
declaration is held to, what the closed box is meant to hold and which test shows it, what gVisor adds inside it and what not, and
what a planned tiny VM would take. What it says of this repository's code is read from `box/walls.mjs`, `box/box.mjs`,
`box/gvisor.mjs` and the tests beside them; what it says of another project is that project's own word, linked beside it.

## 1. The walls

Two walls are built and tested: `closed`, and `gvisor` where you declared gVisor (INSTALL.md). `open` is hardly a wall.

`box/walls.mjs` names three rooms, the strongest first: `gvisor`, `closed`, `open` (`ROOMS`). A step that names no wall
stands behind the strongest (`roomOf`). A wall that cannot be had here is never replaced by a lighter one: the step does
not run and says why (`wallMissing`, and `runEntry` in `box/box.mjs`).

| Room | What it is | Made of (`MADE_OF`) | Built |
|---|---|---|---|
| `gvisor` | the closed box with gVisor running in it, and the step behind gVisor: a kernel of its own (section 4) | `bwrap`, `prlimit` and gVisor's own files, which you declare | yes, and tested on x86_64 (section 4); without gVisor's files a step that asks for it does not run |
| `closed` | the box (`CLOSED` and `sandboxed` in `box/box.mjs`): no network but its own empty loopback; its own processes, IPC, host name and cgroup view; no capability and no nested user namespace; its own session; no core dump; a read-only root that holds only the runtime and the step's declared reads, with its own `/dev`; writable only its declared outputs and a folder of its own; its memory, processors, processes, writes and prints held to its task's declared limits (`box/limits.mjs`, `box/room.mjs`); the system calls no step needs refused (`box/calls.mjs`); nothing of it outlives the process that started it | `bwrap`, `prlimit` | yes, and tested (section 3) |
| `open` | the whole computer read-only, with its devices, its network and its processes (`sandboxed` with no declared reads) | `bwrap` | yes; no test here shows what it holds |

What the closed box does not close, in `box/box.mjs`'s own words: "a hole in what is left of the host kernel". gVisor
stands in front of that one, and the tiny VM is planned for it. The step also runs on your processor: a weakness of the processor
itself is not closed by any of them.

What else it does not close, so that whoever declares a step knows it:

- **A socket inside a read or an output.** Read-only holds for files, not for a Unix socket: a program of this computer
  that listens on a socket inside a folder a step reads or writes answers the step, network or not. A read that is itself
  a socket, a pipe or a device is refused; the box does not search a folder for one. So declare no folder that holds the
  socket of a service, `/run`, `/var/run` and Docker's above all.
- **A file removed while it is still open.** The sum of what a step writes is measured in its folders. A file the step
  removed and still holds open is in none of them and is not counted. It goes when the step ends; until then the size of
  one file, the step's time limit and the floor of free disk (`OGYGIA_LEAVE_FREE`) are what hold it. Everything else is
  counted, and what cannot be measured ends the step.
- **The computer's name and kind.** A step has a host name of its own and cannot change yours, but it starts with yours and can
  read it. It can read the kernel's version, the processor and the names of the folders that lead to its own, and every file
  your user may read in the runtime it is given (`/usr`, and `/etc` where the caller names it).
- **Two box processes on one folder.** A step's paths are looked at before each part of it, and refused when a link leads
  to them that is not the system's own. A step waits while another step of the same process may still change a folder one
  of its paths lies in. A step of another process is not seen: do not run two at once where one reads or writes below
  what the other writes.
- **The program that runs the box, killed.** When it is killed outright (`SIGKILL`), a step ends with it, measured or not, behind
  gVisor too. Its control group and its folder stay behind, with nothing running in them: `cleared` in `box/limits.mjs` removes the
  groups.
- **Your own shell.** The box starts its own programs (`bwrap`, `prlimit`, `sh`, `python3`, `flock`) from the system's
  folders, `/usr/bin`, `/bin`, `/usr/sbin` and `/sbin`, with an environment of its own, never with a step's; a step's
  environment is set inside the wall and stands on no command line. `OGYGIA_PROGRAMS` names other folders (absolute, a
  colon between them), which no step may write. What you type yourself is found on your own `PATH`: keep a folder a step
  writes out of it.

A step's output is refused when it holds, or lies in, what the box is made of: the system's folders, the box's own files,
the folder of `node`, its claims of disk and its control groups. A read or an output with a `..` part is refused.

## 2. The rules a declaration is held to

A step declares its wall as `wall: {room, lighterBecause}`. `wallFaults` refuses, in words:

- a wall that is not `{room, lighterBecause}`, a key it does not know, or a room that is none of the three;
- a room lighter than `gvisor` without `lighterBecause`, "so nobody can challenge it";
- `lighterBecause` beside the strongest wall: "one of the two is wrong";
- the `open` room for a step that declares its reads, "where it would reach everything else too", and the `gvisor` or
  `closed` room for a step that declares none: the wall "cannot stand around it".

`wallMissing` names a wall this computer does not have: any of them when one of its programs is not in the folders the box
starts its programs from, and `gvisor` when gVisor is not declared, or one of its files is missing, is reached through a link, is not
the one its checksum names, or lies among its programs and is not declared. `box/walls.test.mjs` and `box/gvisor.test.mjs` hold
each rule.

## 3. What the closed box is meant to hold, and the test that shows it

Each line names a test of this repository by the beginning of its name; the files lie in `box/`. A test shows what it tries, on the
computer it runs on, and nothing beyond that. "No test here" means just that.

| Meant to hold | The test | What the test leaves open |
|---|---|---|
| a file the step was not given is not there | `example.test.mjs`: "the README's commands: the program reads in/" and "the example's program cannot change what it reads" | the runtime you hand it can be read, all of it |
| a link leads a step to nothing it did not declare | `box.test.mjs`: "a read reached through a link an earlier step left" and "a step cannot carry a hidden path" | |
| nothing is written outside the outputs and the step's own temp folder | `example.test.mjs`: "the example's program cannot change what it reads"; `box.test.mjs`: "an output that holds, or lies in, what the box is made of" | |
| a program the step leaves behind is never started by the box | `box.test.mjs`: "a program a step leaves on its own PATH" | what you start yourself |
| its own network, processes, IPC, host name and control group view, and no capability | `example.test.mjs`: "a closed step has its own processes, network, IPC" | it shows that each view is the step's own; no test here calls a service of the computer, ends a program of it, or starts one that runs with the power of root |
| no new user namespace, and the calls no step needs refused, the kernel's key store among them | `calls.test.mjs`: "a boxed step runs under the filter" and "every refused call is caught by its number" | a hole behind a call that stays open |
| the step's environment stays inside | `box.test.mjs`: "a step's environment holds inside its wall only" | |
| memory | `limits.test.mjs`: "a step that takes more memory than its task declares" | |
| processes | `limits.test.mjs`: "a step cannot start more processes" | |
| processors | `limits.test.mjs`: "a step gets no more of the processors" | |
| disk | `room.test.mjs`: "one file without end, many files" and "what a step writes is counted wherever it lies" | the sum is looked at four times a second, so a step can be past it for a moment |
| printed words | `room.test.mjs`: "a step prints up to its limit" | |
| the log it prints into | `room.test.mjs`: "a step holds neither the worker's input nor its log" | |
| two steps at once do not see each other's folders | `calls.test.mjs`: "every step has a filter file of its own" | shared memory: no test here |
| the step ends at its time limit, and nothing of it runs on | no test here; the code is `runCommand` and `CLOSED` in `box/box.mjs` | |

On 2026-12-25 these tests passed on one computer: x86_64 with Linux 6.8 and Node.js 24.22.2. They have not run on ARM.

No test here shows what these hold: `open`, and the tiny VM (section 5).

## 4. Behind gVisor

**What it adds.** A program behind gVisor talks to gVisor's own kernel and not to the host's
([gVisor's security model](https://github.com/google/gvisor/blob/master/g3doc/architecture_guide/security.md)). To reach yours it
would first have to break gVisor, and it would then stand in our box, with the closed box's network (none), files, control group and
nearly all of its call filter around it. The step also no longer sees your kernel's version, its host name is not your
computer's, and a socket in a folder it reads does not answer it.

**What it does not add.**

- It is no protection against weaknesses of the processor itself, by its makers' own word (the same page).
- A hole in gVisor and a second one in your kernel, used together, lead out.
- gVisor's programs may ask your kernel for more than a closed step: `ptrace`, `mount`, `mount_setattr`, `umount2`, `pivot_root`,
  `chroot`, and `clone` with new namespaces. They have no capability outside the user namespaces they make. Each of the seven is
  needed: without any one of them gVisor does not start, and a test tries each. So whoever has broken gVisor finds these doors of
  your kernel open, which a closed step finds shut.
- The largest size of one file, and the exact number of processes, are held by gVisor's kernel. Behind them stand our watcher, which
  adds up what is written four times a second, and the control group, which allows gVisor twice the declared processes and 64 more,
  since gVisor needs that many programs and threads to run them.

**How it is started.** As your user, without root, without a setuid program and without `/dev/kvm`, on gVisor's platform `systrap`,
which its makers advise inside a VM ([gVisor's platforms](https://github.com/google/gvisor/blob/master/g3doc/architecture_guide/platforms.md)).
Its files are found by the paths you declared and by nothing else, and only those are in the box. Your step's environment reaches it
through a descriptor and lies in no file outside the box. gVisor's setting `directfs` is off: with it on, a step could move a folder
that holds a hidden path, and the next step found what was hidden.

| Meant to hold | The test in `box/gvisor.test.mjs` |
|---|---|
| no step without gVisor's files, or with other ones | "without its runtime, or with one that is not what was declared", "a runtime with a file that is missing", "gVisor's files are looked at again" |
| the step sees gVisor's kernel, not yours | "a step behind gVisor sees gVisor's kernel" |
| no file it was not given, no service, no socket, nothing written outside its outputs | "behind gVisor a step finds only what it declared" |
| a hidden path stays hidden | "behind gVisor a step cannot carry a hidden path" |
| the environment stays inside | "the environment of a step behind gVisor" |
| memory, processes, processors, disk, words | "a step behind gVisor is held to" and "the group of a step behind gVisor" |
| its end at the time limit, and with the program that started it (but for a measured step, section 1) | "a step behind gVisor ends at its time limit" |
| no more of your kernel than it needs | "what gVisor may ask of the kernel"; `calls.test.mjs`: "the room gvisor lets gVisor ask" |

**What differs for the step.** It sees itself as root of gVisor's kernel, without any capability. It has a `/tmp` of its own in memory.
gVisor does not have every call of Linux, so a program may run in `closed` and fail here.

**What it costs.** Measured on 2026-12-27 on one computer (x86_64, 16 processors, Linux 6.8, itself a virtual machine;
gVisor `release-20261214.0`), the median of 7 runs, the two walls taking turns:

| | `closed` | `gvisor` |
|---|---|---|
| a program that does nothing, start to end | 21 ms | 70 ms |
| Python writes and reads 2000 small files in its output | 321 ms | 1579 ms |
| Python calculates, no files | 814 ms | 859 ms |
| memory of the step's group while the program sleeps | 0.6 MB | 16.4 MB |

The first step of a process also reads gVisor's files to check them, about 150 ms here for 167 MB; later ones only look whether the
files changed.

**What `cost` means here.** The box's measuring parent sees only the programs its own child waited for, and gVisor runs the step
elsewhere: for a program that held 150 MB it saw 36 MB, and in one of three runs of a calculation it counted 117 ms of 905.
So behind gVisor `cost.cpuMs` and `cost.peakRssKb` come from the step's
control group. They hold gVisor's own part, and the peak is the memory of everything in the group at once with the files it
kept in memory, where a closed step's is the largest single program. Do not compare the two. A kernel without `memory.peak`
(before Linux 5.19) gives no peak.

It has run on x86_64 only, with this one release of gVisor. It has **not** run on ARM. No independent expert has tested it.

## 5. The tiny VM, what it would take

A tiny VM would give a step a kernel of its own. Three makers, by their own word as read in December 2026:

| | Firecracker | Kata Containers | Cloud Hypervisor |
|---|---|---|---|
| Start | up to 125 ms to the guest's first program, plus about 12 ms for itself ([its specification](https://github.com/firecracker-microvm/firecracker/blob/main/SPECIFICATION.md)) | "non-negligible", no number ([its host cgroups design](https://github.com/kata-containers/kata-containers/blob/main/docs/design/host-cgroups.md)) | not found at its makers |
| Extra memory | up to 5 MiB besides the guest's own memory, for 1 processor and 128 MiB (the same specification) | no number found | no number found |
| Runs on | `/dev/kvm` | QEMU, Cloud Hypervisor, Firecracker, Dragonball or StratoVirt ([its hypervisors page](https://github.com/kata-containers/kata-containers/blob/main/docs/hypervisors.md)) | `/dev/kvm` |
| A container runtime's settings | not touched | a new runtime is entered | not touched |
| Download, x86_64 | 7.8 MB ([v1.19.0](https://github.com/firecracker-microvm/firecracker/releases/tag/v1.19.0), released 2026-12-17), plus a kernel and a root disk | 1047 MB ([4.4.0](https://github.com/kata-containers/kata-containers/releases/tag/4.4.0), released 2026-11-17) | 7.7 MB ([v55.0](https://github.com/cloud-hypervisor/cloud-hypervisor/releases/tag/v55.0), released 2026-11-19), plus a kernel and a disk |

None of the three is a wall of the box yet. Firecracker fits best on paper: small, one program, meant to be started by an
ordinary user; its x86_64 archive of v1.19.0 is 7,848,623 bytes (`docs/tiny-vm.md`, part C). `/dev/kvm` gives whoever may open
it the power to start virtual machines, so it is opened for one user that owns nothing else, by one ACL entry, never for a
group (`docs/tiny-vm.md`, part A). Inside a VM, a tiny VM runs nested: the makers' numbers do not hold there and have to be
measured. `docs/tiny-vm.md` is a guide to start one by hand and test its walls; `vm/README.md` says what of it was run.
