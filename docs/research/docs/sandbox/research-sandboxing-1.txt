# A tiny VM on Debian, started without root: a guide to test the sandbox yourself

For the owner, to test on a machine of their own with Debian 12 or 13 (x86_64) installed. It is the tiny VM of row 8640
(the Firecracker runbook `docs/sandbox/tiny-vm-firecracker.md`) without the jailer: since 2026-12-21 no sandbox of ours uses root
or sudo, and every right it needs is one ACL entry for one user on one path (owner: "instead 100% leverage of acl").

**Two parts, two users** (owner, 2026-12-23: sandboxvm and sandboxworker are two parts of one repository, ironflow-ogygia):

| Part | User | Its one right | What it runs |
|---|---|---|---|
| sandboxvm | `sandboxvm` | read and write on `/dev/kvm`, by one ACL entry | the Firecracker microVM (parts C, D, E) |
| sandboxworker | `sandboxworker` | none | one step in its own namespaces and limits, without a VM (part W) |

Neither user is in sudo, in the `kvm` group or in a group of the other; neither can read the other's home. Your own user
holds neither right: it only switches into them with `su - sandboxvm` or `su - sandboxworker` (each with its own password).

**What you get:** a Firecracker microVM with its own kernel, no network device and a read-only root disk, started by
`sandboxvm` inside its own user, mount, network and process namespaces, with a limit on files, core dumps, CPU seconds and
wall time; and the same box without a VM, run by `sandboxworker`. Each prints one line and stops. What it does not do yet is
listed at the end.

**The one root step** is part A: the machine's preparation, done once by the machine's admin. Everything from part B on runs
as `sandboxvm` or `sandboxworker`. No command after part A may ask for root; if one does, stop and tell me.

Every part from C on sets its own paths first, so it also works in a new shell (after `su -`, or after a root step of F).

## A. Prepare the machine (once, as root: `su -`)

```bash
apt-get install -y acl e2fsprogs curl busybox-static iproute2 util-linux procps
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
```

As `sandboxworker` (`exit`, then `su - sandboxworker`):

```bash
test -r /dev/kvm -o -w /dev/kvm && echo KVM-OPEN || echo kvm-closed                  # kvm-closed: the worker has no door to KVM
ls /home/sandboxvm >/dev/null 2>&1 && echo SEES-VM-FILES || echo vm-files-closed     # vm-files-closed
unshare --user --map-root-user true && echo userns-ok                                # userns-ok
```

Every line must print what its comment says. If one does not, stop there.

## C. Get Firecracker and the kernel (as `sandboxvm`; your download, your yes)

These are the exact files we used on 2026-12-21; their digests are in the table. Use a new, empty folder.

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
```

| File | sha256 |
|---|---|
| firecracker-v1.19.0-x86_64.tgz | `400ed33374acad0ab938d0462bfcc4b86a972ea0ae36c8caaab2cf9dc9df5d4a` |
| vmlinux-6.18.65 | `7f8ba4d0787cdd4167530c686a041943b999afc1157eaf558240541a679f1030` |
| vmlinux-6.18.65.config | `014085af24ebb9b284e54acc76ce1750c46b72c3987b67765487bb9c940acc07` |

A digest that differs from the table, or a published digest that differs from the table: delete `$T/dl` and stop; nothing from
it runs. A digest only says these are the bytes we had: for Firecracker the release publishes its own digest file (above);
for the kernel there is none, so its digest is only ours from 2026-12-21 (row 9170). (The kernel's folder is Firecracker's CI
bucket; if it is gone, tell me: a newer kernel is a new choice with new digests.)

```bash
tar -tzf firecracker-v1.19.0-x86_64.tgz                                     # look before you unpack: release-v1.19.0-x86_64/... only
tar -xzf firecracker-v1.19.0-x86_64.tgz
(cd release-v1.19.0-x86_64 && sha256sum -c --ignore-missing SHA256SUMS)       # every line OK
cp release-v1.19.0-x86_64/firecracker-v1.19.0-x86_64 "$T/bin/firecracker"
"$T/bin/firecracker" --version                                               # Firecracker v1.19.0
grep -E '^CONFIG_(VIRTIO_BLK|EXT4_FS|DEVTMPFS_MOUNT|SERIAL_8250_CONSOLE)=' vmlinux-6.18.65.config   # four lines, all =y
```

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
`reboot -f` on purpose: Firecracker does not reboot a guest, it ends when the guest reboots (measured 2026-12-21:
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

**When it works:** the kernel's lines (among them `Kernel command line:` with `root=/dev/vda ro`, added by Firecracker), then
`TINYVM-READY uptime=0.8` (or so) once, then `reboot: Restarting system`, `Firecracker exiting successfully. exit_code=0` and
`exit=0`. It takes about a second.

**When it does not,** read the last lines first:
- `Permission denied` on `/dev/kvm`: the ACL of part A is missing (`getfacl -p /dev/kvm`), or you are not `sandboxvm` (`id -un`).
- `unshare: ... Operation not permitted`: user namespaces are off on this machine; part B's `userns-ok` did not print.
- `Kernel panic ... VFS: Unable to mount root fs`: the disk is not ext4; part D again.
- no `TINYVM-READY`: busybox is not the static one (`busybox-static-ok` in part B), or the init is not executable.
- `exit=137` after about 65 seconds: the guest did not end and `timeout` ended it (wall F8); `TINYVM-READY` twice or
  `Kernel command line:` without `root=/dev/vda ro`: tell me, the guide is wrong there.

## W. Run one step in the box, without a VM (as `sandboxworker`)

The worker's box is the namespaces and limits of part E around one command instead of a VM. It needs no right at all.

```bash
timeout --kill-after=5s 60s \
  prlimit --nofile=256:256 --core=0:0 --cpu=60 --nproc=64 -- \
  unshare --kill-child --user --map-root-user --mount --net --pid --fork --mount-proc -- \
  /bin/busybox sh -c 'echo "BOX-READY pids=$(ls -d /proc/[0-9]* | wc -l) uid_map=$(cat /proc/self/uid_map | tr -s " ")"'
