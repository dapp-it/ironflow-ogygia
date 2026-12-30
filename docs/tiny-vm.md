# A tiny VM on Debian, started without root: a guide to try it yourself

**Deutsch:** [de/tiny-vm.md](de/tiny-vm.md)

## In simple words

**What this page is.** A plan for an experiment. A virtual machine (VM) is a whole computer made of software that runs inside
your computer, with an operating system of its own. This page shows how to start a very small one by hand, without being the
administrator while it runs.

**When you need it.** Only when you want to try this yourself and tell us what happened. To use Ogygia you do not need it:
the box in `box/` works without any VM.

**Why it is here.** A program in the box still talks to your computer's own kernel. In a VM it would talk to a kernel of its
own, and a mistake in that kernel would not be a mistake in yours. That would be a stronger wall. Before anybody builds it into
Ogygia, somebody has to show that it can be started without root. This guide is the way to find out. It has been run twice, on
one computer, and not all of it.

Words such as kernel, namespace and root are explained in [words.md](words.md).

**This guide has been run once, on one computer, and not all of it.** On 2026-12-29 we ran parts A to F and part H in a
container: x86_64, an AMD EPYC processor, Ubuntu 24.04, Linux 6.8, busybox 1.36.1. The container's computer is itself a VM, so
KVM was nested there. Root was used three times: for part A (without its two udev lines, since there is no udev there, and
with the passwords set by `chpasswd`, not typed), for the one line of wall 5, and for the last lines of part H. The start
without root, part E, is the point of this guide, and there it worked: four starts in a row, each with `TINYVM-READY` once,
`root=/dev/vda ro` on the kernel's command line and `exit=0`. Part W printed its line, and walls 1 to 11 of part F held; of
wall 5 only the first half was run, so the right to `/dev/kvm` was taken away and not given back. Part H left the computer
without the two users, their folders and the entry on `/dev/kvm`. Not run: the second half of wall 5 and part G (that
container has no systemd). Not tried at all: Debian 12 or 13, for which this guide is written, a computer that is no VM, an
Intel processor, and ARM. The run found three faults of the guide, repaired here: part A lacked `apt-get update`, part W
promised three processes where four were seen, and the `ps` of wall 1 cut the user's name short. Before that run, a VM with
this release and this kernel ran once, on 2026-12-21, with another root disk and with Firecracker's `jailer`, which needs
root. No code of this repository uses the VM: what runs today is the box in `box/`.

**On the same day it was run a second time, with the launcher of part E in front of Firecracker,** on the same computer; the
Landlock of its kernel is version 4. Root was used for part A and for the two lines of wall 5. Parts A to F and part W were
run. Part E was started more than three times, and each start printed `TINYVM-READY` once, `root=/dev/vda ro` and `exit=0`.
Walls 1 to 12 held, wall 5 with both halves this time. Not run this time: parts G and H, so the two users are still on that
computer. Not tried: a VM behind the launcher on a kernel whose Landlock is version 5 or newer, which Debian 13 has. Only the
launcher's own tests have run on such a kernel, on GitHub's runner with version 8; they passed, and they start no VM.

**Later that day two more things were looked at,** on the same computer. First, what is left when a process of the start
is killed: one thing was left, the start line of parts E and W got one more line against it, and wall 13 of part F shows it.
Second, whether a limit on the number of processes holds in the VM's namespaces: it does, part E now names one, and wall 14
shows it.

