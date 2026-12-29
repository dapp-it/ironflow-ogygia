# The walls: what a step stands behind, and what the closed box is meant to hold

**Deutsch:** [de/walls.md](de/walls.md)

## In simple words

**What this page is.** The exact account of the box: what each wall is meant to stop, where it ends, and which test shows each
point. It is the page to read when you have to decide whether the box is enough for what you want to do.

**When you need it.** Before you rely on the box for something that matters. Also when a step was refused or ended and you want
to know which rule did it, and when you want to check a sentence of the README yourself.

**Why it is so detailed.** With a lock, "it holds" is not an answer. The answers are: against what, shown how, and what was
left out. So this page gives all three for each point, and where no test shows something, it says "no test here". A step is one
run of one program in the box; a wall is what stands between that program and your computer. These and other words are
explained in [words.md](words.md).

A step that runs code we did not write runs behind a wall. This page says which walls there are, the rules a step's
declaration is held to, what the closed box is meant to hold and which test shows it, what gVisor adds inside it and what not, and
what a planned tiny VM would take. What it says of this repository's code is read from `box/walls.mjs`, `box/box.mjs`,
`box/gvisor.mjs` and the tests beside them; what it says of another project is that project's own word, linked beside it.

## 1. The walls

This section says which walls there are, what each one closes, and the list of what the closed box does not close.

Two walls are built and tested: `closed`, and `gvisor` where you declared gVisor (INSTALL.md). `open` is hardly a wall.

`box/walls.mjs` names three rooms, the strongest first: `gvisor`, `closed`, `open` (`ROOMS`). A step that names no wall
stands behind the strongest (`roomOf`). A wall that cannot be had here is never replaced by a lighter one: the step does
not run and says why (`wallMissing`, and `runEntry` in `box/box.mjs`).

| Room | What it is | Made of (`MADE_OF`) | Built |
|---|---|---|---|
| `gvisor` | the closed box with gVisor running in it, and the step behind gVisor: a kernel of its own (section 4) | `bwrap`, `prlimit` and gVisor's own files, which you declare | yes, and tested on x86_64 (section 4); without gVisor's files a step that asks for it does not run |
| `closed` | the box (`CLOSED` and `sandboxed` in `box/box.mjs`): no network but its own empty loopback; its own processes, IPC, host name and cgroup view; no capability and no nested user namespace; its own session; no core dump; a read-only root that holds only the runtime and the step's declared reads, with its own `/dev`, read-only; writable only its declared outputs, a folder of its own and 64 MB of shared memory (`/dev/shm`), which lie in memory and count against its memory limit; its memory, processors, processes, writes and prints held to its task's declared limits (`box/limits.mjs`, `box/room.mjs`); the system calls no step needs refused (`box/calls.mjs`); nothing of it outlives the process that started it | `bwrap`, `prlimit` | yes, and tested (section 3) |
| `open` | the whole computer read-only, with its devices, its network and its processes (`sandboxed` with no declared reads) | `bwrap` | yes; no test here shows what it holds |

What the closed box does not close, in `box/box.mjs`'s own words: "a hole in what is left of the host kernel". gVisor
stands in front of that one, and the tiny VM is planned for it. The step also runs on your processor: a weakness of the processor
itself is not closed by any of them.

What else it does not close, so that whoever declares a step knows it:

- **A socket inside a read or an output.** Read-only holds for files, not for a Unix socket: a program of this computer
  that listens on a socket inside a folder a step reads or writes answers the step, network or not. A read that is itself
  a socket, a pipe or a device is refused; the box does not search a folder for one. So declare no folder that holds the
  socket of a service, `/run`, `/var/run` and Docker's above all.
