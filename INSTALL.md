# Install and test the box

**Deutsch:** [docs/de/INSTALL.md](docs/de/INSTALL.md)

## In simple words

**What this page is.** It takes you step by step from a Linux computer to a box that runs there and is tested there.

**When you need it.** Once for each computer, before you run the first program in the box. And again whenever you want to
know whether the box still holds, for example after a large update of your system.

**Why it has these steps.**

- The box is built from parts of your own Linux. So the first step looks whether they are there, and a program called the
  doctor says which one is missing, by name. That is better than a box that fails later without a reason.
- Computers differ. So you run the tests yourself: they show whether the walls hold on your computer, not only on ours.
- A mistake made as the computer's administrator (root) can damage the whole computer. So nearly everything here runs as an
  ordinary user, and the few lines for the administrator are marked.

Words such as control group and kernel are explained in [docs/words.md](docs/words.md).

Two guides: on a PC, and on a Raspberry Pi 2. The box is what `box/` holds; the tiny VM is not built
([docs/tiny-vm.md](docs/tiny-vm.md) is a guide to try one by hand).

**What of this was tried.** The doctor, the tests and the example ran on x86_64 (Ubuntu 24.04, Linux 6.8, Node.js
24, bubblewrap 0.9.0, 2026-12-25), in a container whose user already had a control group. So the `systemd-run` line below,
which gets you one, has **not** been run by us, and neither has any line on a Raspberry Pi. The part about
gVisor was run whole on 2026-12-28, in such a container too (x86_64, Ubuntu 24.04, Linux 6.8, ext4, Node.js 24.22.2): the
download of `release-20261214.0`, its check with `sha512sum -c`, the list of its files, the doctor's gVisor line and the tests of
`box/gvisor.test.mjs`: 18 of 18 passed for the commit eef3cc6, none skipped. The part for Ubuntu 22.04 has not been run whole on
an installed Ubuntu 22.04. A user saw there the doctor's two NO lines, meson finding libcap, and `box/delegated.mjs` stopping
with "the group offers no cpu", so the systemd setting of its step 6 is needed there. That user then ran the tests of the box
there twice, for the commit 9a0e018, with a bubblewrap 0.13.1 of their own build and a Node.js 26 from nvm. The box closes
steps there. Five tests failed both times and are repaired in 3.0.0. Three more were red in the first run only, and their cause
is not known: that part has the numbers, and issue #32 collects what people see. On 2026-12-29 we ran its build in a
container of Ubuntu 22.04, and the doctor and all tests of the box, for the commit cc25656, with the bubblewrap 0.13.1 built
there, on Ubuntu 24.04: of 172 tests 171 passed and one was skipped. Not confirmed on an installed Ubuntu 22.04: the doctor's
`exit=0`, and a run of the tests with the repairs. On 2026-12-29 the doctor and all tests also ran once on the oldest Node.js
the box takes, 18.15.0 (its build from nodejs.org, checked against that release's `SHASUMS256.txt`; x86_64, Ubuntu 24.04, Linux
6.8, bubblewrap 0.9.0, gVisor declared, `OGYGIA_TIER=2`), with the repair of #14 in 3.0.1: the doctor ended with 0, and of 181
tests 179 passed, none failed and 2 were skipped (the example's test of node, because that node lay in a home folder, and the
test that needs the header of 32-bit arm). Before 3.0.1 one test was red there and three looked at less than on a newer
Node.js (#14). GitHub runs the tests on Node.js 24 and, as a check of its own, on exactly 18.15.0; its runner has no
bubblewrap, so there only the tests run that need no box. If a line does not do what it says, please open an issue.

**About root.** No command, script, test or workflow of this repository calls `sudo`. Installing packages needs the computer's
administrator; those lines are marked "as root". Run everything else as an ordinary user, never as root.

## On a PC (x86_64)

### What you need

These six lines only look; they change nothing. Each prints what your computer has, and the comment says what the box needs.

```bash
uname -m                                      # x86_64
stat -fc %T /sys/fs/cgroup                    # cgroup2fs
node --version                                # v18.15.0 or newer; the tests ran on 18.15.0, 24 and 26
bwrap --version                               # 0.8.0 or newer
git --version
df -h "${TMPDIR:-/tmp}"                       # more than 5 GB free: with less the box ends every step
```

A smaller disk, or a small `/tmp` in memory: part 3 of the Raspberry Pi guide says how to name another folder (`TMPDIR`) and
another floor (`OGYGIA_LEAVE_FREE`).

What is missing, on Debian or Ubuntu, as root: `apt install bubblewrap util-linux python3 git nodejs`. If that Node.js is
older than 18.15.0, take a build from nodejs.org and check it against that release's `SHASUMS256.txt`. Node.js 18 gets no more
security fixes from its makers: its support ended on 2025-04-30. The box runs on 18.15.0 and its tests pass there, but we
recommend a version that still gets fixes. Take 24, on which GitHub runs the tests; its makers name 2028-04-30 as its end
([their list of releases](https://nodejs.org/en/about/previous-releases)). On Ubuntu 22.04 that
bubblewrap is too old (0.6.1), and so is that Node.js (12): [On Ubuntu 22.04 (jammy)](#on-ubuntu-2204-jammy) says how to get a
newer bubblewrap.

**Ubuntu may stop you here.** `cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns` prints `1` where the system
restricts user namespaces, which bubblewrap needs, to programs whose AppArmor profile allows them. If no profile does so for
`bwrap`, the doctor's `a closed step` line says NO, and the box does not run until your administrator gives it one. That
loosens a protection of the whole computer, and we have not tried it, so this guide gives no recipe. On the computer we tested
on, that restriction is off.

### The code, the doctor, the example

Now you fetch the code and ask the doctor. The doctor comes first because it finds a missing part in a second, with its name.

```bash
git clone https://github.com/dapp-it/ironflow-ogygia.git && cd ironflow-ogygia
node box/doctor.mjs; echo "exit=$?"
```

The doctor asks for no right and closes one harmless step. Here it usually ends with `exit=1`, because its `the box's group`
line says NO: your user has no control group to make limits in. systemd hands you one for one command at a time:

```bash
run() { systemd-run --user --scope -p Delegate=yes --quiet -- node box/delegated.mjs "$@"; }
run node box/doctor.mjs; echo "exit=$?"
```

This needs a real login of your user (a desktop, a console or ssh, not `su`). Go on when the last line is `the box can close a
step here` and `exit=0`. A line with `NO` names what is missing. A line with `--` is information only.

Then try the example of the [README](README.md#run-a-program-in-the-box), in the same terminal.

### The tests

The tests try the walls one by one: each does something a program in the box must not be able to do, and checks that it
fails. They show it for your computer.

They took about ten seconds here and up to 350 MB of memory, as far as we saw; the ones of gVisor, where you declare it, about 15
seconds more.

```bash
run env OGYGIA_TIER=2 node --test box/*.test.mjs; echo "exit=$?"
```

**Good:** `exit=0` and `fail 0`. A few tests may be skipped, each with its reason (a kernel header that is not installed, or gVisor
that is not declared).
`docs/walls.md`, section 3, says which test shows what.

### gVisor, the stronger wall

This part is a choice. Do it when the closed box alone is not enough for you: with gVisor the program no longer talks to your
kernel directly. It costs time and memory, and you must fetch and trust another project's program.

Without this part the box has the wall `closed`, and a step that asks for `gvisor` does not run. gVisor is made by other people,
under the Apache License 2.0. Nothing here downloads it for you: fetching it, and trusting its makers, is your own act.

1. Its makers name their releases and the checksum beside each on
   [their installation page](https://gvisor.dev/docs/user_guide/install/), for x86_64 and for ARM's 64-bit processors. Download one
   release for your processor and check it with `sha512sum -c` before you unpack it. We ran `release-20261214.0` for x86_64
   (`gvisor.tar.zstd`) and no other release. An older one may lay its files out differently, and nobody tried that here.
2. Unpack it into a folder of your own that no step may write and nobody else can change. You need the program `runsc` and the
   folder `gvisor-bin` beside it. Do not run `runsc install`, and do not give it root: the box starts it as your user.
3. Write down which files they are, by checksum and full path, and name that list:

```bash
cd /path/to/your/gvisor                                       # the folder that holds runsc
sha256sum "$(pwd -P)"/runsc "$(pwd -P)"/gvisor-bin/* > gvisor.sha256
export OGYGIA_GVISOR="$(pwd -P)/gvisor.sha256"
```

Back in the folder of this repository:

```bash
run node box/doctor.mjs                                       # its gVisor line: ok
run env OGYGIA_TIER=2 node --test box/gvisor.test.mjs         # the tests of this wall; none skipped
```

The box checks each file against your list before every part of a step. A file that is missing, is another one or is reached through
a link stops the step, and so does a program in `gvisor-bin` that is not on the list. After an update of gVisor, write the list
again. The list says that the files are the ones you checked, not that they are good.

If the doctor's gVisor line says NO, its reason stands beside it. gVisor attaches to its own processes with `ptrace`: a system that
forbids that to everybody (`kernel.yama.ptrace_scope` set to 3) should stop it; we did not try one.

A step behind gVisor needs more room than a closed one: its memory limit holds gVisor too, about 16 MB here.

### On Ubuntu 22.04 (jammy)

On Ubuntu 22.04 the doctor stops at its `bubblewrap` line:

```
NO  bubblewrap       0.6.1 at /usr/bin/bwrap; the box needs 0.8.0 or newer (--disable-userns)
```

This part gets you past that line. bubblewrap is made by other people, under its own licence. Nothing here downloads it for
you: fetching it, and trusting its makers, is your own act.

**What of this part was tried.** On an installed Ubuntu 22.04, a user saw three things: that NO line; meson finding libcap
(step 4); and, without the setting of step 6, `box/delegated.mjs` stopping with the message that step 6 quotes, and `exit=1`.
So step 6 is needed there. That user then ran the tests of the box there twice (Linux 5.15, ext4), for the commit 9a0e018, with
a bubblewrap 0.13.1 of their own build named in `OGYGIA_PROGRAMS` and a Node.js 26 from nvm: 174 tests each time. First run:
142 passed, 8 failed, 24 skipped. Second run: 145 passed, 5 failed, 24 skipped. The tests that need the box ran, so the box
closes steps there. The five that failed both times are repaired in 3.0.0, and none of the five was red because a wall failed:
a count of system calls that the headers of Linux 5.15 do not reach, `OGYGIA_PROGRAMS` lost on the way to a child, twice a
`node` in the home folder, which no step sees, and a link made again within one tick of the clock that was called `old`. Three
tests were red in the first run only: "the example's program cannot change what it reads", "a link the example's program leaves
as its result", and "a step that reserves many files, each just under its limit". They passed in the second run and in five
more runs of `box/example.test.mjs` and `box/room.test.mjs`. The output of the first run was not kept, so the cause is not
known. If you see one of them red, please add its output, your kernel and your file system to issue #32. Not confirmed there
yet: the doctor's `exit=0`, and a run of the tests with the repairs. On 2026-12-29 we ran steps 2 and 3 in a container of
Ubuntu 22.04, and they gave `bubblewrap 0.13.1`. With that program we ran the doctor and all tests of the box on Ubuntu 24.04
(x86_64, Linux 6.8): the doctor ended with `exit=0`, and of 172 tests 171 passed and one was skipped. A container is not an
installed system: it has no systemd and no login of a user, so steps 6 and 7 did not run there. If a line does not do what it
says, please open an issue.

1. **Why.** The package `bubblewrap` of Ubuntu 22.04 is version 0.6.1, and an update does not change that: its updates are
   0.6.1 too. The box needs 0.8.0 or newer. Leave the system's bubblewrap alone: other programs may use it. Build a newer one
   into a folder of your own.

2. **As root, once:** the tools to build with. Run this in a root shell, then `exit` back.

```bash
apt install meson ninja-build gcc pkg-config libcap-dev xz-utils curl
```

3. **As an ordinary user:** fetch the release and check it.

```bash
mkdir -p ~/src && cd ~/src
curl -fLO https://github.com/containers/bubblewrap/releases/download/v0.13.1/bubblewrap-0.13.1.tar.xz
echo "0e85c8702248b8dd64144f594147553650cdd0e4c951690345faace79c217c4d  bubblewrap-0.13.1.tar.xz" | sha256sum -c
```

Go on only when the last line says `bubblewrap-0.13.1.tar.xz: OK`. The checksum is the one GitHub shows beside this file on the
page of the release (read on 2026-12-29). Then build the program into the folder `~/bubblewrap`:

```bash
tar xf bubblewrap-0.13.1.tar.xz && cd bubblewrap-0.13.1
meson setup _build --prefix="$HOME/bubblewrap" && meson compile -C _build && meson install -C _build
"$HOME/bubblewrap/bin/bwrap" --version        # bubblewrap 0.13.1
```

4. **What meson prints.** The line that matters is `Run-time dependency libcap found: YES`. `Did not find CMake 'cmake'` and
   `Found CMake: NO` are harmless: CMake is only another way to look for libraries. In the container, meson also said `NO` for
   libselinux, xsltproc and bash-completion; bubblewrap was built without them.

5. **Tell the box where the new one is,** in every new terminal:

```bash
export OGYGIA_PROGRAMS="$HOME/bubblewrap/bin:/usr/bin:/bin:/usr/sbin:/sbin"
```

The box starts its own programs from these folders, and takes each from the first folder that has it. No step may be able to
write to any of them, as the README says: never name `~/bubblewrap`, or a folder that holds it, as an output of a step. This
copy gets no updates from `apt`. So watch for new releases of bubblewrap yourself, and build again when one comes, with its
own name and checksum in step 3.

6. **As root, once:** let systemd hand your user the processor's limits too. systemd 249, which Ubuntu 22.04 ships, hands a
   user's own services only memory and pids (`Delegate=pids memory` in its `user@.service`). The box's limits need cpu too.
   Without this step, `box/delegated.mjs` stops with `exit=1`, and its message begins:

```
the group offers no cpu (cgroup.controllers: memory pids)
```

Run this in a root shell, then `exit` back:

```bash
mkdir -p /etc/systemd/system/user@.service.d
printf '[Service]\nDelegate=cpu memory pids\n' > /etc/systemd/system/user@.service.d/delegate.conf
systemctl daemon-reload
```

Then restart the computer. This is a setting for the whole computer: every user on it can then set CPU limits for their own
programs. To undo it, as root: delete that file, run `systemctl daemon-reload` and restart the computer.

7. **Ask the doctor,** as the guide says above: `run node box/doctor.mjs; echo "exit=$?"`. Its `bubblewrap` line now names
   0.13.1 in your folder.

**If your Node.js comes from nvm.** The Node.js of Ubuntu 22.04 is too old, so you may have installed a newer one with nvm. That
one lies in your home folder (`~/.nvm/versions/node/v…`). The doctor and the box run with it as with any other. But the box
shows a step no home folder, so a step of yours that starts `node` does not see it. Add the folder of that one version to
`runtime`, as the [README](README.md#run-a-program-in-the-box) shows below its example. Never add your home folder or the whole
`.nvm` folder. The test of the box that starts `node` in a step does the same for its own step. One test is left out there:
the one that runs `node` through `box/example.mjs`, which stays as the README shows it. Its reason is "no node lies in the
folders box/example.mjs shows a step".

To take your bubblewrap away again, delete `~/bubblewrap` and what step 3 left in `~/src`, and no longer set `OGYGIA_PROGRAMS`.

### Take Ogygia away again

The box installs nothing itself, so taking it away is deleting up to three folders.

Delete the folder of gVisor if you fetched it, the folder of the repository, and `~/.local/state/ogygia/`, where the box notes how
much disk its running steps claim.
As root, `apt remove bubblewrap` if nothing else uses it.

## On a Raspberry Pi 2: a draft nobody has tried

A Raspberry Pi is a small, cheap computer with another kind of processor (ARM). This part is for whoever wants to be the first
to try the box on one. It is a plan, not a proven way: read every line before you type it.

These six parts were written from documents and from the x86_64 run. The first run on a Pi will be the first on any ARM computer.

### 1. Which Pi 2, which system

```bash
cat /proc/device-tree/model; echo     # Raspberry Pi 2 Model B Rev 1.1, or Rev 1.2
uname -m                              # armv7l: a 32-bit kernel; aarch64: a 64-bit kernel
dpkg --print-architecture             # armhf: 32-bit programs; arm64: 64-bit programs
```

| Pi 2 | Chip | Raspberry Pi OS | What the box uses |
|---|---|---|---|
| v1.1 | BCM2836, Cortex-A7, 32-bit only | 32-bit (armhf) | its list of 32-bit arm calls (EABI) |
| v1.2 | BCM2837, Cortex-A53, can run 64-bit | 32-bit (armhf) or 64-bit (arm64) | 32-bit programs: the arm list, also on a 64-bit kernel; 64-bit programs: the arm64 list |

Whether Raspberry Pi OS 64-bit supports the Pi 2 v1.2 was not checked here; the table says what the box does on each. The
doctor (part 4) names the processor it finds and the list it takes. The box knows three processors: x86_64, arm64 and
32-bit arm. On any other it refuses every closed step, and the doctor says so.

### 2. The root steps (once, by hand)

Run these in a root shell, then `exit` back.

```bash
apt update
apt install bubblewrap util-linux python3     # bwrap, prlimit, flock; python3 is usually there already
bwrap --version                               # 0.8.0 or newer: the box needs --disable-userns
adduser sandboxworker                         # the one user that runs the box; in no extra group
```

Debian's changelog of bubblewrap uploads 0.8.0-2 for "the Debian 12 release lifetime" with its new `--disable-userns`;
which version Raspberry Pi OS brings was not checked here. An older one cannot close a step, and the doctor says so.

**Only if the doctor's `cgroup v2` line says the tree offers no memory** (it also says when the kernel's command line turns
memory off with `cgroup_disable=memory`; whether yours does was not checked here): add ` cgroup_enable=memory` to the end of
the one line of `/boot/firmware/cmdline.txt` (older systems: `/boot/cmdline.txt`), keep it one line, and reboot. If the line
still says no memory after the reboot, open an issue with the doctor's output and `cat /proc/cmdline`. This guide changes
nothing else: no sysctl, no AppArmor profile, no group.

**Only if the doctor's `swap` line says NO.** The box gives each step no swap through its group's `memory.swap.max`. A
kernel without swap accounting has no such file; there `memory.max` alone holds a step only while no swap is active, so
with active swap the box refuses every step and the line says why. One of two ways out:

- Turn swap off. `swapoff -a` turns off every swap that `/proc/swaps` lists, until the next boot (util-linux's
  `swapon(8)`); `swapon --show` then lists none. Raspberry Pi OS makes its swap file with the `dphys-swapfile` service,
  which turns it on again at boot: `dphys-swapfile swapoff` and `systemctl disable dphys-swapfile` should keep it off
  (not verified here: neither the service nor its commands were run on a Pi).
- Boot a kernel with swap accounting: then each step's group has `memory.swap.max`, and the doctor's line says `the
  kernel bounds a step's swap`. Whether the Raspberry Pi kernel accounts swap, and how to turn it on if it does not, was
  not checked here.

With no swap active and no `memory.swap.max`, the line says `ok` and `memory.max alone holds a step`.

To undo all of it: `deluser --remove-home sandboxworker`, take `cgroup_enable=memory` out of `cmdline.txt` again, and
`apt remove bubblewrap` if nothing else uses it; `systemctl enable dphys-swapfile` and `dphys-swapfile swapon` if you
turned swap off.

### 3. Node.js and the code (as `sandboxworker`)

Log in as `sandboxworker` over ssh or at the console. Not with `su`: `su` starts no systemd of the user, and part 4 needs
it to hand the box a cgroup group of its own.

**Node.js 18.15.0 or newer.** That is the oldest node the box's code can run on (`fs.statfsSync`, the newest of node's own
functions it calls); GitHub runs our tests on node 24 and on 18.15.0, and a user ran them on 26 (the part for Ubuntu 22.04
says with what result). Node.js 18 gets no more security fixes from its makers (since 2025-04-30), so we recommend a version
that does. Which one depends on your programs (`dpkg --print-architecture` above says which you have):

- 32-bit programs (armhf, the build `linux-armv7l`): take 22. nodejs.org has no `linux-armv7l` build of 24, and none of 26.
  Its newest 22 has one, and Node.js 22 gets fixes until 2027-04-30.
- 64-bit programs (arm64, the build `linux-arm64`): take 24. It gets fixes until 2028-04-30.

We looked on nodejs.org on 2026-12-29; the newest releases then were 22.24.0, 24.24.0 and 26.15.1. On Node.js 22 our tests ran
once, on x86_64 and not on a Raspberry Pi: on 2026-12-29, for the commit 061bc77, with 22.24.0 (its build from nodejs.org,
checked against that release's `SHASUMS256.txt`), `OGYGIA_TIER=2` and gVisor declared. The doctor ended with 0, and of 188
tests 186 passed, none failed and 2 were skipped (the example's test of node, because that node lay in a folder the example
shows no step, and the test that needs the header of 32-bit arm). GitHub does not run the tests on 22.

`node --version` says which you have. Two ways to get one, both checked before they run; never pipe a downloaded script into a
shell:

- Raspberry Pi OS's own package, signed by its archive: as root, `apt install nodejs`. Which version it brings was not
  checked here: if `node --version` says less than 18.15.0, take the second way.
- Node.js's own build for your processor (`linux-armv7l` for 32-bit programs, `linux-arm64` for 64-bit ones) from
  nodejs.org, with that release's `SHASUMS256.txt`: `sha256sum -c --ignore-missing SHASUMS256.txt` must say `OK` before you
  unpack it into your home and put its `bin/` first on your `PATH`. For 32-bit arm that is a release of 22: on 2026-12-29 no
  release of 24 or 26 had a `linux-armv7l` build, and every release of 22 had one. A release's download folder lists the
  builds it has.

**The code:** a clone, `git clone https://github.com/dapp-it/ironflow-ogygia.git` (as root, `apt install git` if it is
missing). No release has been published yet. Once there is one, its `ironflow-ogygia-<version>.tar.gz` and `SHA256SUMS` from the
repository's Releases page do as well:

```bash
sha256sum -c SHA256SUMS                       # ironflow-ogygia-<version>.tar.gz: OK
tar -tzf ironflow-ogygia-*.tar.gz | head      # ironflow-ogygia-<version>/... only
tar -xzf ironflow-ogygia-*.tar.gz && cd ironflow-ogygia-*/
```

Every command below is typed in the folder of the code (after a clone, `cd ironflow-ogygia`).

**The disk.** The box ends every step while less than its floor is free where it makes its temp folders (`box/room.mjs`). The
floor is 5 GB unless you declare another in `OGYGIA_LEAVE_FREE`, in bytes, at least 1073741824 (1 GiB; a step may write all of
its own disk, and for a moment more, before the box has looked: docs/walls.md, section 1, says why). A value that is
no such number refuses every step, by name; a step whose own disk
is more than half the floor is refused too, and so is one whose disk, with the disk of the steps every box of this user on
this computer runs at that moment (two workers on one Pi count each other's), is more than half the least floor of them, since
each of them may write all of its own at once. The boxes keep these claims in `~/.local/state/ogygia/` (or
`$XDG_STATE_HOME/ogygia/`), a folder only this user may open, under a lock of `flock`; a box that ended leaves nothing there
that counts. Part 4's `disk` line prints the free disk against the floor.

On a small SD card, declare what your system should keep, for the whole session; the least the box takes:

```bash
export OGYGIA_LEAVE_FREE=1073741824           # bytes; 1 GiB is the least, your system may need more
```

How large the floor must be for your steps: add up the `diskMb` of all steps that run at once, in every box of this user on
this computer. That sum may be at most half the floor. So the floor is at least twice that sum, in bytes (1 MB is 1048576
bytes):

- 1073741824 (1 GiB): steps of 512 MB together, for example one of 500 MB, or two of 256 MB. A second step of 500 MB beside
  the first is refused.
- 2147483648 (2 GiB): steps of 1024 MB together, for example two of 500 MB.

The README's example (`diskMb: 50`) fits under 1 GiB. A step that does not fit is refused before it starts, and the refusal
names the floor and the sum. With the floor of 1 GiB the box's tests pass on our x86_64 computer.

If `/tmp` is a small tmpfs (the `disk` line says), name a folder on the SD card as well; a path through a link is fine, the box
makes its folders where they really lie: `mkdir -p ~/tmp && export TMPDIR=~/tmp`.

### 4. The doctor

```bash
node box/doctor.mjs; echo "exit=$?"
```

Run so, it judges `/sys/fs/cgroup`, which an ordinary user may not write: its `the box's group` line says NO and names the
way out, which is this. systemd hands the scope a group of its own, and `box/delegated.mjs` moves into a leaf of it, hands
memory, pids and cpu to the group's children and names the group for the box (`OGYGIA_CGROUP`):

```bash
run() { systemd-run --user --scope -p Delegate=yes --quiet -- node box/delegated.mjs "$@"; }
run node box/doctor.mjs; echo "exit=$?"
```

**Green:** each line starts with `ok` or `--`; the last line is `the box can close a step here`; `exit=0`. A line with
`--` is said only and decides nothing (AppArmor, Landlock, `/dev/kvm`, the memory). A line with `NO` names what is missing
and where it comes from; the box cannot close a step until it is there.

### 5. The tests

On our x86_64 computer they took up to 350 MB of memory, as far as we saw; a Pi 2 has 1 GB, and nobody has tried it there. Close
what else runs, and use a Pi with nothing on it you need: if memory runs out, the system ends a program.

In the same session (the `run` of part 4, and `TMPDIR` and `OGYGIA_LEAVE_FREE` if you set them). `OGYGIA_TIER=2` runs every
test of the box itself: a part that is missing makes them red here, never skipped.

```bash
run env OGYGIA_TIER=2 node --test --test-reporter=tap box/*.test.mjs > tests.tap; echo "exit=$?"
grep -E '^# (tests|pass|fail|skipped) ' tests.tap
grep -hoE '# SKIP .*' tests.tap | sort | uniq -c
```

**Good:** `exit=0`, `# fail 0`, and every skip names its reason. Skips to expect on a Pi: `gVisor: no runtime of it is declared here`, `x86_64's doors; this processor is
arm` (or `arm64`), and the call tests whose kernel header is not installed (`no source of ...`, `the header of 32-bit arm
...`; as root, `apt install linux-libc-dev` should put in the header of your system's own processor, and the test against it
runs then; not checked on a Pi).

### 6. What to send back

```bash
{ cat /proc/device-tree/model; echo; uname -mr; dpkg --print-architecture; grep -E '^(PRETTY_NAME|VERSION_CODENAME)=' /etc/os-release
  node --version; bwrap --version; free -m | head -2; df -h "${TMPDIR:-/tmp}" | tail -1; cat /proc/swaps
  echo "OGYGIA_LEAVE_FREE=${OGYGIA_LEAVE_FREE-unset}"; } > pi.txt
run node box/doctor.mjs >> pi.txt; echo "doctor exit=$?" >> pi.txt
grep -E '^# (tests|pass|fail|skipped) ' tests.tap >> pi.txt
grep -hoE '# SKIP .*' tests.tap | sort | uniq -c >> pi.txt
grep -h -A 30 '^not ok' tests.tap >> pi.txt     # nothing when no test failed
```

Read `pi.txt`, then open an issue in this repository with it. An issue is public. The file holds the Pi's model, kernel,
system, versions, memory, swap and disk, the floor you declared, the doctor's lines, the counts and any failed test, which
can name folders of the Pi. If you found a way out of the box, do not open an issue: report it as [SECURITY.md](SECURITY.md)
says.

### What only the Pi run can prove

- whether each processor's list of calls holds on a real ARM kernel: the numbers were taken from local sources (Go's tables
  and kernel headers) and checked with a filter interpreter on x86_64, never by an ARM kernel;
- whether seccomp on the Raspberry Pi kernel offers `kill_process`, `errno` and `allow`, and whether bubblewrap there loads the
  filter;
- whether the memory controller needs `cgroup_enable=memory`, and whether that kernel has `memory.swap.max`, which the box
  sets to 0 for each step (the doctor's `swap` line says which of its three cases holds);
- whether systemd's user instance there delegates memory, pids and cpu to `systemd-run --user --scope -p Delegate=yes`;
- whether the tests, several files of them at once, fit into 1 GB;
- which Node.js and bubblewrap versions Raspberry Pi OS brings.
