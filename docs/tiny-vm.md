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
Ogygia, somebody has to show that it can be started without root. This guide is the way to find out. It has been run once, on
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

To test on a machine of your own with Debian 12 or 13 (x86_64) installed. It is Firecracker without its jailer: once part A is
done, no command here uses root or sudo, but for wall 5 of part F and the clean-up, which take the one right away again. That
right is one ACL entry for one user on one path. On which computers the tiny VM could run at all:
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
seconds and wall time; and one command in the same namespaces without a VM, run by `sandboxworker`. Each prints one line and
stops. What it does not do yet is listed at the end.

**The one root step** is part A: the machine's preparation, done once by the machine's admin. Everything from part B on runs
as `sandboxvm` or `sandboxworker`. Where a later part needs root again, it says so.

Every part from C on sets its own paths first, so it also works in a new shell (after `su -`, or after a root step of F).

## On which computers the tiny VM could run

| Computer | The tiny VM | Why |
|---|---|---|
| x86_64 Linux whose user may read and write `/dev/kvm` | ran once without root, on AMD and nested in a VM (2026-12-29); not tried on Intel or on a computer that is no VM | this guide downloads and checks Firecracker's x86_64 build |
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
command -v mkfs.ext4 curl sha256sum python3 tar >/dev/null && echo tools-ok   # tools-ok: part A installed them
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

```bash
T="$HOME/tinyvm"; W="$T/work"; cd "$W"
timeout --kill-after=5s 60s \
  prlimit --nofile=256:256 --core=0:0 --cpu=60 -- \
  unshare --kill-child --user --map-root-user --mount --net --pid --fork --mount-proc -- \
  "$T/bin/firecracker" --no-api --config-file "$W/vm.json"
echo "exit=$?"
```

**What it should print:** the kernel's lines (among them `Kernel command line:` with `root=/dev/vda ro`, added by
Firecracker), then `TINYVM-READY uptime=0.8` (or so) once, then `reboot: Restarting system`, `Firecracker exiting
successfully. exit_code=0` and `exit=0`. It takes about a second: 1.2 s in the run of 2026-12-29 ("What it costs" below).

**When it does not,** read the last lines first:
- `Permission denied` on `/dev/kvm`: the ACL of part A is missing (`getfacl -p /dev/kvm`), or you are not `sandboxvm` (`id -un`).
- `unshare: ... Operation not permitted`: user namespaces are off on this machine; part B's `userns-ok` did not print.
- `Kernel panic ... VFS: Unable to mount root fs`: the disk is not ext4; part D again.
- no `TINYVM-READY`: busybox is not the static one (`busybox-static-ok` in part B), or the init is not executable.
- `exit=137` after about 65 seconds: the guest did not end and `timeout` ended it (wall F8); `TINYVM-READY` twice or
  `Kernel command line:` without `root=/dev/vda ro`: the guide is wrong there; please open an issue.

## W. Run one command in the same namespaces, without a VM (as `sandboxworker`)

These are the namespaces and limits of part E around one command instead of a VM. They need no right at all. This is **not**
the closed box of `box/`, and much weaker: the command still sees every file its user may read, and no system call is refused.

```bash
timeout --kill-after=5s 60s \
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

Each line is a claim; each should hold. On 2026-12-29 each held once; of wall 5 only the first half was run. Walls 1, 6, 8, 9, 10
and 11 change the init: build the disk as in part D afterwards.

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
   Permission denied (os error 13)` and `exit=1`, without `TINYVM-READY`. The second half was not run.)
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

## G. Optional: limits by cgroup (only if your systemd delegates them)

`su -` does not start a user's systemd; this needs a real login as that user (the console or ssh). Then:

```bash
cat /sys/fs/cgroup/user.slice/user-$(id -u).slice/user@$(id -u).service/cgroup.controllers   # lists memory and cpu?
```

If it does, put `systemd-run --user --scope -p MemoryMax=256M -p CPUQuota=100% --` in front of the `prlimit` of part E or W.
If it does not, skip this: the VM's own `vcpu_count` and `mem_size_mib` bound the guest, but nothing here caps the
Firecracker process's own memory on the host, and nothing here asks root for more.

## H. Clean up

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
not remove them.

## Rules that hold here

- Measure on a quiet machine: nothing heavy runs beside a measurement, or its times come out too long.
- A VM is started by `sandboxvm`, never by your own user and never by root.
- No VM gets a network device. A connection will be one declared door (vsock), and there is none yet.
- A newer Firecracker or kernel is a new download: your yes, part C again, with new sizes and digests.

## What it costs, measured once

Measured on 2026-12-29 on the computer of the run above: x86_64 with 4 processors (AMD EPYC), Linux 6.8. That computer is
itself a VM, so KVM is nested there, and on a computer that is no VM the numbers will differ. Firecracker v1.19.0, the guest
kernel 6.18.65, 1 processor and 128 MiB for the guest, the disk of part D. The machine was quiet (a load below 1 at the
start). Each number is the median of 7 runs, with the least and the most in brackets. For the first two rows the VM and the
namespaces alone took turns.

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
| The Firecracker process still sees every host file `sandboxvm` may read | a mount namespace hides nothing by itself; the jailer's chroot needs root. Landlock needs none (tried once on another computer: one folder readable, the rest denied, inherited) |
| The guest kernel is trusted on first use | its bucket publishes no signature or manifest; it needs a proven origin or a build from source before this can become a wall |
| No cap on the Firecracker process's host memory without part G | `mem_size_mib` is the guest's memory, not the host process's |
| Every VM runs as the one user `sandboxvm` | a VM that escaped its VMM could open another VM's disk; the jailer's own uid per VM needs root |

## What to send back

Please open an issue in this repository, whether it works or not: the part and the line where it stopped, with the last ten
lines of output; or, if all of F held, "F 1-11 held", the `uptime=` value of three runs of part E, its `Kernel command line:`
line, the `exit=` value of wall 10 and the `BOX-READY` line of part W.