- **A link or a pipe in what a step leaves.** Inside the box a link leads a step nowhere it was not given. But the step can
  leave one in its output that points to any file of the computer, and a program outside the box that opens it reads that
  file. It can leave a named pipe, and whoever opens that waits. The box does not remove them, since honest links exist. After
  a step it looks through the step's outputs, follows no link, and names every entry that is neither a plain file nor a folder
  in the result (`notPlain` in `box/room.mjs`). The result always carries how many there are (`count`). At most 32 are named,
  each name at most 160 characters with its control characters written out, and `more` says how many names are left out. The
  ones this step added come first, and the ones that were there before it are marked `old`, so a link of this step's own is
  not hidden behind many that were there. Not every one is named when there are more than 32: when `more` is not 0, look
  through the outputs yourself before you open anything in them. A link that was removed and made again at the same name is a
  new one. When the look does not get through in 30 s, the result says so (`unfinished`). With 100,000 files in the outputs
  the look took about 700 ms on our computer, and noting what is there before the step about 800 ms: a step that does nothing
  took 2.4 s there from start to end, and 1.6 s before 2.2.2. All of it runs in the watcher's thread. `readResult` in
  `box/result.mjs` reads one result through no link, takes a plain file only, never waits and reads at most 1 MB. Whatever
  else reads the outputs, a copy, an archive, a web server, must take the same care itself.
- **More than its disk, for a moment.** No limit of the kernel counts a folder here, so the sum of what a step writes is taken
  from outside (`watched` in `box/room.mjs`): every 25 ms the free disk is read, and four times a second, and at once when the
  free disk fell by half of what the step may still add, every file of the step is added up. A step that is over is ended. Until
  then it holds its `diskMb` plus what the computer takes while the box notices and looks. So `diskMb` is not a hard bound, and
  how far a step gets past it depends on the computer: a faster disk takes more. The box does not promise a number. If you need
  a hard bound, give the step's outputs a disk of their own or a quota that you set up; the box does not make one.

  Before 2.2.2 a step could take disk without writing it, which cost it no time. Now `fallocate` and its three twins through
  `ioctl` answer "not supported" (`RESERVES` in `box/calls.mjs`), but for a punched hole, which gives disk back. A program that
  reserves through the C library then writes the blocks itself; one that asks the kernel directly and knows no other way fails.
  This was tried on ext4 only. On another file system, measure before you rely on it.
- **The floor of free disk, with several steps at once.** Below the floor (`OGYGIA_LEAVE_FREE`) every step is ended. The free disk
  is read every 25 ms and during a long look, so the floor does not wait for a look to end. But steps write on until they are
  ended, so the free disk can fall below the floor for a moment: the floor is not a hard bound either. The box lets the steps that
  run at once declare half the floor at most; the other half is for what they hold beyond their disk and for everybody else. On
  the one computer we measured, the free disk stayed within that other half of the least floor; a computer with a faster disk or
  more steps at once may not. If other programs need their disk for certain, give the box a disk of its own.
- **A file removed while it is still open, or one without a name.** The sum of what a step writes is measured in its folders.
  A file the step removed and still holds open is in none of them and is not counted, and neither is a file that never had a
  name (`O_TMPFILE`). They go when the step ends; until then the size of one file, the step's time limit and the floor of free
  disk (`OGYGIA_LEAVE_FREE`) are what hold them. Everything else is counted, and what cannot be measured ends the step.
- **What was there before a step, when the box cleans up.** When the watcher ended a step, the box removes of what the step
  added until less than half its `diskMb` is left. It knows what was there before by the file itself and not by its path: its
  device, its number there and the time it was made (`watched` in `box/room.mjs`). So a file that was there before is never
  removed and never shortened, whatever name it has now, and further names of it (hard links) are that file. A new file at an
  old name is the step's own: it counts in full, also where it took the place of an old file of the same size, and it can be
  removed. What a step added to a file that was there before counts towards its disk and can end it; it stays, and the result
  says about how many MB (`noted`). Where the file system tells no time of making, the number alone says which file it is, and
  the box takes the side that never removes: where it cannot tell, a file counts as one that was there before, and it stays.
  What cannot be measured goes whole only when every file and folder known from before was found elsewhere; else it stays, and
  the result says so. A step itself may remove or change what lies in its outputs: this is about what the box removes.
- **The computer's name and kind.** A step has a host name of its own and cannot change yours, but it starts with yours and can
  read it. It can read the kernel's version, the processor and the names of the folders that lead to its own, and every file
  your user may read in the runtime it is given (`/usr`, and `/etc` where the caller names it).
