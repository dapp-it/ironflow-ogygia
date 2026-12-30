# Changelog

**Deutsch:** [docs/de/CHANGELOG.md](docs/de/CHANGELOG.md)

What this page is: the list of what changed from one version to the next, so that you can see what a newer version gives you
and what it takes away, before you take it.

Every version of this repository, newest first. A release is a signed tag `v<version>` in this repository. The first release
is 3.1.1, published on 2026-12-30. The versions before it have no tag here; the oldest of them were made before this
repository was public. From 3.1.2 on, the entry of each release has one line that begins with "The walls, tested by hand
before this release": the rule is in [README.md](README.md), "Before a release".

## 3.1.2 (not yet on main)

This version corrects texts and writes down two rules. The box in `box/` and the launcher `vm/confine.py` did not change.
Of the known issues of 3.0.1 below, #32 still stands; #34 is closed, as the last point here says.

Why 3.1.2: texts are corrected and tests hold them to that; there is nothing new to use.

- Corrected: four texts still said that no release has been published: this page, `INSTALL.md`, `SECURITY.md` and
  `docs/words.md`, each with its German page. There is one now. The owner pushed the signed tag `v3.1.1` on 2026-12-30,
  `release.yml` ran for the first time and ended well, GitHub verified the tag's signature, and the draft held
  `ironflow-ogygia-3.1.1.tar.gz` and `SHA256SUMS`; the owner published it. The texts now name 3.1.1 as the first release.
  The tarball of 3.1.1 itself still holds the old sentence (#2).
- `SECURITY.md` says plainly which release gets security fixes: only the latest. Older releases get none; whoever uses an
  older one updates to the latest.
- New rule, in `README.md`, "Before a release": the tests that need the walls of the box are run by hand before every
  release, on a computer that has bubblewrap and a control group, with
  `run env OGYGIA_TIER=2 node --test box/*.test.mjs`. The result goes into the entry of that version on this page, as one
  line: passed, failed and skipped, the computer and the Node.js version. GitHub's own runs still test no wall, and between
  two releases a change that breaks a wall can stay green there (#27).
- Tests: two more tests in `box/example.test.mjs` hold these pages, in both languages, to all of this: none may say that
  there is no release, the changelog names the first one, `SECURITY.md` says which release gets fixes, the README names the
  command, and a version of this page that has its date and not the line with the walls' result is red. Each was red
  before its text was there.
- Issue #34 is closed, and its cause was not found. On 2026-12-29 the check on Node.js 18.15.0 did not end once on GitHub.
  Every run of that check since then has ended, 22 of them when this was written. On 2026-12-30 the tests ran 50 times in
  a row on Node.js 18.15.0 on our computer (x86_64, Linux 6.8), each time twice: all tests with gVisor and Firecracker
  declared (207 passed, 0 failed, 2 skipped, 110 to 113 seconds), and then as GitHub's check runs them, the box at tier 1
  and the launcher with nothing declared (119 passed, 0 failed, 90 skipped, 14 seconds). All 100 runs ended, and none was
  red. The workflow keeps its limit of ten minutes: a run that does not end is red there and shows which programs still
  ran.

## 3.1.1 (2026-12-30)

This version repairs the guide for the tiny VM, `docs/tiny-vm.md`. The box in `box/` and the launcher `vm/confine.py` did
not change. The tiny VM stays an experiment and is no wall of the box. The known issues of 3.0.1 below still stand.

Why 3.1.1: a guide is repaired and tests hold it to that; there is nothing new to use.

- Repaired in the guide: a killed `timeout` left the VM running. `timeout` is the first program of the start line and
  watches the VM's time. Seen on 2026-12-29 with a guest that does not end: after `kill -KILL` of `timeout`, `unshare` and
  Firecracker were still there 94 seconds later, past the 60 seconds, until Firecracker was killed by hand. Part W, the
  command without a VM, did the same. The start lines of parts E and W now have `setpriv --pdeathsig KILL --` right
  behind `timeout`: the kernel kills what follows as soon as `timeout` dies. With that line nothing was left 0.05 s after
  the kill. Part B checks that `setpriv` is there (#36).
- New in the guide: wall 13 of part F, "Nothing is left when a process of the start is killed". Seen once, on the same
  computer as before: after a kill of `timeout`, of `unshare` and of Firecracker itself no process and no namespace of the
  start was left, no file of the VM's user lay outside its home folder, the work folder and the disk were as before, and
  the VM started again. After a killed `cat`, or a killed shell that had started the line, the VM ran on until `timeout`
  ended it after about 65 seconds. One thing stays, with a VM other than the guide's: a VM with a vsock device leaves its
  socket file behind, and the next start with the same path fails until the file is removed (#36).
- New in the guide: the start of the VM, part E, bounds the number of processes with `--nproc=64`, as part W did. Before,
  Firecracker could start as many processes and threads on the host as its user may. Two things were found out first, on
  2026-12-29. The limit holds for root inside the VM's user namespace: a program that started processes or threads without
  end stopped at the number, and without the limit it did not stop. And one VM is six threads (`timeout`, `unshare`, `cat`
  and three of Firecracker): with the one shell that starts it the VM booted with a limit of 7 and not with 6, and ten VMs
  at once booted with 64. The limit counts every thread of the VM's user on the whole computer. Wall 14 of part F shows
  it, with a case in which the check fails. The cap on the host memory of Firecracker is still open (#24).
- Tests: two more tests in `vm/confine.test.mjs` hold both start lines of the guide, in both languages, to the line with
  `setpriv` and to `--nproc=64`. Each was red before its repair. GitHub's floor for these tests goes from 14 to 16.

## 3.1.0 (2026-12-29)

This version adds one program for the experiment with the tiny VM: a launcher that lets Firecracker open the files of its
own VM and no other file of the computer. The box in `box/` did not change. The tiny VM stays an experiment and is no wall of
the box. The known issues of 3.0.1 below still stand.

Why 3.1.0: something new came, and nobody who uses the box has to change anything.

- New: `vm/confine.py`, the launcher of the tiny VM. `docs/tiny-vm.md` listed as a gap that the Firecracker process still
  sees every file of the computer that its user may read. The launcher takes from itself the right to open any file but the
  ones the VM's configuration names, and then becomes Firecracker. It uses Landlock, needs no root and only Python's own
  library. It needs Landlock version 3 (Linux 6.2): on an older kernel it starts nothing and says why, and there is no switch
  to go on without. `abi` asks the kernel for its version, `start` starts the VM, and `try` shows for any path that it could
  be read before and is refused after (#22).
- What was seen, on one computer on 2026-12-29 (x86_64, Linux 6.8 with Landlock version 4, KVM nested, Firecracker v1.19.0):
  the VM of the guide booted behind the launcher, part E more than three times, each with `TINYVM-READY` once and `exit=0`.
  Walls 1 to 12 of the guide held, wall 5 with both halves this time. Read with `strace`, Firecracker asked for five files:
  `/etc/localtime` (refused behind the launcher: it is no file of the VM), its configuration, the kernel, the disk and
  `/dev/kvm`. After `/dev/kvm` it opened none. With Firecracker itself: a configuration that named `/etc/passwd` as a second
  disk was opened without the launcher, and the guest got the file; behind the launcher the same open ended with
  "Permission denied" and no VM started. One start costs about 0.04 s more behind the launcher.
- What the launcher does not hold, as the guide now says: Firecracker can still learn that a file exists, and its size and
  times; it can still talk to a service through a socket in the file system, so the VM's user must get no socket that
  answers it, Docker's above all; a hole in the kernel leads past it; and no independent expert has tested it. Landlock
  also does not stop a program from changing the rights, times or extended attributes of files of the same user: the file
  still cannot be opened, and today Firecracker's own filter of system calls refuses these calls. And control sequences
  that the VM prints reach the terminal through `cat`. Not tried: a VM behind the launcher on a kernel with Landlock
  version 5 or newer, as Debian 13 has; Debian itself; and ARM.
- The launcher comes from a draft by the owner. Four things were added after reading it. It refuses a terminal as its
  output: what is open before stays open behind Landlock, and a terminal that is a program's output can also be read from,
  so the guide sends the output through `cat`. It refuses a configuration that would let the VM write its own configuration
  or program, since those decide the next start. It refuses the same for the kernel and an initrd, as a disk or as a log:
  what the guest writes there is what the next VM boots. And it refuses one file under two names, whose rights would add up.
  Each has a test that is red without it.
- `docs/tiny-vm.md`: part B checks for Landlock; part E starts Firecracker through the launcher, says how the VM's user
  gets the file and checks its sha256, and what the launcher's refusals mean; part F has a wall 12, "The computer's files
  are gone for Firecracker", with a case in which the check says NO; a new part says what the launcher holds and what it
  does not. The guide now asks for Debian 13, or Debian 12 with a kernel 6.2 or newer: Debian 12's own kernel 6.1 is too old
  for the launcher. It says that it has been run twice. New: `vm/README.md`.
- Tests: `vm/confine.test.mjs`, 16 tests. On the computer above all 16 passed with Firecracker declared
  (`OGYGIA_FIRECRACKER`); without it 14 pass and 2 are skipped with that reason. Where the kernel has no Landlock, the tests
  that need it are skipped and say so. `box/tiers.mjs` has one more export for them, `VM`: with `OGYGIA_TIER=1` they are
  left out. Two of the tests hold the guide to the launcher's sha256 and GitHub's floor to the number of these tests.
- No compiled Python file belongs to this repository. One was committed by accident on `dev`, `vm/__pycache__/`, and
  removed before this version reached `main`. `.gitignore` now names `__pycache__/` and `*.pyc`, and a test in
  `box/example.test.mjs` is red when git lists such a file.
- On GitHub both checks now run the launcher's tests too, with a floor of their own (14) and with `OGYGIA_TIER` unset, so
  each test asks the runner's kernel itself. The box's floor of 60 is unchanged. The limit of ten minutes now holds for all
  tests together. The lines that said the tiny VM has no tests are corrected. `release.yml` packs `vm/` too. Seen for the
  commit 047f944: the kernel of GitHub's runner speaks Landlock version 8, and on both checks 14 of the launcher's tests
  passed and 2 were skipped for want of Firecracker. They start no VM.

## 3.0.1 (2026-12-29)

This version repairs tests and texts. In the box itself one thing changed: the words of the doctor's line on Node.js. No
wall, no limit and no check of the box changed.

**Known issues:**

- 3.0.1 has not been run on an installed Ubuntu 22.04 yet. Its tests ran on Ubuntu 24.04 only: on our computer (a container,
  Linux 6.8) and, those that need no box, on GitHub's runner. What a user saw on an installed Ubuntu 22.04 was seen for 3.0.0
  and stands in the known issues of 3.0.0 below.
- Three tests were red once on an installed Ubuntu 22.04, in the first of two runs for 3.0.0 (below), and the cause is not
  known. On Ubuntu 24.04 (Linux 6.8) we tried to see them red again under load, with 3 full runs and 48 runs of the three
  tests, and did not. Issue #32 stays open: if you see one of them red, please add its output, your kernel and your file
  system there.
- On GitHub the check `tests (Node.js 18.15.0)` did not end once, and the cause is not known. Of its first three runs two
  ended well; the third ran until GitHub ended the job. Since then the workflow ends tests that do not end and shows what
  still ran (below), so the next such run names its test. Issue #34 stays open.

What changed:

- On Node.js 18.15.0, the oldest the box takes, the tests now look at as much as on a newer one, and none is red there.
  Three places listed a folder with `readdirSync(dir, { recursive: true })`. A Node.js before 18.17 ignores `recursive`
  without a word and lists the top of the folder only, so the test of a folder swapped for a link, and the four tests that
  add up what a clean-up left, saw less there and stayed green. The test "the environment of a step behind gVisor stands on
  no command line, in no program outside the box and in no file outside it" was red there in its own code (`Dirent.parentPath`
  is missing), before it compared anything. All three now use one walk of their own, `below()` in `box/walls.fixture.mjs`, and
  two new checks are red when a look stops at the top. This was a fault of the tests, not of a wall. On 2026-12-29 the doctor
  and all tests ran once on 18.15.0: 181 tests, 179 passed, none failed, 2 skipped; `INSTALL.md` says where. The texts and
  the doctor's node line no longer say that the tests ran on 24 only. 18.15.0 stays the oldest version: that is the owner's
  decision. GitHub now runs the tests on exactly 18.15.0 too, as a check of its own, `tests (Node.js 18.15.0)`, beside the
  check `tests` on Node.js 24, whose name stays because the rules of `main` ask for it. `INSTALL.md` says that Node.js 18 gets
  no more security fixes from its makers (since 2025-04-30) and recommends 24. A new test holds `ci.yml` and both pages to
  this (#14).
- The Raspberry Pi part of `INSTALL.md` no longer recommends Node.js 24 for every Pi. nodejs.org has no `linux-armv7l` build
  of 24 or 26, so for 32-bit programs (armhf) the part recommends 22, whose newest release has one and which gets fixes until
  2027-04-30; for 64-bit programs (arm64) it recommends 24. The sentence that said this was not checked is replaced: it was
  checked on 2026-12-29. On that day our tests ran once on Node.js 22.24.0, on x86_64 with gVisor declared: 188 tests, 186
  passed, none failed, 2 skipped. The README's "take 24 if you can" now names 22 for a 32-bit Raspberry Pi too.
- On a computer without `flock` (util-linux) three tests of the disk claims were red, and the output of the first one said
  only "expected 'function', actual 'undefined'". They need the lock under which the box counts the disk of its steps, and
  no wall. They are now left out there, with a reason that names `flock` and the folders the box looked in
  (`FLOCK` in `box/tiers.mjs`); the workflow knows this reason. With `OGYGIA_TIER=2` they still run and are red, as for
  every missing part, and the first one now prints the box's own sentence, which names `flock`. A new test runs the three
  both ways with a folder of programs that holds no `flock`. The box was right before and is unchanged: it refuses and says
  why (#29).
- The test "outputs that cannot be watched are said before a step runs, and a folder is removed whatever lies in it" no
  longer starts `python3`. It was red where `python3` is missing, though it tries no wall. It now builds its folder, 400
  folders deep, with Node.js itself, one step at a time, and checks that the folder is deeper than a path can name. A new
  test runs it where `PATH` names one empty folder. One more test of tier 1 needs a program: "a named pipe a step left is
  refused at once" in `box/result.test.mjs` needs `mkfifo` (coreutils), because Node.js cannot make a pipe by itself. It was
  red without `mkfifo`. It is now left out there, with a reason of its own that names `mkfifo` (`MKFIFO` in `box/tiers.mjs`),
  and the workflow knows this reason. With `OGYGIA_TIER=2` it still runs and is red, and says "mkfifo (coreutils) makes the
  pipe". A new test runs it both ways where `PATH` names one empty folder (#12).
- `INSTALL.md`, part 3 of the Raspberry Pi guide, now says beside its `export OGYGIA_LEAVE_FREE=1073741824` line how large
  the floor must be: at least twice the `diskMb` of all steps that run at once, added up, in bytes. Under 1 GiB that is 512
  MB together (one step of 500 MB, or two of 256 MB; a second step of 500 MB is refused), under 2 GiB it is 1024 MB together
  (two steps of 500 MB). The rule stood there before, in one long sentence without a number. The box is unchanged. Two new
  tests hold the box to these sums and both pages to these numbers (#17).
- No test builds program text out of values any more. Sixteen places in `box/box.test.mjs`, `box/room.test.mjs`,
  `box/gvisor.test.mjs` and `box/doctor.test.mjs` start a Node.js of their own with a short program. They wrote values into
  that program's text with `JSON.stringify`: the address of `box.mjs`, folders, a step's declaration. GitHub's code scan
  reported 11 of them as "Improper code sanitization". The values were the tests' own, so nothing could be reached through
  them; but the pattern is a bad one to copy. Each program text is now a constant, and its values go in as one JSON argument
  after it, read with `JSON.parse(process.argv[1])` (`withValues` in `box/walls.fixture.mjs`). A new test holds every test file
  to this and shows that values with quotes and line breaks arrive as they were. Every check of these tests stayed; no
  suppression was added and the scan's settings are untouched. The scan runs on a pull request to `main`, so its answer to
  this change comes only with the pull request of this version and was not known when this was written.
- The guide for the tiny VM, `docs/tiny-vm.md`, has now been run once: parts A to F and part H on 2026-12-29, in a container
  on a computer that is itself a VM (x86_64, AMD, Linux 6.8). Root was used for part A, for the one line of wall 5 and for the
  last lines of part H. The start without root worked, and walls 1 to 11 held; of wall 5 only the first half was run, so the
  right to `/dev/kvm` was taken away (part E then ends with "Permission denied") and not given back. Part H cleaned up as the
  guide says, and the guide now tells what was seen. Part G was not run. Three faults of the guide are repaired: part A lacked
  `apt-get update`, part W promised `pids=3` where 4 were seen, and the `ps` of wall 1 cut the user's name to `sandbox+`. A
  new part, "What it costs, measured once", has the first measured numbers, each the median of 7 runs: about 1.2 s to the
  guest's first line, 52 MiB for each VM, next to no processor time for a VM that sleeps, ten VMs ready after 3.6 s. All of
  this is nested KVM, so a computer that is no VM will show other numbers. The tiny VM is still not built, and no code
  changed (#20).
- The README says what GitHub really runs: on a pull request to `main` and on a push to `main` the tests and the CodeQL code
  scan, on a push to `dev` only the tests. Until now it said that only the tests run. It also says what the code scan is:
  GitHub's default setup of CodeQL, which no file here describes, whose version GitHub chooses, and which writes what it finds
  into the repository's code scanning. The sentence on pinned actions and on who may write now speaks of the two workflow
  files only. The decision that CodeQL stays is the owner's (#18).
- On GitHub the tests now have a limit of their own, ten minutes, well below the 20 minutes of the job. Tests that do not end
  are red at that limit, and the step shows which programs still ran, which files each `node` of them held open, and which
  tests had ended. The reason: on 2026-12-29 the check `tests (Node.js 18.15.0)` did not end for a commit that changed texts
  only. GitHub ended the job after 20 minutes, and its log named no test, because the step shows the tests' output only at
  the end. For the commit before, the same check had ended well. The cause is not known yet, and 31 runs on Node.js 18.15.0
  on another computer all ended (#34).

## 3.0.0 (2026-12-29)

This version renames things, and the install guide gets one new part. The box does what it did in 2.2.3, with one repair: when
a link in a step's outputs is called `old`. The other repairs are repairs of tests.

This repository uses only its own names now. The names that an earlier project left are gone.

**Breaking:**

- The variable in which a step finds its evidence folder is now `OGYGIA_OUT`. Until 2.2.3 it was `LAB_OUT`. A program in a
  step that reads the old variable must change: the box no longer sets it. A caller who passes on or declares the new
  variable is refused with the same sentence as for `TMPDIR`, since the box sets both alone. The old name is an ordinary name
  now: the box neither sets it nor refuses it.
- The name of a step's control group now starts with `ogygia-step-` (`GROUP` in `box/limits.mjs`). A program of yours that
  finds these groups by their name must change. A group that a box before 3.0.0 left behind carries the earlier name, so
  neither the first runner nor `cleared` removes it: do that yourself (`rmdir`) while no older box runs.

**Known issues:**

- On an installed Ubuntu 22.04 (Linux 5.15, ext4, Node.js 26 from nvm, a bubblewrap 0.13.1 built by the user) a user ran the
  tests of the box twice for the commit 9a0e018, 174 tests each time. First run: 142 passed, 8 failed, 24 skipped. Second run:
  145 passed, 5 failed, 24 skipped. The five are the ones repaired in this version (below).
- Three tests were red in the first run only: "the example's program cannot change what it reads", "a link the example's
  program leaves as its result", and "a step that reserves many files, each just under its limit". They passed in the second
  run and in five more runs of `box/example.test.mjs` and `box/room.test.mjs`. The output of the first run was not kept, so the
  cause is not known. If you see one of them red, please add its output, your kernel and your file system to issue #32.
- Not confirmed on that computer yet: the doctor's `exit=0`, and a run of the tests with the repairs.

What else changed:

- The tests use names of this repository (`ogygia-test-`, `ogygia-worker`), and invented names for a caller's variables.
- A test fails when one of the old names returns in a file of this repository. The line above that says what the variable
  was called is its only exception.
- INSTALL.md has a part for Ubuntu 22.04 (jammy). Its package of bubblewrap is 0.6.1, updates included, and the box needs 0.8.0
  or newer; the guide had no answer to that. The part says how to build a newer bubblewrap into a folder of your own and leave
  the system's alone, how to tell the box where it is (`OGYGIA_PROGRAMS`), and what to do when systemd 249 hands a user's
  services no cpu. No check of the box or the doctor changed. What was tried: the build in a container of Ubuntu 22.04, and the
  doctor and all tests of the box with the bubblewrap 0.13.1 built there, on Ubuntu 24.04. A user saw on an installed
  Ubuntu 22.04 that `box/delegated.mjs` stops with "the group offers no cpu", so the systemd setting is a step of its own. That
  user then ran the tests there with a bubblewrap 0.13.1 of their own build: the box closes steps there, and the five tests
  that were red in both runs are the five repairs below. The known issues above have the numbers and what is not confirmed
  (#30).
- Two helpers of the tests start bubblewrap from the folders the box starts its programs from (`OGYGIA_PROGRAMS`), no longer
  by its bare name: the one of `box/calls.test.mjs`, and the worker of one test in `box/box.test.mjs`. Until now they ran the
  first `bwrap` on `PATH`, which can be another one than the box uses. Where the folders hold none, such a test is left out
  with that reason, or is red with it where tier 2 is forced. No wall changed (#31).
- GitHub runs the tests on a push to `dev` too (`ci.yml`). Until now they ran only for `main`: on a pull request to it and on a
  push to it. Nothing else in that file changed: the same job, the same pinned actions, the same read-only permission.
- The test of the system calls from 424 on asks for at least 25 of them, no longer 30. The headers of Linux 5.15 (Ubuntu 22.04)
  name 424 to 448, which is 25, so the test was red there with nothing wrong. Every call a header names is still compared name
  for name.
- Three tests gave a child an env of their own and lost `OGYGIA_PROGRAMS` in it, so the box in the child took the system's
  folders: the test of `box/delegated.mjs` and the test of `OGYGIA_TIER` in `box/doctor.test.mjs`, and the boxes of the test of
  two boxes in `box/room.test.mjs`. Where the system's bubblewrap is too old (Ubuntu 22.04), the first one was red. They hand
  the variable on now when it is set. Two new tests hold that: a bubblewrap, and a `flock`, that `OGYGIA_PROGRAMS` names and
  that notes each start is the one these children start. No wall changed.
- The test "a boxed step runs under the filter" started `node` by its bare name. A Node.js installed with nvm lies in the home
  folder, which the box rightly shows no step, so the step found no `node` and the test was red. Where the node that runs the
  tests lies outside the test's `runtime`, the test now adds that one version's own folder to it, read-only, and starts node by
  its real path. It never adds the home folder or a folder that holds it: then the test is red and says so. The box did not change.
- The test "node, python3 and sh run in the closed box" is two tests now. `sh` and `python3` are always tested. The part for
  `node` is a test of its own. It is left out, with the reason "no node lies in the folders box/example.mjs shows a step", where
  the only `node` lies outside those folders, as one installed with nvm does: a node in the home folder is no missing part of
  the box, so this holds where tier 2 is forced too. `box/example.mjs` stays as it is, since the README shows it word for word.
  `ci.yml` knows the new reason; a new test holds when the reason is given.
- A link in a step's outputs is called `old` only when it is the one that was there before the step. Until now the box knew
  that by the link's number on the disk and the time of its last change. A link that is removed and made again within one tick
  of the file system's clock can have both again (ext4 hands a freed number out again at once), and was then called `old`. Now
  where the link points is compared too, read and never followed, so a link that points elsewhere is new however fast it was
  made. A test makes that change 300 times without a pause and is red without the repair. The older test of `old` waits 20 ms
  between the look and the step's changes, since a real step starts some time after the look; on a fast computer that test
  was red at times.
- The README, below its example, and the part of INSTALL.md for Ubuntu 22.04 say what to do with a Node.js installed with nvm:
  it lies in the home folder, so a step does not see it. They show how to add the folder of that one version to `runtime`, and
  say never to add the home folder or the whole `.nvm` folder. The part for Ubuntu 22.04 also says what a user's run of the
  tests on an installed Ubuntu 22.04 showed.

## 2.2.3 (2026-12-28)

A security repair first. Then repairs to the box, one for each issue named.

**Security: a declaration that was written wrong gave a step more to read than it said.** This is so in every version up to
2.2.2. Take 2.2.3.

What was wrong:

- A step's `reads`, or the runner's `runtime`, written as one text (`reads: "/usr"` in place of `reads: ["/usr"]`) was not
  refused. The box took each letter as a path of its own, and `/` is a letter of every path. So the step ran and could read the
  whole computer: every file that the user who runs the box may read. This was so behind `closed` and behind `gvisor`.
- A hidden path (the third argument of `runEntry`) stayed uncovered, and the step could read it, when it was written in one of
  these ways: as a relative path; through a linked folder; as a link that lies outside what the step reads; as a file with a
  slash at its end; or as a list inside the list. This too was so behind `closed` and behind `gvisor`.
- The folder of a runner's steps (`steps`), named through a link, was not hidden. A step that could read the place where that
  folder really lies could read the folder of another step.

Who is affected: you are, if a program you do not trust ran in a step that was declared in one of these ways. The program in the
step cannot bring this about; only the declaration can. Such a step could read more, and nothing else: it wrote nothing
outside its outputs, it had no network, and its limits held. But it could copy what it read into its outputs, and print it.

What to do:

- Take 2.2.3. It refuses each of these with a sentence (`refused` in the result), or covers the hidden path where it really
  lies. So run your steps once and read what is refused.
- Look through your declarations: `reads`, `outputs`, `runtime`, `passEnv` and `hide` are lists of texts, and a hidden path is
  absolute.
- If a program you do not trust ran in such a step, treat every key and token that user could read as read, and replace it.

What changed with the repair:

- A list that is written as a text, or holds something that is no text, is refused, and nothing of the step runs: a step's
  `reads`, `outputs`, `run` and `then`, and the runner's `runtime`, `passEnv` and `hide`. A step's `env` must be an object, and
  each value in it a text or a number. What else a runner is given is looked at for every step, and refused with a sentence where
  it threw or was turned into a text before: a folder that is no text, a `gvisor` that is no runtime of gVisor, a `say` that is no
  function. What a caller's
  `enter()` gives, its `env` and what it makes of a command, is looked at the same way.
- A hidden path is covered where it really lies, so a path named through a link is covered where the link leads. A hidden path
  that is not absolute is refused: the box does not guess the folder it would start from. One that cannot be looked at is
  refused, since it could not be covered. Still not covered: a path that is not there when the step starts, and a second name
  of the same file (a hard link).
- Taken away: a relative hidden path was accepted before, and covered nothing behind `closed` and `gvisor`; it is refused now.
  A value in `env` that is a list, an object or `null` was turned into a text before; it is refused now.
- A list that is written right and names too much is not noticed: `reads: ["/"]` still gives a step the whole computer to read.

The repairs to the box:

- A hidden path that is a file is covered by an empty file, as a hidden folder is by an empty folder: in a read, in an output,
  behind `gvisor` and behind `open`. The step cannot read it, change it or move it away. Until now bubblewrap ended with "Not a
  directory", nothing ran, and the result was code 1 as if the program had failed. README.md says what the third argument of
  `runEntry` is for (#15).
- A step's `/dev` is read-only, behind `closed` and behind `gvisor`. Until now a step could make files, folders and links
  there, although the texts said "writable only the declared outputs and a folder of its own". The devices still work, and so
  does a terminal of the step's own. A program that makes a new name in `/dev` now fails. The texts name the third place a step
  can write: its shared memory (`/dev/shm`, 64 MB), which lies in memory and is held by its memory limit, not by its disk limit.
  docs/walls.md says when a step behind gVisor has a `/tmp` of its own, and when not (#16).
- A closed step starts in a runtime that holds no `prlimit`. Until now the box started `prlimit` a second time inside the
  wall, by its bare name, so a step whose files held none ended with "execvp prlimit: No such file or directory" and code 1.
  That second one held nothing: the limits on a file's size and on core dumps are set outside the wall, by the box's own
  `prlimit`, and the kernel hands them on (#5).
- Ctrl-C, `SIGTERM` and a closed terminal no longer leave control groups and temp folders behind. The box ends its steps,
  removes their groups and its folders, and then ends the program by that same signal. A program that listens for such a signal
  itself keeps it. A caller's `enter()` that throws no longer leaves the step's group and folder: the promise still rejects with
  the caller's error. A runner has a folder for its steps only while one of them runs, so a program with a runner for each task
  keeps no folder for each. The first runner removes the empty control groups that a worker of its own PID namespace left behind
  when it went, and ends nothing. A group's name now carries that namespace beside its worker's number, and neither the first
  runner nor `cleared` touches a group of another one: seen from another container that shares the tree, a worker's number says
  nothing, and a group it has just made looks left behind. Until 2.2.2 `cleared` ended what such a group held. Still left by a
  program that is killed outright (`SIGKILL`): its groups until the next runner, and its folder, which you remove yourself
  (docs/walls.md, section 1) (#6).
- Wrong input is refused with a sentence (`refused` in the result), and nothing of the step runs. Before, a step without a command
  (`run`), a call without its second argument, an evidence folder, tree or checkout that is not there, and `TMPDIR` or the variable for the
  evidence folder in the step's environment made `runEntry` throw; a `run` that is a text ran letter by letter; and a missing time limit
  (`timeoutMs`) started the step and ended it at once. Now `run`, and `then` when there is one, must be a list of at least one
  text, and `timeoutMs` a whole number of milliseconds from 1 to 2147483647: node's timer turned a longer one into one millisecond.
  What you gave is looked at before what the computer lacks. What your own `stepEnv` (`adds`) throws stays thrown. Taken away:
  a `timeoutMs` that is a text or not a whole number, and a word of `run` that is a number, ran before and are refused now (#8).
- The Arabic letter mark (U+061C), a mark that turns the reading direction and cannot be seen, is taken out of what a step prints
  and written out (`\u{61c}`) in the names of what a step left, like the marks beside it. It was missing from both lists. A test
  now reads the marks from Unicode's own list (`Bidi_Control`).
- The filter for system calls refuses a socket of the old type 10 (`SOCK_PACKET`) in every domain, as it refuses a raw socket
  (type 3). The kernel turns a socket of type 10 into a packet socket, whatever domain is named. A step could not get one before
  either: the kernel refused it, because a step holds no capability, and gVisor does not know the type. So this is a second lock.
- All tests ran for the commit eef3cc6 of this version on 2026-12-28, on one computer (x86_64, 4 processors, Linux 6.8, ext4,
  Node.js 24.22.2, gVisor `release-20261214.0`): of 171 tests 170 passed and one was left out, because the header of 32-bit ARM
  is not on that computer. Of the tests behind gVisor 18 of 18 passed. The commits after it change only texts. A change after
  that commit needs a new run: until then the tests behind gVisor have not run for it.

## 2.2.2 (2026-12-28)

Repairs to the box: the disk limit, the clean-up, what a step leaves behind, and what it reads of the computer.

- A step can no longer take disk without writing it. `fallocate` and its three twins through `ioctl` answer "not supported", as
  on a file system that cannot do it; a punched hole, which gives disk back, still passes. Until now a step with a disk of
  8 MB held 2,079 MB before it was ended. A program that asks the kernel directly to reserve disk and knows no other way now fails.
- A step's watcher runs in a thread of its own and ends the step itself. A look at one step no longer holds up the time limit
  of another. Between two looks it reads the free disk every 25 ms and looks at once when it fell.
- The disk limit is not a hard bound: a step holds its `diskMb` plus what the computer takes until one look is done, and a faster
  disk takes more. README.md and docs/walls.md say so, also for the free disk the box keeps, and what you can do where you need
  a hard bound.
- The clean-up after a step holds every folder by a descriptor and follows no link. A folder that is swapped for a link while it
  is emptied no longer leads it out of that folder.
- When a step is ended because the computer's disk ran low, what the step added is removed, as it is when the step wrote more
  than its own disk. Folders the step made are removed too, and a folder the step shut against writing is opened first. What
  was there before the step stays.
- The clean-up knows a file that was there before the step by the file itself, not by its path: its device, its number there
  and the time it was made. Such a file is never removed and never shortened, whatever its name is now, and further names of it
  are that file. A new file at an old name is the step's own and counts in full. What a step added to a file that was there
  before stays, and the result says under `noted` about how many MB.
- A clean-up ends after 30 s also when something keeps writing into the folder. The step's result says under `noted` what could
  not be removed.
- A read that lies in an output of the same step, or is that output, is refused by name. Until now the step could change what it
  was only to read. The output `/` is the computer's root and is refused; until now it was taken as the caller's own tree.
- A step's result says what the step left in its outputs that is neither a plain file nor a folder (`notPlain`): links, named
  pipes, sockets, devices. It carries how many there are, names up to 32, the ones this step added first, marks the ones that
  were there before as `old`, and says when the look did not get through. The step is not refused for them.
- New: `box/result.mjs` reads one result of a step through no link, takes a plain file only, never waits, and reads at most 1 MB
  unless you name another size. The README example reads its result this way.
- A closed step's `/proc` is covered but for its own processes and a short list that programs need (`PROC_KEPT` in
  `box/box.mjs`): the kernel's command line, its modules, the disks and every other entry give nothing. The program `vmstat`
  does not work in the box any more. The kernel's settings under `/proc/sys` stay readable as a whole, read-only, and
  `/proc/stat` also tells when the computer started and how many processes it has started. Two steps can still be recognised
  as running on the same computer. Behind gVisor nothing changed. The covers cost a closed step about 12 ms at its start on
  our computer.
- `box/doctor.mjs` and `box/delegated.mjs` do their work when `box/` is reached through a link. Until now they ended at once, with
  nothing said and the exit code 0.
- The texts say that a file which never had a name is not counted against a step's disk either, like one it removed and still
  holds open.
- The tests behind gVisor ran for the commit 2aed57a of this version on 2026-12-28, on one computer (x86_64, 4 processors,
  Linux 6.8, ext4, Node.js 24.22.2, gVisor `release-20261214.0`): 14 of 14 passed. gVisor's own programs get "not supported"
  for `fallocate` too. A change after that commit needs a new run: until then the tests behind gVisor have not run for it.
- The texts explain in simple words what each thing is, when you need it and why it is built this way, and `docs/words.md`
  explains the words they use. Every text is there in German as well, in `docs/de/`; a test holds each German page to its
  English one in its code, headings, list points, table rows and links. That the words mean the same, no test shows.
- Not shown: nothing here has run on ARM, and no independent expert has tested it.

## 2.2.1 (2026-12-28)

The box itself is unchanged.

- The list of files and its check are gone from this repository.
- The guide to the tiny VM says on which computers it could run.
- LICENSE and NOTICE name Dapp-IT Solutions GmbH in der Gründung as the copyright holder.

## 2.2.0 (2026-12-27)

The wall `gvisor`: gVisor, a kernel of its own for the program, inside the closed box.

- A step that names no wall, or names `gvisor`, now runs behind gVisor where gVisor is declared. Until now it never ran. Where it is
  not declared it still does not run, and no lighter wall takes its place.
- gVisor is not part of this repository. You fetch it, check it and declare each of its files by path and checksum
  (`OGYGIA_GVISOR`, INSTALL.md). The box checks them before every part of a step, and a file that is missing or another one stops it.
- gVisor's programs may ask your kernel for six calls more than a closed step, and for user namespaces of their own
  (`GVISOR_ASKS` in `box/calls.mjs`). What a closed step may ask did not change.
- A step's `cost` behind gVisor is what its whole control group used, gVisor's part with it (docs/walls.md, section 4).
- The doctor has a line for gVisor. It says whether a step runs behind it here and does not change the doctor's verdict.
- Not shown: the wall has not run on ARM, and no independent expert has tested it.

## 2.1.0 (2026-12-27)

The first version: a program you do not trust runs on Linux in a box of its own.

- The wall `closed`: bubblewrap, control groups and a system call filter. The program gets the files you name, one folder to
  write to, no network, and limits on memory, processors, processes, disk and printed words.
- The doctor says whether this computer can build the box, and what is missing where it cannot.
- docs/walls.md says what the wall is meant to hold, where it ends and which test here shows it.
- Not shown: the box has not run on ARM, and no independent expert has tested it. Nothing in it is certified.
