# ironflow-ogygia

**Deutsch:** [docs/de/README.md](docs/de/README.md)

The Ogygia sandbox runs a program you do not trust, on Linux, without giving it the rest of your computer: a tool from the
internet, a package, code a model wrote. The program gets the files you name, one folder to write to, no network, and limits
on memory, processors, processes, disk and printed words.

## In simple words

### What is Ogygia?

Ogygia is a closed box for programs. You put a program into the box and say three things:

- which files it may read,
- which one folder it may write to,
- how much of the computer it may use: memory, processors, disk and time.

The program runs inside the box. When it ends, you take its results out of that folder. It has no internet, it does not see
your other files, and it is ended when it takes more than you allowed.

Think of a guest who works in one room of your house. He gets the papers you lay on the table and one notebook to write in.
The door to the other rooms is locked, the room has no telephone, and when the agreed time is over he has to leave. Ogygia is
that room, for a program.

### When do you need Ogygia?

When you want to run a program that you did not write and cannot check line by line:

- a tool you found on the internet,
- a package that somebody published,
- code that an AI model wrote for you,
- a program that a stranger sent you.

Most such programs are harmless. Some have mistakes, and a few are made to do harm. You cannot tell which by the name.

You do not need Ogygia for a program you trust. Ogygia is also the wrong tool for a program that needs the internet or a window
on the screen: the box has neither.

### Why is Ogygia built this way?

- **A program does what its code says, not what its name promises.** Started the usual way, it may do everything you may do:
  read your photos, your passwords and your keys, and send them away. So the box gives it only the files you named, and no
  network.
- **A program can use up a computer.** It can fill the memory or the disk until nothing else works. So the box sets limits and
  ends a program that goes over them.
- **A guess can be wrong.** Where the box cannot be sure that it holds, it does not start the program, and it says why. A
  program that did not run has done no harm.
- **You should not have to believe us.** What the box is meant to hold is listed beside the test that shows it, and you can run
  those tests on your own computer. The texts also say what no test shows.