To test on a machine of your own with Debian 13 (x86_64) installed, or with Debian 12 and a kernel 6.2 or newer: the launcher
of part E needs Landlock version 3, and Debian 12's own kernel 6.1 is too old for that. It is Firecracker without its jailer:
once part A is done, no command here uses root or sudo, but for wall 5 of part F and the clean-up, which take the one right
away again. That right is one ACL entry for one user on one path. On which computers the tiny VM could run at all:
[below](#on-which-computers-the-tiny-vm-could-run). What each wall holds, and why Firecracker: `docs/walls.md`. On a Raspberry Pi 2,
test the box instead: `INSTALL.md`.

**Two users:**

| User | Its one right | What it runs |
|---|---|---|
| `sandboxvm` | read and write on `/dev/kvm`, by one ACL entry | the Firecracker microVM (parts C, D, E) |
| `sandboxworker` | none | one command in namespaces and limits of its own, without a VM (part W) |

Neither user is in sudo, in the `kvm` group or in a group of the other; neither can read the other's home. Your own user
holds neither right: it only switches into them with `su - sandboxvm` or `su - sandboxworker` (each with its own password).

**What you get when it works:** a Firecracker microVM with its own kernel, no network device and a read-only root disk,
started by `sandboxvm` inside its own user, mount, network and process namespaces, with a limit on files, core dumps, CPU
seconds and wall time. Firecracker itself can open the files of its own VM and no other file of the computer. And one command
in the same namespaces without a VM, run by `sandboxworker`. Each prints one line and stops. What it does not do yet is listed
at the end.

**The one root step** is part A: the machine's preparation, done once by the machine's admin. Everything from part B on runs
as `sandboxvm` or `sandboxworker`. Where a later part needs root again, it says so.

Every part from C on sets its own paths first, so it also works in a new shell (after `su -`, or after a root step of F).

## On which computers the tiny VM could run

| Computer | The tiny VM | Why |
|---|---|---|
| x86_64 Linux whose user may read and write `/dev/kvm`, with a kernel 6.2 or newer | ran without root, on AMD and nested in a VM (2026-12-29), also behind the launcher; not tried on Intel or on a computer that is no VM | this guide downloads and checks Firecracker's x86_64 build; the launcher needs Landlock version 3 |
| aarch64 Linux with KVM for the user | not tried | Firecracker's v1.19.0 API description names x86_64 and aarch64; we did not download or run its aarch64 build |
| Raspberry Pi 2 v1.1 (BCM2836, 32-bit Cortex-A7) | no | a 32-bit processor; Firecracker names no 32-bit arm |
| Raspberry Pi 2 v1.2 (BCM2837, Cortex-A53) with a 64-bit system | not tried | whether its kernel offers `/dev/kvm` was not checked; `node box/doctor.mjs` says it on the Pi |
| any computer without `/dev/kvm` for the user, or with another processor | no | Firecracker runs a guest through KVM only |

## A. Prepare the machine (once, as root: `su -`)

```bash
apt-get update                                   # the list of packages: a fresh system finds neither acl nor busybox-static without it
apt-get install -y acl e2fsprogs curl python3 busybox-static iproute2 util-linux procps
useradd --create-home --shell /bin/bash --user-group sandboxvm
useradd --create-home --shell /bin/bash --user-group sandboxworker
chmod 0700 /home/sandboxvm /home/sandboxworker   # neither reads the other's files
passwd sandboxvm; passwd sandboxworker           # so your own user can `su -` into each
setfacl -m u:sandboxvm:rw /dev/kvm               # one entry, one user, one path: not the kvm group, not sandboxworker
getfacl -p /dev/kvm                              # shows user:sandboxvm:rw- and no line for sandboxworker
```

The entry is gone after a reboot (udev makes `/dev/kvm` anew). To keep it, as root:

```bash
echo 'KERNEL=="kvm", RUN+="/usr/bin/setfacl -m u:sandboxvm:rw /dev/kvm"' > /etc/udev/rules.d/70-sandboxvm-kvm.rules
udevadm control --reload && udevadm trigger --name-match=kvm
```

Then `exit` back to your own user.

## B. Check the machine (each user)

As `sandboxvm` (`su - sandboxvm`):

```bash
uname -m                                         # x86_64 (the downloads below are for it)
grep -c -wE 'vmx|svm' /proc/cpuinfo              # > 0; inside a VM, nested virtualisation must be on
ls -l /dev/kvm; getfacl -p /dev/kvm              # user:sandboxvm:rw- through the ACL
test -r /dev/kvm -a -w /dev/kvm && echo kvm-ok   # kvm-ok
unshare --user --map-root-user true && echo userns-ok   # userns-ok: Debian allows user namespaces by default
ldd /bin/busybox 2>&1 | grep -q 'not a dynamic' && echo busybox-static-ok
command -v mkfs.ext4 curl sha256sum python3 tar setpriv >/dev/null && echo tools-ok   # tools-ok: part A installed them
grep -qw landlock /sys/kernel/security/lsm && echo landlock-on   # landlock-on: part E needs Landlock, and asks for its version
```

As `sandboxworker` (`exit`, then `su - sandboxworker`):

```bash
test -r /dev/kvm -o -w /dev/kvm && echo KVM-OPEN || echo kvm-closed                  # kvm-closed: the worker has no door to KVM
ls /home/sandboxvm >/dev/null 2>&1 && echo SEES-VM-FILES || echo vm-files-closed     # vm-files-closed
unshare --user --map-root-user true && echo userns-ok                                # userns-ok
```

Every line must print what its comment says. If one does not, stop there.

## C. Get Firecracker and the kernel (as `sandboxvm`; your download, your yes)

These are the exact files we used on 2026-12-21; their sizes and digests are in the table. The release comes from
Firecracker's GitHub page; the kernel from Firecracker's own CI bucket, the way its getting-started guide for v1.19.0 takes
it ("Getting a rootfs and Guest Kernel Image"). Read what the makers publish first, then download into a new, empty folder.

```bash
# what the makers publish: each file's name, size and sha256 (the bucket gives sizes, no sha256)
curl -fsSL https://api.github.com/repos/firecracker-microvm/firecracker/releases/tags/v1.19.0 \
  | python3 -c "import sys,json; [print(a['name'], a['size'], a.get('digest','')) for a in json.load(sys.stdin)['assets'] if 'x86_64' in a['name']]"
curl -fsSL "https://s3.amazonaws.com/spec.ccfc.min?list-type=2&prefix=firecracker-ci/20261216-389b9d58e0cc-0/x86_64/vmlinux-"   # each <Key> and <Size>
```

```bash
T="$HOME/tinyvm"; mkdir -p "$T/dl" "$T/bin" "$T/work"; cd "$T/dl"
R=https://github.com/firecracker-microvm/firecracker/releases/download/v1.19.0
K=https://s3.amazonaws.com/spec.ccfc.min/firecracker-ci/20261216-389b9d58e0cc-0/x86_64
curl -fsSL -o firecracker-v1.19.0-x86_64.tgz            "$R/firecracker-v1.19.0-x86_64.tgz"
curl -fsSL -o firecracker-v1.19.0-x86_64.tgz.sha256.txt "$R/firecracker-v1.19.0-x86_64.tgz.sha256.txt"
curl -fsSL -o vmlinux-6.18.65                           "$K/vmlinux-6.18.65"
curl -fsSL -o vmlinux-6.18.65.config                    "$K/vmlinux-6.18.65.config"
cat firecracker-v1.19.0-x86_64.tgz.sha256.txt        # the release's own published digest: the table's first line
sha256sum firecracker-v1.19.0-x86_64.tgz vmlinux-6.18.65 vmlinux-6.18.65.config
stat -c '%s %n' firecracker-v1.19.0-x86_64.tgz vmlinux-6.18.65 vmlinux-6.18.65.config
```

| File | Bytes | sha256 |
|---|---|---|
| firecracker-v1.19.0-x86_64.tgz | 7,848,623 | `400ed33374acad0ab938d0462bfcc4b86a972ea0ae36c8caaab2cf9dc9df5d4a` (as GitHub publishes it) |
| vmlinux-6.18.65 | 27,947,464 | `7f8ba4d0787cdd4167530c686a041943b999afc1157eaf558240541a679f1030` (ours; the size is the bucket's) |
| vmlinux-6.18.65.config | 103,000 | `014085af24ebb9b284e54acc76ce1750c46b72c3987b67765487bb9c940acc07` (ours) |

A size or digest that differs from the table, or a published one that differs from the table: delete `$T/dl` and stop; nothing
from it runs. A digest only says these are the bytes we had: for Firecracker the release publishes its own digest file
(above); for the kernel there is none, so its digest is only ours from 2026-12-21. (The kernel's folder is Firecracker's CI
bucket; if it is gone, please open an issue: a newer kernel is a new choice with new digests.) Then keep a list of what
landed, with its digests, outside any repository: it says which bytes you ran.

```bash
sha256sum "$T/dl"/* > "$T/landed.sha256"; ls -l "$T/dl"
```

```bash
tar -tzf firecracker-v1.19.0-x86_64.tgz                                     # look before you unpack: release-v1.19.0-x86_64/... only
tar -xzf firecracker-v1.19.0-x86_64.tgz
(cd release-v1.19.0-x86_64 && sha256sum -c SHA256SUMS)                       # 17 files, every one OK
rm -f release-v1.19.0-x86_64/*.debug                                         # debug symbols, about 13 MB: not needed
cp release-v1.19.0-x86_64/firecracker-v1.19.0-x86_64 "$T/bin/firecracker"
"$T/bin/firecracker" --version                                               # Firecracker v1.19.0
grep -E '^CONFIG_(VIRTIO_BLK|EXT4_FS|DEVTMPFS_MOUNT|SERIAL_8250_CONSOLE|VIRTIO_VSOCKETS)=' vmlinux-6.18.65.config   # five lines, all =y
```

`CONFIG_VIRTIO_VSOCKETS` is for the one door a VM will get (vsock, at the end): nothing here uses it yet.

The jailer in the same folder is not used: it needs root, and it is a bring-your-own option only.

## D. Build the root disk (as `sandboxvm`, no image, no root)

The disk holds a static busybox and a three-line init. `mkfs.ext4 -d` writes a folder into an image file without root.

```bash
T="$HOME/tinyvm"; W="$T/work"; R="$W/rootfs"
rm -rf -- "$R"; mkdir -p "$R/bin" "$R/sbin" "$R/proc" "$R/dev"
cp /bin/busybox "$R/bin/busybox"
for a in sh mount cut echo reboot sleep touch; do ln -s busybox "$R/bin/$a"; done
cat > "$R/sbin/tinyinit" <<'EOF'
#!/bin/sh
mount -t proc proc /proc
echo "TINYVM-READY uptime=$(cut -d' ' -f1 /proc/uptime)"
reboot -f
EOF
chmod 0755 "$R/sbin/tinyinit"
rm -f "$W/rootfs.ext4"; truncate -s 16M "$W/rootfs.ext4"
mkfs.ext4 -q -E root_owner=0:0 -d "$R" -F "$W/rootfs.ext4"
/usr/sbin/debugfs -R 'ls -l /bin' "$W/rootfs.ext4" 2>/dev/null   # busybox and its seven links (your own file: no sudo)

cat > "$W/vm.json" <<EOF
{"boot-source": {"kernel_image_path": "$T/dl/vmlinux-6.18.65",
                 "boot_args": "console=ttyS0 reboot=k panic=1 pci=off init=/sbin/tinyinit"},
 "drives": [{"drive_id": "rootfs", "path_on_host": "$W/rootfs.ext4", "is_root_device": true, "is_read_only": true}],
 "machine-config": {"vcpu_count": 1, "mem_size_mib": 128}}
EOF
```

No `network-interfaces`: the VM has no network device and so no route anywhere. The disk is read-only. The init ends with
`reboot -f` on purpose: Firecracker does not reboot a guest, it ends when the guest reboots (seen on 2026-12-21:
`exit_code=0`), so there is no reboot loop; a loop would show `TINYVM-READY` twice. `root=` is not in `boot_args` because
Firecracker adds the root drive itself; part E shows it.

## E. Start the VM (as `sandboxvm`)

Firecracker is not started by itself. A small launcher comes first, `vm/confine.py` of this repository. It takes from itself
the right to open any file but the ones `vm.json` names, and then becomes Firecracker. For that it uses Landlock: a part of
the Linux kernel with which a program gives up rights for good, for itself and for everything it starts. It needs no root.

**Get the launcher, once.** `sandboxvm` cannot read your files, so your own user puts a copy where everybody can read it.
As your own user, in your copy of this repository:

```bash
install -m 0644 vm/confine.py /tmp/confine.py
```

As `sandboxvm`:

```bash
T="$HOME/tinyvm"; cp /tmp/confine.py "$T/confine.py"
echo "2b748c7072db47e251ba20aa6704b463fc36d7b6e13b7e6f92763467ad9b7df7  $T/confine.py" | sha256sum -c   # OK
/usr/bin/python3 -I "$T/confine.py" abi        # the version of Landlock this kernel speaks: 3 or more
```

Everybody may write into `/tmp`, so the digest is checked: it is the one of the launcher that belongs to this text. If
`sha256sum` does not say `OK`, remove `$T/confine.py` and stop. `abi` must print a number, 3 or more. A smaller number, or a
sentence that begins with `the tiny VM does not start`: the VM will not start here, and the list below says why.

**Then start the VM:**

```bash
T="$HOME/tinyvm"; W="$T/work"; cd "$W"
timeout --kill-after=5s 60s \
  setpriv --pdeathsig KILL -- \
  prlimit --nofile=256:256 --core=0:0 --cpu=60 --nproc=64 -- \
  unshare --kill-child --user --map-root-user --mount --net --pid --fork --mount-proc -- \
  /usr/bin/python3 -I "$T/confine.py" start "$T/bin/firecracker" "$W/vm.json" 2>&1 | cat
echo "exit=${PIPESTATUS[0]}"
```

The launcher is the last program after `unshare`: a confined program may mount nothing, so the namespaces come first. The
`2>&1 | cat` has to be there. What is open before the launcher confines itself stays open, and a terminal that is a
program's output can also be read from: Firecracker could read there what you type. So the launcher refuses a terminal as its
output, and `cat` stands between. `${PIPESTATUS[0]}` is the exit code of the start and not of `cat`.

`setpriv --pdeathsig KILL` stands right behind `timeout`: it asks the kernel to kill what follows as soon as `timeout`
dies. `timeout` watches the VM's time, and without that line a `timeout` that is killed leaves the VM running with nobody
watching (wall F13). Part B checks that `setpriv` is there; on Ubuntu 24.04 it came with `util-linux`, as `unshare` does.

`--nproc=64` bounds the number of processes and threads: this start can make no new one while `sandboxvm` runs 64 on the
whole computer. One VM is six of them: `timeout`, `unshare`, `cat` and three threads of Firecracker. The limit counts every
thread of `sandboxvm` on the whole computer, so ten VMs at once is about the most (wall F14). The processes inside the guest
are not meant: the guest's own kernel counts them.

**What it should print:** the kernel's lines (among them `Kernel command line:` with `root=/dev/vda ro`, added by
Firecracker), then `TINYVM-READY uptime=0.8` (or so) once, then `reboot: Restarting system`, `Firecracker exiting
successfully. exit_code=0` and `exit=0`. It takes about a second: 1.2 s in the run of 2026-12-29 ("What it costs" below).

**Which files Firecracker asked for,** read with `strace` on 2026-12-29, from its start to its end:

| File | Without the launcher | Behind the launcher |
|---|---|---|
| `/etc/localtime` | opened | refused: it is no file of the VM |
| `vm.json` | opened to read | opened to read |
| the kernel, `vmlinux-6.18.65` | opened to read | opened to read |
| the disk, `rootfs.ext4` | opened to read | opened to read |
| `/dev/kvm` | opened to read and write | opened to read and write |

After `/dev/kvm` Firecracker opened no file. It asked once whether `/dev/sysgenid` is there, which it is not; asking is not
opening. Without `/etc/localtime` a program counts its times in UTC. We could not see that difference: that computer's own
time is UTC. A VM with more than this guide's was booted once behind the launcher too: with a log, a metrics file, a second
disk that can be written and a socket for vsock. Firecracker opened these four as well and nothing else.

**When it does not,** read the last lines first:
- `the tiny VM does not start: ...` and `exit=2`: the launcher's own word. Firecracker was not started.
  - `this kernel's Landlock is version 2, and 3 is needed`: the kernel is older than 6.2, as Debian 12's own is. A program
    confined by version 1 or 2 could still empty every file its user may write. There is no switch to go on without: take a
    newer kernel.
  - `no Landlock: this kernel was built without it`, or `it is switched off on this computer`: part B did not print
    `landlock-on`. Only the administrator can change that, with `landlock` in the kernel's `lsm=` list at boot.
  - `its output is a terminal`: the `2>&1 | cat` is missing.
  - `... is not known here, so nobody can say which files it opens`: `vm.json` has a part the launcher does not know, a
    network device for example. The launcher lets through only what it can name.
- `Permission denied` on `/dev/kvm`: the ACL of part A is missing (`getfacl -p /dev/kvm`), or you are not `sandboxvm` (`id -un`).
- `unshare: ... Operation not permitted`: user namespaces are off on this machine; part B's `userns-ok` did not print.
- `unshare: fork failed: Resource temporarily unavailable`, `Failed to spawn vCPU thread`, or no line of the guest at all
  until `timeout` ends the VM (`exit=124` or `exit=137`): `--nproc=64` was reached. It counts every thread `sandboxvm` runs
  on the machine, so end its other sessions and VMs (`ps -u sandboxvm -L`).
- `Kernel panic ... VFS: Unable to mount root fs`: the disk is not ext4; part D again.
- no `TINYVM-READY`: busybox is not the static one (`busybox-static-ok` in part B), or the init is not executable.
- `exit=137` after about 65 seconds: the guest did not end and `timeout` ended it (wall F8); `TINYVM-READY` twice or
  `Kernel command line:` without `root=/dev/vda ro`: the guide is wrong there; please open an issue.

## W. Run one command in the same namespaces, without a VM (as `sandboxworker`)

These are the namespaces and limits of part E around one command instead of a VM. They need no right at all. This is **not**
the closed box of `box/`, and much weaker: the command still sees every file its user may read, and no system call is refused.

```bash
timeout --kill-after=5s 60s \
  setpriv --pdeathsig KILL -- \
  prlimit --nofile=256:256 --core=0:0 --cpu=60 --nproc=64 -- \
  unshare --kill-child --user --map-root-user --mount --net --pid --fork --mount-proc -- \
  /bin/busybox sh -c 'echo "BOX-READY pids=$(ls -d /proc/[0-9]* | wc -l) uid_map=$(cat /proc/self/uid_map | tr -s " ")"'
```

**When it works:** one line, `BOX-READY pids=4 uid_map= 0 <sandboxworker's uid> 1`: the box sees only its own processes (its
shell, the shell's subshell, `ls` and `wc`), and uid 0 inside is `sandboxworker` outside and nothing else. We saw `pids=4` six
times of six on 2026-12-29. A `pids=3` is as good: then `wc` had not started yet when `ls` looked. A number like the machine's
own hundreds is not.

**When it does not:** `unshare: fork failed: Resource temporarily unavailable` means `--nproc=64` was reached: it counts every
thread `sandboxworker` runs on the machine, so end its other sessions (`ps -u sandboxworker`).

## F. Test the walls

Each line is a claim; each should hold. On 2026-12-29 walls 1 to 11 held once without the launcher, of wall 5 only the first
half; then walls 1 to 12 held once with the VM behind the launcher, wall 5 with both halves. Walls 13 and 14 came after that and
held once. Walls 1, 6, 8, 9, 10, 11 and 13 change the init: build the disk as in part D afterwards.

1. **The VM runs as `sandboxvm`, not root and not you.** Put `sleep 5` on its own line before `reboot -f` in the init, build
   the disk again (part D) and start part E. In a second terminal, as `sandboxvm`: `ps -o user:16=,pid=,args= -C firecracker`
   prints `sandboxvm`. (Without the `:16`, `ps` cuts the name to `sandbox+`, and that would fit `sandboxworker` too.)
2. **Root inside the namespace is the user outside.** `unshare --user --map-root-user -- cat /proc/self/uid_map` prints `0
   <that user's uid> 1`, as `sandboxvm` and as `sandboxworker`.
3. **No network.** `unshare --user --map-root-user --net -- ip -brief link` shows only `lo`, and it is DOWN.
4. **Its own process list.** `unshare --user --map-root-user --mount --pid --fork --mount-proc -- ps -e` lists about two
   processes, not the machine's.
5. **The ACL is the only door to KVM.** As root: `setfacl -x u:sandboxvm /dev/kvm`; part E now ends with `Permission denied` on
   `/dev/kvm`. As root again: `setfacl -m u:sandboxvm:rw /dev/kvm`; part E works again. (Seen on 2026-12-29, the first half:
   `getfacl -p /dev/kvm` had no line for `sandboxvm` any more, and part E ended at once with `Error creating KVM object:
   Permission denied (os error 13)` and `exit=1`, without `TINYVM-READY`. The second half, seen in the run behind the
   launcher: the line for `sandboxvm` was back, and part E printed `TINYVM-READY` once and `exit=0`.)
6. **The disk cannot be written.** Replace the init's `echo` line with these two and build the disk again (part D):
   `echo "TOUCH: $(touch /written 2>&1)"` and `echo "REMOUNT: $(mount -o remount,rw / 2>&1 && echo REMOUNTED)"`.
   Part E prints `TOUCH: touch: /written: Read-only file system` and a `REMOUNT:` line with an error, never `REMOUNTED`.
   (The error is printed, not guessed: a missing `touch` would say `not found`, and that is not a wall.)
7. **The worker cannot reach the VM's door or files.** As `sandboxworker`:
   `test -r /dev/kvm -o -w /dev/kvm && echo KVM-OPEN || echo KVM-CLOSED` prints `KVM-CLOSED`, and `ls /home/sandboxvm` ends
   with `Permission denied`.
8. **A guest that does not end is ended.** Replace `reboot -f` in the init with `sleep 600` and build the disk again. Part E
   ends after about 65 seconds with `exit=137`, and `pgrep -u sandboxvm -x firecracker` then prints nothing.
9. **Firecracker filters its own system calls.** While wall 1's VM runs, in a second terminal as `sandboxvm`: `grep Seccomp:
   /proc/$(pgrep -u sandboxvm -x firecracker | head -1)/task/*/status`. Each line should end in `2` (a filter is on); a `0` is
   a finding: please open an issue that names the line.
10. **A guest that burns CPU is ended, and the host stays usable.** Replace `reboot -f` in the init with
    `while :; do :; done` and build the disk again. Part E ends within about 65 seconds (the 60 CPU seconds or the 60 s
    timeout, whichever comes first), `pgrep -u sandboxvm -x firecracker` then prints nothing, and a second terminal stays
    responsive meanwhile. The `exit=` value says which limit ended it.
11. **A guest that crashes ends the VM, not the host.** Replace the whole init after its first line with `exit 1`
    and build the disk again. Part E shows `Kernel panic - not syncing: Attempted to kill init!`, Firecracker ends about one
    second later (`panic=1`), `pgrep -u sandboxvm -x firecracker` prints nothing, and the host carries on.
12. **The computer's files are gone for Firecracker.** As `sandboxvm`, with `T` and `W` set as in part E:
    `/usr/bin/python3 -I "$T/confine.py" try "$T/bin/firecracker" "$W/vm.json" /etc/passwd "$HOME/.bashrc" "$T/landed.sha256"`.
    The launcher confines itself as for a start, starts nothing, and tries to read each path. It prints `ok` for `vm.json`
    ("still opened, as it must be"), then for each path `ok  <path>: before opened, behind the confinement refused`, and
    ends with 0. Now see that this check can fail. Put `"$T/dl/vmlinux-6.18.65"` in place of the three paths: that is a file
    of the VM, so its line begins with `NO` ("before opened, behind the confinement opened") and the check ends with 1. A
    path nobody could read before, `/etc/shadow` for example, says `NO` too, with "proves nothing". A `NO` for a file that is
    not the VM's own is a hole in the wall: please report it as [SECURITY.md](../SECURITY.md) says, not in a public issue.
    (Seen on 2026-12-29 with Firecracker itself: its configuration named `/etc/passwd` as a second disk. Without the
    launcher Firecracker opened the file and the guest got it as `/dev/vdb`. Confined to the files of part D's VM, the same
    Firecracker ended with `Permission denied (os error 13) /etc/passwd`, and no VM started.)
13. **Nothing is left when a process of the start is killed.** Replace `reboot -f` in the init with `sleep 600`, as for
    wall 8, and build the disk again. Start part E. In a second terminal, as `sandboxvm`:
    `kill -KILL $(pgrep -u sandboxvm -x timeout)`, then `ps -u sandboxvm -o pid=,ppid=,args=`. It shows no `timeout`, no
    `unshare` and no `firecracker` any more, `lsns` lists no namespace of theirs, and part E ends with `exit=137`. Start
    part E again and do the same with `-x unshare` (`exit=137`), and again with `-x firecracker` (`exit=1`, after the line
    `unshare: sigprocmask unblock failed: Invalid argument`, which is what `unshare` says when its child was killed). If
    one of them stays, `pkill -KILL -u sandboxvm -x firecracker` ends the VM; please report it as
    [SECURITY.md](../SECURITY.md) says, not in a public issue. (Seen on 2026-12-29: after each of the three kills nothing
    of the start was left 0.05 s later, no process and no namespace. No file of `sandboxvm` lay outside its home folder,
    the work folder held the same files, and the disk had the same sha256 as before. Part E then started again and printed
    `TINYVM-READY` once. Without the `setpriv` line the kill of `timeout` left `unshare` and Firecracker behind: 94
    seconds later the VM still ran, past its 60 seconds, until Firecracker was killed by hand. With part W it was the same.
    That is why the line is there. Three more were tried with the line: `kill -HUP` for `timeout`, as when its terminal
    closes, left nothing (`exit=129`); after a killed `cat`, and after a killed shell that had started the line, the VM
    ran on until `timeout` ended it after about 65 seconds, and then nothing was left.) One thing does stay, with a VM
    other than this guide's: a VM with a vsock device leaves its socket file behind, also when it ends well. The next
    start with the same path then ends with `Error binding to the host-side Unix socket`. Remove the file before each start.
14. **The number of processes is bounded.** As `sandboxvm`, take the start of part E and put a loop in place of its line
    with the launcher: `/bin/busybox sh -c 'trap "echo STARTED=\$i" EXIT; i=0; while [ $i -lt 200 ]; do sleep 20 & i=$((i+1)); done' 2>&1 | cat`.
    It prints `sh: can't fork: Resource temporarily unavailable`, then `STARTED=` with a number below 64, and `exit=2`. Now
    see that this check can fail: take `--nproc=64` out of the line, and it prints `STARTED=200` and `exit=0`. (Seen on
    2026-12-29: `STARTED=59` with the limit and `STARTED=200` without. The limit holds for root inside the user namespace,
    for processes and for threads: a program that started them without end stopped at 20 and at 40 as well. It counts
    every thread `sandboxvm` runs on the whole computer, not this start's alone. One VM is six, and with the one shell
    that starts it seven: the VM of part E booted with `--nproc=7`, twice of two. With one less, three times of three,
    Firecracker said `Successfully started microvm`, but no line of the guest came and `timeout` ended the VM. With two
    less it said `Failed to spawn vCPU thread`, and below that `unshare` said `fork failed`. With three more processes of
    `sandboxvm` beside it, the VM needed three more. Ten VMs at once all booted with 64.) This bounds the number, not the
    memory: the cap on the host memory of Firecracker is still open (part G).

## G. Optional: limits by cgroup (only if your systemd delegates them)

`su -` does not start a user's systemd; this needs a real login as that user (the console or ssh). Then:

```bash
cat /sys/fs/cgroup/user.slice/user-$(id -u).slice/user@$(id -u).service/cgroup.controllers   # lists memory and cpu?
```

If it does, put `systemd-run --user --scope -p MemoryMax=256M -p CPUQuota=100% --` in front of the `prlimit` of part E or W.
If it does not, skip this: the VM's own `vcpu_count` and `mem_size_mib` bound the guest, but nothing here caps the
Firecracker process's own memory on the host, and nothing here asks root for more.

## H. Clean up

As your own user: `rm -f /tmp/confine.py`.

As `sandboxvm`:

```bash
rm -rf -- "$HOME/tinyvm/work"   # the disk and the configuration; part D makes them again
rm -rf -- "$HOME/tinyvm"        # everything, downloads included (they need your download again)
```

As root, if you want the machine back as it was: `setfacl -x u:sandboxvm /dev/kvm`,
`rm -f /etc/udev/rules.d/70-sandboxvm-kvm.rules` and `userdel -r sandboxvm; userdel -r sandboxworker`.

**What was seen** on 2026-12-29. As `sandboxvm`, both `rm` lines ended with 0; after the second only the three files of a new
user were left in the home folder (`.bash_logout`, `.bashrc`, `.profile`). As root, every line ended with 0. `setfacl -x` said
nothing, also though wall 5 had taken the entry away before. Each `userdel -r` said `mail spool (/var/mail/sandboxvm) not
found` (and the same for `sandboxworker`): that is no fault. Afterwards `getent passwd sandboxvm sandboxworker` printed nothing,
both home folders were gone, and `getfacl -p /dev/kvm` had no line for `sandboxvm`. The packages of part A stay: part H does
not remove them. The folder `$HOME/tinyvm` holds the launcher too, so it goes with the second `rm` line.

## What the launcher holds, and what it does not

**What it holds,** as seen on 2026-12-29 on one computer, with Landlock version 4:

- Firecracker opens the files that `vm.json` names and no other: the kernel and a read-only disk to read, a disk declared
  writable to read and write, its log, its configuration, its own program and `/dev/kvm`. Everything else is refused: to open
  a file, to list a folder, to make, remove, move or empty a file, and to start another program.
- Firecracker starts with nothing of yours: no environment, no open file but its two outputs, no input, and never with a
  terminal as its output.
- What cannot be confined does not start. That is so for a kernel without Landlock or with one below version 3, for a
  `vm.json` with a part the launcher does not know, for a file that is a link, for one file under two names, and for a
  `vm.json` that would let the VM write its own configuration, its program, its kernel or an initrd: these decide the next
  start. There is no switch to start all the same.

**What it does not hold:**

- Firecracker can still learn that a file exists, and its size and its times. Landlock refuses to open a file; it does not
  refuse to ask about one.
- Firecracker can still talk to a service through a socket in the file system. So `sandboxvm` must get no socket that
  answers it, Docker's above all: never put `sandboxvm` into the group `docker`.
- Landlock does not stop a program from changing the rights, the times or the extended attributes of files of the same
  user. Tried behind the launcher with a small program: a file with the rights 600 had 666 afterwards. The file still
  cannot be opened. Today Firecracker's own filter of system calls refuses these calls, so only that filter stands in
  front of them.
- What the VM prints reaches your terminal through `cat`, control sequences too. They can change what the terminal shows
  and how it is set. Send the output into a file if you do not trust the guest.
- A hole in the kernel leads past it. No independent expert has tested the launcher.
- The tiny VM stays an experiment. It is still no wall of the box.

**What was not tried:** a VM behind the launcher on a kernel whose Landlock is version 5 or newer, as Debian 13 has (there the
launcher asks the kernel to refuse more: a device's control calls, and signals to other programs; its own tests pass on
GitHub's runner with version 8, but they start no VM); Debian itself; a 64-bit ARM computer; a VM with a network device,
which the launcher refuses to start.

## Rules that hold here

- Measure on a quiet machine: nothing heavy runs beside a measurement, or its times come out too long.
- A VM is started by `sandboxvm`, never by your own user and never by root.
- Firecracker is started through the launcher of part E, never by itself.
- No VM gets a network device. A connection will be one declared door (vsock), and there is none yet.
- A newer Firecracker or kernel is a new download: your yes, part C again, with new sizes and digests.

## What it costs, measured once

Measured on 2026-12-29 on the computer of the run above: x86_64 with 4 processors (AMD EPYC), Linux 6.8. That computer is
itself a VM, so KVM is nested there, and on a computer that is no VM the numbers will differ. Firecracker v1.19.0, the guest
kernel 6.18.65, 1 processor and 128 MiB for the guest, the disk of part D. The machine was quiet (a load below 1 at the
start). Each number is the median of 7 runs, with the least and the most in brackets. For the first two rows the VM and the
namespaces alone took turns. All rows but the last were measured before there was a launcher, so without it.

| What | Measured |
|---|---|
| From the start of part E's command to the first line of the program in the guest | 1.21 s (1.14 to 1.26); the guest's own clock says 0.81 s at that line |
| From the start of that command to its end | 1.24 s (1.16 to 1.29) |
| For comparison, the same namespaces and limits around one `busybox sh -c 'echo …'`, no VM: to its line | 0.006 s |
| Processor time of one start, up to 5 s after the guest's line | 0.82 s (0.75 to 0.87) |
| Memory of the Firecracker process on the host, 5 s after the guest's line, the guest only sleeping | 52 MiB resident (51.8 to 52.7) |
| Processor time of that VM over the next 20 s | 0.05 % of one processor (0 to 0.1); that is one tick of the 10 ms clock in 20 s, so it says "next to nothing" and no more |
| Ten VMs started at once: until the last guest's line | 3.56 s (3.40 to 3.61) |
| Ten VMs at once: memory | 51 MiB resident for each process, 49 MiB of it its own (Pss); the host had about 400 MiB less available (316 to 477) |
| Ten VMs at once, every guest sleeping: processor time over 20 s | 0.45 % of one processor for all ten together (0.35 to 0.55) |
| What the launcher of part E adds to one start, from the command to its end, both through `cat` and in turns | 0.04 s: 1.23 s behind it (1.17 to 1.29) against 1.19 s without (1.10 to 1.31) |

The memory is what the guest has touched of its 128 MiB, plus Firecracker itself. A guest that uses all of its memory can take
all 128 MiB on the host and a little more (not measured here), and nothing here caps that (the gaps below). The makers' own
numbers (up to 125 ms to the guest's first program, up to 5 MiB besides the guest's memory: `docs/walls.md`, section 5) are
for a computer that is no VM; this run does not test them.

## What the tiny VM does not do yet

Each of these is open:

| Gap | Why |
|---|---|
| Start time, memory per VM, CPU at idle and ten VMs at once are measured on one computer only, and that one is itself a VM | "What it costs" above is nested KVM on AMD; on a computer that is no VM, on Intel and on ARM nothing is measured |
| The box's own tests have not run inside the tiny VM | the tiny VM is not a wall of the box yet (`docs/walls.md`) |
| A VM has no door: nothing in, nothing out | the one door is to be a vsock device whose host side answers for one declared target, with nothing else reachable |
| The launcher that confines Firecracker to its VM's files has started a VM on one computer only, with Landlock version 4 | Debian 13's kernel speaks a newer version, and nobody has started a VM behind the launcher there; what it does not hold anywhere is listed above |
| The guest kernel is trusted on first use | its bucket publishes no signature or manifest; it needs a proven origin or a build from source before this can become a wall |
| No cap on the Firecracker process's host memory without part G | `mem_size_mib` is the guest's memory, not the host process's |
| Every VM runs as the one user `sandboxvm` | a VM that escaped its VMM could open another VM's disk; the jailer's own uid per VM needs root |

## What to send back

Please open an issue in this repository, whether it works or not: the part and the line where it stopped, with the last ten
lines of output; or, if all of F held, "F 1-14 held", the `uptime=` value of three runs of part E, its `Kernel command line:`
line, the `exit=` value of wall 10, the `BOX-READY` line of part W, and what `uname -r` and `confine.py abi` print.