- **The computer under `/proc`.** A closed step has a `/proc` of its own and sees only its own programs there. The files of
  `/proc` that describe the whole computer are the computer's, so the box covers them: every entry it finds there when the step
  starts, by an empty file or an empty folder, read-only (`procCovered` in `box/box.mjs`). It goes by what is found, not by a
  list of names, so an entry a newer kernel adds is covered too. The kernel's command line, its modules, the disks, the
  interrupts and the like give nothing. What stays is a short list that programs need, each with its reason in the code
  (`PROC_KEPT`): `meminfo`, `stat`, `uptime`, `cpuinfo`, `loadavg`, `version`, `filesystems`, `cgroups` and `sys/`, beside the
  step's own processes and the links into them (`self`, `thread-self`, `mounts`, `net`). `/proc/sys` stays readable as a whole,
  read-only: the box does not choose among the kernel's settings. `/proc/stat` also tells when the computer started and how
  many processes it has started since. So a closed step still reads the
  computer's memory (not the step's limit), its load, how long it has run and, in `/proc/sys/kernel/random/boot_id`, a number that
  is the same for every step until the computer starts again: two steps can be recognised as running on the same computer, and
  the kernel tells the start time through its clocks as well. In `/proc/self/mountinfo` a step reads the disk and the folder of
  the computer behind each path it was given, and it sees the number of the user who runs the box (`id -u`).
  `vmstat` is covered too, so the program `vmstat` does not work in the box. Of about thirty ordinary programs we tried with the
  covers, node, python3, sh, git, gcc, make, Java, Go and others, it was the only one that failed. The covers cost a closed step
  about 12 ms at its start on our computer (49 covers). Behind `gvisor` nothing changes: the step reads gVisor's own `/proc`,
  and what that one shows was not looked at here. The `open` wall is not covered.
- **Two box processes on one folder.** A step's paths are looked at before each part of it, and refused when a link leads
  to them that is not the system's own. A step waits while another step of the same process may still change a folder one
  of its paths lies in. A step of another process is not seen: do not run two at once where one reads or writes below
  what the other writes.
- **The program that runs the box, ended or killed.** When Ctrl-C, `SIGTERM` or a closed terminal ends it, the box first ends
  its steps and removes their control groups and its folders, and then ends the program by that same signal. A program that
  listens for one of these signals itself keeps it: the box does nothing then, and cleans up when that program ends. When the
  program is killed outright (`SIGKILL`), a step ends with it, measured or not, behind gVisor too, and nothing is cleaned up: its
  control group and its folder stay behind, with nothing running in them. The next program that uses the box removes such groups
  when they are empty and ends nothing; `cleared` in `box/limits.mjs` also ends what such a group still holds. Both touch only
  groups of their own PID namespace, which a group carries in its name beside its worker's number. Seen from another container
  that shares the tree of control groups, a worker's number says nothing, and a group it has just made and not filled yet looks
  left behind. So the groups of a container that is gone are removed by nobody: do that yourself (`rmdir`). The folders
  (`box-steps-…` in the temp folder) are removed by nobody: do that yourself while no box runs.
- **Your own shell.** The box starts its own programs (`bwrap`, `prlimit`, `sh`, `python3`, `flock`) from the system's
  folders, `/usr/bin`, `/bin`, `/usr/sbin` and `/sbin`, with an environment of its own, never with a step's; a step's
  environment is set inside the wall and stands on no command line. `OGYGIA_PROGRAMS` names other folders (absolute, a
  colon between them), which no step may write. What you type yourself is found on your own `PATH`: keep a folder a step
  writes out of it.

A step's output is refused when it holds, or lies in, what the box is made of: the system's folders, the box's own files,
the folder of `node`, its claims of disk and its control groups. The output `/` is the computer's root, never your own tree, and
is refused with them. A read or an output with a `..` part is refused. A read that lies in an output of the same step, or is that
output, is refused by name (`readsWritten` in `box/box.mjs`): the writable folder would lie over the read, and the step could
change what it was only to read.

## 2. The rules a declaration is held to

A declaration is what you write down for a step: its wall, its files, its limits. The box checks it before anything runs, because
a mistake found before the start costs nothing.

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

This table is here so that you can check us: each promise stands beside the test that tries it, and beside what that test does
not show.

Each line names a test of this repository by the beginning of its name; the files lie in `box/`. A test shows what it tries, on the
computer it runs on, and nothing beyond that. "No test here" means just that.