- **No box is perfect.** The section [What Ogygia does not protect against](#what-ogygia-does-not-protect-against) lists
  where this one ends, so that you can decide whether it is enough for what you want to do.

Words such as kernel, system call and control group are explained in [docs/words.md](docs/words.md).

## The two walls

A wall is what stands between the program and your computer.

Two walls are built. `closed` is a box made with bubblewrap, control groups and a system call filter of its own. `gvisor` is
the same box with [gVisor](https://gvisor.dev) running inside it, so the program talks to gVisor's kernel instead of yours. gVisor
is other people's work and not part of this repository: you fetch it yourself ([INSTALL.md](INSTALL.md#gvisor-the-stronger-wall)).
[docs/walls.md](docs/walls.md) says what it is meant to hold, where it ends, which test in this repository shows it, and what no
test here shows. You can run those tests yourself. No independent expert has tested the box yet. Nothing here has run on ARM,
so not on a Raspberry Pi either.

A green test run on GitHub does not always mean that a wall was tested: where GitHub's computer cannot build the box, the tests
that need it are left out. The run's summary says which it was. Your own computer is the place to test it (below).

## What Ogygia does not protect against

Why this list is here: a box that claimed to stop everything would not be telling the truth. Each point names one thing this
box does not stop, and what follows from it for you.

- **A hole in the Linux kernel.** Behind `closed` the program runs on your kernel; the filter refuses calls it does not need, and
  the rest stay open. Behind `gvisor` it would take a hole in gVisor and then one in your kernel. A tiny virtual machine is not
  built.
- **A weakness of the processor.** Neither wall closes that.
- **What you hand it yourself.** It can read every file in the folders you let it read. If a service listens on a socket in one
  of them, Docker's for example, the program can talk to that service, network or not.
- **What it writes.** The files it leaves are a stranger's files: look before you run or open one. One of them can be a link to
  any file of your computer, or a pipe that never answers: `cat` on it would print that file, or wait for ever. The box names
  these in the step's result and does not remove them; `box/result.mjs` reads a result without them.
- **A look at the computer.** It sees the path of its own folder and what kind of processor it runs on. Behind `closed` it also
  reads the computer's name, the kernel's version, the computer's memory and load, how long it has run, and a number that stays
  the same until the computer starts again. So two steps can be recognised as running on the same computer, and a step can watch
  how busy the computer is. `/proc/stat` also tells when the computer started and how many processes it has started since, and
  the kernel's settings under `/proc/sys` stay readable as a whole, read-only. What else `/proc` tells of the whole computer is
  covered.
- **More than its disk, for a moment.** No limit of the kernel counts a folder here, so the box adds up what a step wrote from
  outside. Until it has noticed and looked, the step can hold more than its `diskMb`. The disk limit is not a hard bound: if you
  need one, give the step's outputs a disk or a quota of their own.
- **A file it removed and still holds open, or one that never had a name.** Neither is counted against its disk limit
  (`O_TMPFILE` makes a file without a name).
- **Two copies of the box at work on the same folders.** One does not see what the other changes.

[docs/walls.md](docs/walls.md), section 1, says more about each.

## Run a program in the box

What follows is the smallest complete example: one program, one folder to read, one folder to write. It is a real file of this
repository, and a test runs it, so this page cannot show something the code does not do.

This is `box/example.mjs`, whole:

```js
// node box/example.mjs FOLDER COMMAND... - one command in the closed box: of your files it reads FOLDER/in/ and writes FOLDER/out/ only.
import { existsSync } from "node:fs";
import { runEntry } from "./box.mjs";

const [folder, ...command] = process.argv.slice(2);
const wrong = !command.length ? "usage: node box/example.mjs FOLDER COMMAND..." : existsSync(folder) ? null : `${folder}: no such folder`;
if (wrong) { console.error(wrong); process.exit(1); }
const run = runEntry(null, ["PATH"], [], { home: folder, runtime: ["/usr", "/bin", "/sbin", "/lib", "/lib64"] });
const result = await run({
  run: command,
  reads: ["in/"],
  outputs: ["out/"],
  limits: { memoryMb: 256, cpus: 1, processes: 32, diskMb: 50, printKb: 64 },
  wall: { room: "closed", lighterBecause: "gVisor, the stronger wall, is not installed here" },
}, { timeoutMs: 10_000 });
console.dir(result, { depth: 3 });   // code, or why it did not run (refused) or was ended (over, timedOut); notPlain: links and pipes it left
process.exitCode = result.refused || result.over ? 1 : result.code ?? 1;
```

On a computer set up as [INSTALL.md](INSTALL.md) says, in the folder of this repository, as an ordinary user:

```bash
# systemd hands your user a control group of its own, and the box makes each step's limits in it
run() { systemd-run --user --scope -p Delegate=yes --quiet -- node box/delegated.mjs "$@"; }
```

```bash
mkdir -p try/in && echo "one two three" > try/in/words
run node box/example.mjs try sh -c 'wc -w < in/words > out/count'
node box/result.mjs try/out count                # 3
run node box/example.mjs try cat /etc/passwd     # No such file or directory: the program does not see it
```

`reads`, `outputs` and `limits` are the declaration: what is not in it, the program does not get. It also reads the system's
own programs and libraries (`runtime`); `/etc` is not among them, so add it if your program needs it. A test types these commands
and holds this page to the file (`box/example.test.mjs`).

A Node.js installed with nvm lies in your home folder (`~/.nvm/versions/node/v…/bin/node`). The box shows a step no home
folder, so a step that starts `node` does not see it: `execvp node: No such file or directory`. To let a step run that node,
add the folder of that one version to `runtime`. Never add your home folder or the whole `.nvm` folder.

```js
const ownNode = dirname(dirname(realpathSync(process.execPath)));   // ~/.nvm/versions/node/v26.1.0; node:path, node:fs
const run = runEntry(null, ["PATH"], [], { home: folder, runtime: ["/usr", "/bin", "/sbin", "/lib", "/lib64", ownNode] });
```

The step can read everything in that folder, also the packages you installed for that version with `npm install -g`. The step
cannot write there, and sees nothing else of your home folder.

Read what a step left with `node box/result.mjs FOLDER NAME`, or with `readResult` from that file, and not with `cat`. It takes
a plain file only, follows no link in any part of the name, never waits, and reads at most 1 MB unless you name another size. The
step's result says what it left in its outputs that is neither a plain file nor a folder, under `notPlain`: how many there are
(`count`), and up to 32 of them by name, each with its kind and, for a link, where it points. The ones this step added come first;
the ones that were there before it are marked `old`. `more` says how many names are left out, and `unfinished` is there when
the look did not get through. A link can be an honest one, as in a git repository, so the step is not refused for it.

The first argument of `runEntry` is the evidence folder, and the example names none (`null`). The evidence is a folder of yours
for what steps leave behind: where you name one, `{evidence}/` in `reads` and `outputs` points into it, and the step finds its
path in the variable `OGYGIA_OUT`.

The third argument of `runEntry` (`[]` in the example) is a list of paths that no step may see, whatever it declares: a key beside
the code it reads, for example. Each path is absolute. A folder is covered by an empty folder, and a file by an empty file, where
it really lies: a path you name through a link is covered where the link leads. The step can neither read what is covered, nor
change it, nor move it away. A path that is not there when the step starts is not covered, and neither is a second name of the
same file (a hard link).

A step names its wall. One that names none asks for the strongest, `gvisor`. Where gVisor is not declared, or one of its files is
not the one you declared, that step does not run and says why; no lighter wall takes its place. That is why the example names
`closed` and gives a reason. With gVisor declared, take the `wall` line out and the same step runs behind gVisor.

## What the box does

The box does four things, and each has its reason.

- **It closes.** Why: what a program cannot reach, it cannot read, change or send away. No network but an empty loopback of its own; its own view of processes, IPC, host name and control groups;
  no capability, no new user namespace; a read-only root that holds only the runtime and the declared reads; writable only the
  declared outputs, a temp folder of its own, removed afterwards, and 64 MB of shared memory (`/dev/shm`), which count against
  its memory limit and are gone when it ends. Its `/dev` is its own and read-only. Of `/proc` it has its own processes and a short list that
  programs need; every other entry is covered and gives nothing. When the step ends, its programs are gone.
- **It limits.** Why: so that one program cannot use up the computer for everybody else. A control group for memory, processors and processes; the size of each file, held by the kernel; the words it
  prints; and the sum of what it writes. That sum is taken from outside, by a watcher in a thread of the step's own: it reads the
  free disk every 25 ms and adds up the step's files four times a second, and at once when the free disk fell. A step that is
  over its disk is ended. So the disk limit is not a hard bound: a step holds its `diskMb` plus what the computer takes until one
  look is done, and a faster disk takes more ([docs/walls.md](docs/walls.md), section 1). When a
  step is ended for its disk, or because the computer's disk ran low, the box removes of what that step added until less than
  half its limit is left: the largest files first, then folders. A file that was there before the step is never removed and
  never shortened, whatever name it has now: the box knows it by the file itself, not by its path. A new file at an old name is
  the step's own and counts in full. What the step added to a file that was there before stays, and the result says how much;
  it also says what could not be removed.
- **It filters system calls.** Why: a program gets everything from the kernel by asking for it, and a question that is refused
  cannot be misused. Calls to steer another program, change the view of the files, reach the kernel's keys, modules
  and clock, and large doors such as `bpf` and `io_uring` are refused with "not permitted", and the step goes on. Disk cannot be
  taken without being written: `fallocate` answers "not supported", as on a file system that cannot do it. A call newer than
  the newest one reviewed (`REVIEWED` in `box/calls.mjs`) answers "not known".
- **It refuses rather than guesses.** Why: a program that did not run has done no harm. Without limits, without a command or a time limit, with a list that is written as a text, with a folder that is not there, with a
  path that leads elsewhere, with a read that lies in one of its own outputs, or on a computer that lacks a part, the step does
  not run, and the box says why (`refused` in the result).

**With gVisor inside it** the box does the same, and the program's calls go to gVisor's kernel. gVisor gets a little more of your
kernel than a closed step does: six more calls and user namespaces of its own, each with its reason in `box/calls.mjs`
(`GVISOR_ASKS`). It needs no root and no `/dev/kvm`. It costs time and memory: [docs/walls.md](docs/walls.md), section 4, has what
we measured on one computer.

There is a third wall in the code, `open`: the whole computer, read-only, with its network. It keeps a program from writing files
itself and from little else.

**The tiny VM is not built.** It would give a step a kernel of its own. The box does not use one. What is here is a guide to
try one by hand ([docs/tiny-vm.md](docs/tiny-vm.md)) and one small program for that guide ([vm/](vm/README.md)): a launcher that
lets the VM's own program, Firecracker, open the files of its VM and no other file of the computer. The guide has been run
twice, on one computer, and not all of it. The tiny VM is an experiment and no wall of the box.

## Test Ogygia yourself

Why you should test Ogygia yourself: computers differ, and what held on ours may not hold on yours. First the doctor looks at what
your computer offers the box. Then the tests try the box on it.

You need Linux with cgroup v2, Node.js 18.15.0 or newer (GitHub runs the tests on 24 and on 18.15.0; a user ran them on 26,
see the known issues of 3.0.0 in [CHANGELOG.md](CHANGELOG.md)), bubblewrap 0.8.0 or newer, `prlimit` and `flock` (util-linux)
and `python3`. Node.js 18 gets no more security fixes from its makers, so take one that does: 24, or 22 for the 32-bit
programs of a Raspberry Pi, since nodejs.org has no build of 24 for 32-bit arm. The box knows x86_64 (tested), arm64 and
32-bit arm (never run there). It uses no package. [INSTALL.md](INSTALL.md) goes step by step, on a PC and on a Raspberry Pi 2.

No command, script or test of this repository calls `sudo`. The guides have a few commands for the computer's administrator, to
install packages and to give one user one right; they are marked.

```bash
node box/doctor.mjs         # what this computer offers the box, one line per part; it asks for no right
run node box/doctor.mjs     # the same with the control group handed over; exit 0: the box can close a step here
run env OGYGIA_TIER=2 node --test box/*.test.mjs     # every test of the box; a part that is missing makes them red
```

The tests of the wall `gvisor` run where gVisor is declared and are skipped with that reason elsewhere.

Without gVisor, the tests took about ten seconds here and up to 350 MB of memory, as far as we saw. They work on files and programs they make
themselves. While less than 5 GB of disk is free, the box ends every step; [INSTALL.md](INSTALL.md) says how to change that.

The programs the box starts itself (`bwrap`, `prlimit`, `sh`, `python3`, `flock`) come from `/usr/bin`, `/bin`, `/usr/sbin`
and `/sbin`. Where your system keeps them elsewhere, name the folders in `OGYGIA_PROGRAMS` (absolute, a colon between them);
no step may be able to write there.

## What GitHub runs

GitHub is the website that keeps this code. It can run the tests each time the code changes, so that a mistake is seen before
it reaches you.

On every pull request to `main` and every push to `main`, GitHub runs two things: the tests (`ci.yml`) and the CodeQL code
scan. On a push to `dev` only the tests run. The tests run twice each time, as two checks: `tests` on Node.js 24, and
`tests (Node.js 18.15.0)` on exactly the oldest Node.js the box takes. The tests begin with `box/doctor.mjs`: where it finds that the
box cannot close a step, only the tests that need no box run. A run with fewer passed tests than the floor in `ci.yml` is red,
and so is a skipped test that does not say why. Tests that do not end within ten minutes are red too: the step then shows which
programs still ran. No workflow fetches gVisor, so the tests of that wall do not run on GitHub. The tests of the tiny VM's
launcher (`vm/`) run there too, with a floor of their own: they need Landlock in the runner's kernel and start no VM. Two of
them need Firecracker itself, which no workflow fetches, so they are skipped there.
`release.yml` drafts a release from a signed tag `v*`, and a person publishes it. Every action in these two files is pinned to
one commit, and of their jobs only the release job may write.

The code scan is GitHub's own default setup of CodeQL. It reads the JavaScript of this repository and its workflow files and
looks for known kinds of mistakes. No file here describes it: it is turned on in the repository's settings, GitHub chooses its
version, and it writes what it finds into the repository's code scanning, which only the maintainers see.

## Before a release

A green run on GitHub does not show that a wall of the box was tested: GitHub's computer cannot build the box. So the walls
are tested by hand before every release, from 3.1.2 on:

- **Where:** on a computer that can build the box. It has bubblewrap and a control group handed over, and
  `run node box/doctor.mjs` ends with 0 there ("Test Ogygia yourself" above).
- **Which command:** `run env OGYGIA_TIER=2 node --test box/*.test.mjs`. With `OGYGIA_TIER=2` a missing part makes the tests
  red; they are not left out. Where gVisor is declared (`OGYGIA_GVISOR`), the tests of that wall run too.
- **Where the result goes:** into the entry of that version in [CHANGELOG.md](CHANGELOG.md), as one line: how many tests
  passed, failed and were skipped, on which computer, and with which Node.js version. A test here is red when a version has
  its date and not that line.

Between two releases nobody runs these tests as a rule: a change that breaks a wall can stay green on GitHub until then.

## Where Ogygia comes from

The box was part of a larger project, Iron-Flow; you need nothing of that project to use it.

## Licence

Apache License 2.0. The full text is in [LICENSE](LICENSE) and the notices are in [NOTICE](NOTICE).

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it privately, as [SECURITY.md](SECURITY.md) describes.

## Contributing

Open a pull request against `main`. `.github/CODEOWNERS` names who is asked to review it.