```

**When it works:** one line, `BOX-READY pids=3 uid_map= 0 <sandboxworker's uid> 1`: the box sees only its own three
processes (its shell, the shell's subshell and `ls`), and uid 0 inside is `sandboxworker` outside and nothing else.

**When it does not:** `unshare: fork failed: Resource temporarily unavailable` means `--nproc=64` was reached: it counts every
thread `sandboxworker` runs on the machine, so end its other sessions (`ps -u sandboxworker`).

## F. Test the walls

Each line is a claim of the sandbox; each should hold. Walls 1, 6, 8, 9, 10 and 11 change the init: build the disk as in
part D afterwards.

1. **The VM runs as `sandboxvm`, not root and not you.** Put `sleep 5` on its own line before `reboot -f` in the init, build
   the disk again (part D) and start part E. In a second terminal, as `sandboxvm`: `ps -o user=,pid=,args= -C firecracker`
   prints `sandboxvm`.
2. **Root inside the namespace is the user outside.**
   `unshare --user --map-root-user -- cat /proc/self/uid_map` prints `0 <that user's uid> 1`, as `sandboxvm` and as `sandboxworker`.
3. **No network.** `unshare --user --map-root-user --net -- ip -brief link` shows only `lo`, and it is DOWN.
4. **Its own process list.** `unshare --user --map-root-user --mount --pid --fork --mount-proc -- ps -e` lists about two
   processes, not the machine's.
5. **The ACL is the only door to KVM.** As root: `setfacl -x u:sandboxvm /dev/kvm`; part E now ends with `Permission denied` on
   `/dev/kvm`. As root again: `setfacl -m u:sandboxvm:rw /dev/kvm`; part E works again.
6. **The disk cannot be written.** Replace the init's `echo` line with these two and build the disk again (part D):
   `echo "TOUCH: $(touch /written 2>&1)"` and `echo "REMOUNT: $(mount -o remount,rw / 2>&1 && echo REMOUNTED)"`.
   Part E prints `TOUCH: touch: /written: Read-only file system` and a `REMOUNT:` line with an error, never `REMOUNTED`.
   (The error is printed, not guessed: a missing `touch` would say `not found`, and that is not a wall.)
7. **The worker cannot reach the VM's door or files.** As `sandboxworker`:
   `test -r /dev/kvm -o -w /dev/kvm && echo KVM-OPEN || echo KVM-CLOSED` prints `KVM-CLOSED`, and `ls /home/sandboxvm` ends
   with `Permission denied`.
8. **A guest that does not end is ended.** Replace `reboot -f` in the init with `sleep 600` and build the disk again. Part E
   ends after about 65 seconds with `exit=137`, and `pgrep -u sandboxvm -x firecracker` then prints nothing.
9. **Firecracker filters its own system calls.** While wall 1's VM runs, in a second terminal as `sandboxvm`:
   `grep Seccomp: /proc/$(pgrep -u sandboxvm -x firecracker | head -1)/task/*/status`. Each line should end in `2` (a filter is on);
   a `0` is a finding: tell me which line.
10. **A guest that burns CPU is ended, and the host stays usable.** Replace `reboot -f` in the init with
    `while :; do :; done` and build the disk again. Part E ends within about 65 seconds (the 60 CPU seconds or the 60 s
    timeout, whichever comes first), `pgrep -u sandboxvm -x firecracker` then prints nothing, and a second terminal stays
    responsive meanwhile. Tell me the `exit=` value: it says which limit ended it.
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
Firecracker process's own memory on the host (row 9171), and nothing here asks root for more.

## H. Clean up

As `sandboxvm`:

```bash
rm -rf -- "$HOME/tinyvm/work"   # the disk and the configuration; part D makes them again
rm -rf -- "$HOME/tinyvm"        # everything, downloads included (they need your download again)
```

As root, if you want the machine back as it was: `setfacl -x u:sandboxvm /dev/kvm`,
`rm -f /etc/udev/rules.d/70-sandboxvm-kvm.rules` and `userdel -r sandboxvm; userdel -r sandboxworker`.

## What it does not do yet

Your research of 2026-12-23 (`docs/sandbox/research/sandbox-research-1.md` to `-3.md`) names these; each is a row:

| Gap | Why | Row |
|---|---|---|
| The Firecracker process still sees every host file `sandboxvm` may read | a mount namespace hides nothing by itself; the jailer's chroot needs root. Landlock needs none (research 3; measured on a Codespace: one folder readable, the rest denied, inherited) | 9174 |
| The guest kernel is trusted on first use | its bucket publishes no signature or manifest | 9170 |
| No cap on the Firecracker process's host memory without part G | `mem_size_mib` is the guest's memory, not the host process's | 9171 |
| Every VM runs as the one user `sandboxvm` | a VM that escaped its VMM could open another VM's disk; the jailer's own uid per VM needs root | 9172 |

## What to tell me

The part and the line where it stopped, with the last ten lines of output; or, if all of F held, "F 1-11 held", the
`uptime=` value of three runs of part E, its `Kernel command line:` line, the `exit=` value of wall 10 and the `BOX-READY`
line of part W. That result goes
into row 8640's open points.