| Meant to hold | The test | What the test leaves open |
|---|---|---|
| a file the step was not given is not there | `example.test.mjs`: "the README's commands: the program reads in/" and "the example's program cannot change what it reads" | the runtime you hand it can be read, all of it |
| a link leads a step to nothing it did not declare | `box.test.mjs`: "a read reached through a link an earlier step left" and "a step cannot carry a hidden path" | |
| what the caller hides from every step stays hidden, a folder and a file, in a read and in an output, however its path is written, through a link too: the step cannot read it, change it or move it away; the folder of the runner's steps is hidden the same way | `box.test.mjs`: "a hidden path that is a file is covered by an empty file", "the wall's words cover a hidden folder", "a step cannot carry a hidden path", "what the caller hides stays hidden however its path is written", "the hidden paths are covered where they really lie" and "the folder of a runner's steps is hidden where it really lies" | a path that is not there when the step starts is not covered, and neither is a second name of the same file (a hard link): tried by hand, the step read the file under its second name |
| a list that is written as a text, or holds something that is no text, is refused, and the step does not run: `reads`, `outputs`, `env`, and the runner's `runtime`, `passEnv` and `hide` | `box.test.mjs`: "a list a caller gives that is written as a text", "what else a runner is given is looked at for every step", "a step whose reads are written as a text" and "what a caller's enter() gives is looked at too" | a list that is written right and names too much is not noticed: `reads: ["/"]` gives the step the whole computer to read |
| nothing is written outside the outputs, the step's own temp folder and its shared memory (`/dev/shm`, 64 MB, held by the memory limit); `/dev` is read-only, and its devices still work | `example.test.mjs`: "the example's program cannot change what it reads"; `box.test.mjs`: "an output that holds, or lies in, what the box is made of" and "a closed step writes its outputs, its own folder and its shared memory" | the test tries the root, `/dev`, `/proc`, `/usr`, `/etc` and the evidence folder, not every folder |
| a link or a pipe a step leaves in its outputs is named, and the reader of results reads neither | `box.test.mjs`: "a link and a pipe a step leaves in its outputs"; `room.test.mjs`: "what lies in a step's outputs and is neither a plain file nor a folder"; `result.test.mjs` | only the first 32 are named; a program of yours that reads the outputs another way is not held |
| a read that lies in an output of the same step is refused | `box.test.mjs`: "a read that lies in an output of the same step" and "the output / is the computer's root" | behind gVisor: `gvisor.test.mjs`: "behind gVisor a read that lies in an output"; it ran for the commit eef3cc6 on one computer (below this table) |
| of `/proc` a closed step reads its own processes and the short list; every other entry gives nothing, one no list knows too, and the step cannot take a cover away | `example.test.mjs`: "of /proc a closed step reads its own processes and a short list", "python3 and sh run in the closed box" and "node runs in the closed box"; `box.test.mjs`: "what a closed step is not to read of /proc is covered by what is found there" | what the short list itself tells (section 1); the covers are made once, from what `/proc` holds when the step is prepared |
| a program the step leaves behind is never started by the box | `box.test.mjs`: "a program a step leaves on its own PATH" | what you start yourself |
| its own network, processes, IPC, host name and control group view, and no capability | `example.test.mjs`: "a closed step has its own processes, network, IPC" | it shows that each view is the step's own; no test here calls a service of the computer, ends a program of it, or starts one that runs with the power of root |
| no new user namespace, and the calls no step needs refused, the kernel's key store among them | `calls.test.mjs`: "a boxed step runs under the filter" and "every refused call is caught by its number" | a hole behind a call that stays open |
| the step's environment stays inside | `box.test.mjs`: "a step's environment holds inside its wall only" | |
| memory | `limits.test.mjs`: "a step that takes more memory than its task declares" | |
| processes | `limits.test.mjs`: "a step cannot start more processes" | |
| processors | `limits.test.mjs`: "a step gets no more of the processors" | |
| disk | `room.test.mjs`: "one file without end, many files" and "what a step writes is counted wherever it lies" | the step holds its disk plus what the computer takes until one look is done (section 1) |
| disk is not taken without being written, and a step that reserves many files holds no more than 32 times its disk | `calls.test.mjs`: "disk is not taken without being written" and "a step cannot take disk without writing it"; `room.test.mjs`: "a step that reserves many files" | the 32 is the test's own margin for a slower or busier computer, not a bound the box promises; only ext4 was tried (section 1) |
| the watcher looks in a thread of its own, ends the step itself, and no look holds up another step's time limit | `room.test.mjs`: "a step's watcher looks in a thread of its own", "a watcher's thread that fails ends the step" and "the looks at one step do not hold up the time limit of another" | |
| what a step added is removed when it was ended for its disk or for the computer's, folders too, and what was there before stays | `room.test.mjs`: "a step that is ended because the computer's disk ran low" and "folders a step made are removed with its files" | it removes until less than half the step's limit is left, not everything; a step that ended within its limit keeps all it wrote |
| a file that was there before a step is never removed or shortened by the clean-up, under any name; a new file at an old name counts in full | `room.test.mjs`: "a file that was there before a step is never removed", "a file that was there before and that a step made larger", "a new file at the name of one that was there before", "further names of a file that was there before" and "what cannot be measured goes whole only" | tried on ext4, which tells a file's time of making; a file system that tells none was not tried, only the box's rule for it |
| the clean-up follows no link out of the folder it empties | `room.test.mjs`: "a folder that is swapped for a link while it is emptied" | the test makes one swap in each clean-up, before each of its file calls in turn; other changes during a clean-up are not tried |
| the clean-up ends although somebody keeps writing, and the result says what stays | `room.test.mjs`: "a clean-up ends although somebody keeps writing", "a clean-up that cannot finish in its time is said in the step's result" and "a step does not keep what it wrote too much of by shutting its folder" | it ends after 30 s, so a folder with very many files can stay as well; then the result says so |
| printed words | `room.test.mjs`: "a step prints up to its limit" | |
| the log it prints into | `room.test.mjs`: "a step holds neither the worker's input nor its log" | |
| two steps at once do not see each other's folders | `calls.test.mjs`: "every step has a filter file of its own" | shared memory: no test here |
| the step ends at its time limit, and nothing of it runs on | `room.test.mjs`: "the looks at one step do not hold up the time limit of another" shows three steps ended at their limits; that nothing runs on: no test here, the code is `runCommand` and `CLOSED` in `box/box.mjs` | |

