# ironflow-ogygia

<!-- With codeql.yml in the repository, once code scanning is available to it:
[![codeql](https://github.com/dapp-it/ironflow-ogygia/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/dapp-it/ironflow-ogygia/actions/workflows/codeql.yml)
-->

This runs a program you do not trust, on Linux, without giving it the rest of your computer: a tool from the internet, a
package, code a model wrote. The program gets the files you name, one folder to write to, no network, and limits on memory,
processors, processes, disk and printed words.

Two walls are built. `closed` is a box made with bubblewrap, control groups and a system call filter of its own. `gvisor` is
the same box with [gVisor](https://gvisor.dev) running inside it, so the program talks to gVisor's kernel instead of yours. gVisor
is other people's work and not part of this repository: you fetch it yourself ([INSTALL.md](INSTALL.md#gvisor-the-stronger-wall)).
[docs/walls.md](docs/walls.md) says what it is meant to hold, where it ends, which test in this repository shows it, and what no
test here shows. You can run those tests yourself. We also test the box with attacks of our own; these are not published, and no
independent expert has tested the box yet. Nothing here has run on ARM, so not on a Raspberry Pi either.

The "tests" badge may be green although no wall was tested: where GitHub's computer cannot build the box, the tests that need
it are left out. The run's summary says which it was. Your own computer is the place to test it (below).

## What it does not protect against

- **A hole in the Linux kernel.** Behind `closed` the program runs on your kernel; the filter refuses calls it does not need, and
  the rest stay open. Behind `gvisor` it would take a hole in gVisor and then one in your kernel. A tiny virtual machine is planned
  and not built.
- **A weakness of the processor.** Neither wall closes that.
- **What you hand it yourself.** It can read every file in the folders you let it read. If a service listens on a socket in one
  of them, Docker's for example, the program can talk to that service, network or not.
- **What it writes.** The files it leaves are a stranger's files: look before you run or open one.
- **A look at the computer.** It sees the path of its own folder and what kind of processor it runs on and, behind `closed`, the
  computer's name and its kernel.
- **A file it removed and still holds open.** That one is not counted against its disk limit.
- **Two copies of the box at work on the same folders.** One does not see what the other changes.

[docs/walls.md](docs/walls.md), section 1, says more about each.

## Run a program in the box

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
console.log(result);   // code, or why it did not run (refused) or was ended (over, timedOut)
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
cat try/out/count                                # 3
run node box/example.mjs try cat /etc/passwd     # No such file or directory: the program does not see it
```

`reads`, `outputs` and `limits` are the declaration: what is not in it, the program does not get. It also reads the system's
own programs and libraries (`runtime`); `/etc` is not among them, so add it if your program needs it. A test types these commands
and holds this page to the file (`box/example.test.mjs`).

A step names its wall. One that names none asks for the strongest, `gvisor`. Where gVisor is not declared, or one of its files is
not the one you declared, that step does not run and says why; no lighter wall takes its place. That is why the example names
`closed` and gives a reason. With gVisor declared, take the `wall` line out and the same step runs behind gVisor.

## What the box does

- **It closes.** No network but an empty loopback of its own; its own view of processes, IPC, host name and control groups;
  no capability, no new user namespace; a read-only root that holds only the runtime and the declared reads; writable only the
  declared outputs and a temp folder of its own, removed afterwards. When the step ends, its programs are gone.
- **It limits.** A control group for memory, processors and processes; the size of each file, held by the kernel; the sum of
  what it writes, looked at four times a second, so a step can be past its limit for a moment before it is ended; the words it
  prints.
- **It filters system calls.** Calls to steer another program, change the view of the files, reach the kernel's keys, modules
  and clock, and large doors such as `bpf` and `io_uring` are refused with "not permitted", and the step goes on. A call newer
  than the newest one reviewed (`REVIEWED` in `box/calls.mjs`) answers "not known".
- **It refuses rather than guesses.** Without limits, with a path that leads elsewhere, or on a computer that lacks a part, the
  step does not run, and the box says why.

**With gVisor inside it** the box does the same, and the program's calls go to gVisor's kernel. gVisor gets a little more of your
kernel than a closed step does: six more calls and user namespaces of its own, each with its reason in `box/calls.mjs`
(`GVISOR_ASKS`). It needs no root and no `/dev/kvm`. It costs time and memory: [docs/walls.md](docs/walls.md), section 4, has what
we measured on one computer.

There is a third wall in the code, `open`: the whole computer, read-only, with its network. It keeps a program from writing files
itself and from little else.

**The tiny VM is planned.** It would give a step a kernel of its own. There is no code for it here, only a guide to try one by
hand ([docs/tiny-vm.md](docs/tiny-vm.md)), and that guide has not been run from start to end.

## Test it yourself

You need Linux with cgroup v2, Node.js 18.15.0 or newer (the tests ran on 24 only), bubblewrap 0.8.0 or newer, `prlimit` and
`flock` (util-linux) and `python3`. The box knows x86_64 (tested), arm64 and 32-bit arm (never run there). It uses no
package. [INSTALL.md](INSTALL.md) goes step by step, on a PC and on a Raspberry Pi 2.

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

On every pull request and every push to `main`: the tests (`ci.yml`), the scans for secrets and for other people's texts
(`scans.yml`), and a check that no code here holds a switch to turn off the protection of human dignity (`dignity.yml`). The
tests begin with `box/doctor.mjs`: where it finds that the box cannot close a step, only the tests that need no box run. A run
with fewer passed tests than the floor in `ci.yml` is red, and so is a skipped test that does not say why. No workflow fetches gVisor, so the tests of that wall do not run on GitHub. `release.yml`
drafts a release from a signed tag `v*`, and a person publishes it. Every action is pinned to one commit, and only the release
job may write.

## Where it comes from

The box was part of a larger project, Iron-Flow; you need nothing of that project to use it.

## Licence

Apache License 2.0. The full text is in [LICENSE](LICENSE) and the notices are in [NOTICE](NOTICE).

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it privately, as [SECURITY.md](SECURITY.md) describes.

## Contributing

Open a pull request against `main`. `.github/CODEOWNERS` names who is asked to review it.