On 2026-12-25 these tests passed on one computer: x86_64 with Linux 6.8 and Node.js 24.22.2. They have not run on ARM. On
2026-12-28 the tests as they stand in 2.2.2 passed on one computer, x86_64 with 2 processors, Linux 6.8 and Node.js 24.22.2; no
gVisor was declared there, so the tests behind gVisor did not run there. They ran for the commit eef3cc6 of 2.2.3 on
2026-12-28, with every other test of the box, on another computer (x86_64 with 4 processors, Linux 6.8, ext4, Node.js 24.22.2,
gVisor `release-20261214.0`): 18 of 18 passed. Of all 171 tests 170 passed there, and one was left out, because the header of
32-bit ARM is not on that computer. They ran again there on 2026-12-29 for the commit 462d68b of 3.0.0: 18 of 18 passed, and of
all 180 tests 179 passed, with the same one left out. A change after that commit needs a new run: until then they have not run
for it.

No test here shows what these hold: `open`, and the tiny VM (section 5). The tests in `vm/` hold the launcher of the tiny VM's
program to its files; none of them starts a VM.

## 4. Behind gVisor

gVisor is a second kernel, written by other people, that runs as an ordinary program. This section says what it adds to the
box, what it does not add, and what it costs.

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
  adds up what is written (section 1), and the control group, which allows gVisor twice the declared processes and 64 more,
  since gVisor needs that many programs and threads to run them.
- Since 2.2.2 `fallocate` and its twins answer "not supported" to gVisor's own programs as well, but for a punched hole: what a
  step behind gVisor asks gVisor's kernel to reserve would be asked of your kernel by them. The tests behind gVisor ran with
  this for the commit eef3cc6 on 2026-12-28, on one x86_64 computer, and passed (section 3). A later change needs a new run:
  run `box/gvisor.test.mjs` where gVisor is declared before you rely on this wall.
- The step's `/proc` is gVisor's own. The covers of section 1 are for the closed wall only; behind gVisor nothing changed.

**How it is started.** As your user, without root, without a setuid program and without `/dev/kvm`, on gVisor's platform `systrap`,
which its makers advise inside a VM ([gVisor's platforms](https://github.com/google/gvisor/blob/master/g3doc/architecture_guide/platforms.md)).
Its files are found by the paths you declared and by nothing else, and only those are in the box. Your step's environment reaches it
through a descriptor and lies in no file outside the box. gVisor's setting `directfs` is off: with it on, a step could move a folder
that holds a hidden path, and the next step found what was hidden.

| Meant to hold | The test in `box/gvisor.test.mjs` |
|---|---|
| no step without gVisor's files, or with other ones | "without its runtime, or with one that is not what was declared", "a runtime with a file that is missing", "gVisor's files are looked at again" |
| the step sees gVisor's kernel, not yours | "a step behind gVisor sees gVisor's kernel" |
| no file it was not given, no service, no socket, nothing written outside its outputs, its own folder and its shared memory; `/dev` is read-only | "behind gVisor a step finds only what it declared" and "behind gVisor a step writes its outputs, its own folder and its shared memory" |
| a hidden path stays hidden, a folder and a file, however its path is written | "behind gVisor a step cannot carry a hidden path", "behind gVisor a hidden path that is a file" and "behind gVisor what the caller hides stays hidden however its path is written" |
| a list that is written as a text is refused, and the step does not run | "behind gVisor a list that is written as a text is refused" |
| the environment stays inside | "the environment of a step behind gVisor" |
| memory, processes, processors, disk, words | "a step behind gVisor is held to" and "the group of a step behind gVisor" |
| its end at the time limit, and with the program that started it, measured or not (section 1) | "a step behind gVisor ends at its time limit" |
| no more of your kernel than it needs | "what gVisor may ask of the kernel"; `calls.test.mjs`: "the room gvisor lets gVisor ask" |

**What differs for the step.** It sees itself as root of gVisor's kernel, without any capability. Where nothing the step was given lies under `/tmp`, gVisor gives it a `/tmp` of its own in memory: it can write there, and that counts against its
memory limit. Where the box's own temp folder lies under `/tmp`, as it does unless `TMPDIR` names another place, the step's `/tmp`
is read-only. This was tried by hand; no test here holds it.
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

These numbers are older than 2.2.2. Since then a closed step's `/proc` is covered, and its watcher runs in a thread that rests
between steps. On another computer (x86_64, 2 processors, Linux 6.8) a closed step that does nothing took 16 ms before and 30 ms
after, the median of 30 runs; about 12 ms of that are the covers. The first step of a process waits about 40 ms more for its thread
unless the thread had time to start. The column `gvisor` was not measured again.

**What `cost` means here.** The box's measuring parent sees only the programs its own child waited for, and gVisor runs the step
elsewhere: for a program that held 150 MB it saw 36 MB, and in one of three runs of a calculation it counted 117 ms of 905.
So behind gVisor `cost.cpuMs` and `cost.peakRssKb` come from the step's
control group. They hold gVisor's own part, and the peak is the memory of everything in the group at once with the files it
kept in memory, where a closed step's is the largest single program. Do not compare the two. A kernel without `memory.peak`
(before Linux 5.19) gives no peak.

It has run on x86_64 only, with this one release of gVisor. It has **not** run on ARM. No independent expert has tested it.

## 5. The tiny VM, what it would take

A virtual machine is a whole computer made of software, inside your computer. It would be a third, stronger wall. It is not
built here; this section says why not yet, and what it would need.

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
measured. `docs/tiny-vm.md` is a guide to start one by hand and test its walls, and it also says what of it was run.

Firecracker's own program still runs on your kernel, as the user that started it. So the guide starts it through a small
launcher, `vm/confine.py`. The launcher uses Landlock, a part of the kernel with which a program gives up rights for good, and
needs no root: behind it Firecracker opens the files of its own VM and no other file of the computer. `docs/tiny-vm.md` says
what that holds, what it does not hold, and on which one computer it was seen. The launcher is part of the experiment. It
makes the tiny VM no wall of the box.
