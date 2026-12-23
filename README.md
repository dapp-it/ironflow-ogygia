# A tiny VM on Debian, started without root: a guide to test the sandbox yourself

For the owner, to test on a machine of their own with Debian 12 or 13 (x86_64) installed. It is the tiny VM of row 8640
(the Firecracker runbook `docs/runbooks/tiny-vm-firecracker.md`, on the work branches until they merge) without the jailer: since 2026-12-21 no sandbox of ours uses root
or sudo, and every right it needs is one ACL entry for one user on one path (owner: "instead 100% leverage of acl").

**What you get:** a Firecracker microVM with its own kernel, no network device, a read-only root disk, started by your own
user inside its own user, mount, network and process namespaces. It prints one line and stops.

**The one root step** is part A: the machine's preparation, done once by the machine's admin. Everything from part B on runs
as your own user. No command after part A may ask for root; if one does, stop and tell me.

## A. Prepare the machine (once, as root: `su -`)

```bash
apt-get install -y acl e2fsprogs curl busybox-static iproute2 util-linux procps
U=<your user name>
setfacl -m u:$U:rw /dev/kvm                 # one entry, one user, one path: not the kvm group
getfacl -p /dev/kvm                         # shows user:<your user>:rw-
```

The entry is gone after a reboot (udev makes `/dev/kvm` anew). To keep it, as root:

```bash
echo "KERNEL==\"kvm\", RUN+=\"/usr/bin/setfacl -m u:$U:rw /dev/kvm\"" > /etc/udev/rules.d/70-tinyvm-kvm.rules
udevadm control --reload && udevadm trigger --name-match=kvm
```

Then `exit` back to your own user.

## B. Check the machine (your user)

```bash
uname -m                                         # x86_64 (the downloads below are for it)
grep -c -wE 'vmx|svm' /proc/cpuinfo              # > 0; inside a VM, nested virtualisation must be on
ls -l /dev/kvm; getfacl -p /dev/kvm              # your user has rw- through the ACL
test -r /dev/kvm -a -w /dev/kvm && echo kvm-ok   # kvm-ok
unshare --user --map-root-user true && echo userns-ok   # userns-ok: Debian allows user namespaces by default
ldd /bin/busybox 2>&1 | grep -q 'not a dynamic' && echo busybox-static-ok
```

Every line must print what its comment says. If one does not, stop there.

## C. Get Firecracker and the kernel (your download, your yes)

These are the exact files we used on 2026-12-21; their digests are in the table. Use a new, empty folder.

```bash
T=~/tinyvm; mkdir -p $T/dl $T/bin $T/work; cd $T/dl
R=https://github.com/firecracker-microvm/firecracker/releases/download/v1.19.0
K=https://s3.amazonaws.com/spec.ccfc.min/firecracker-ci/20261216-389b9d58e0cc-0/x86_64
curl -fsSL -o firecracker-v1.19.0-x86_64.tgz $R/firecracker-v1.19.0-x86_64.tgz
curl -fsSL -o vmlinux-6.18.65                $K/vmlinux-6.18.65
curl -fsSL -o vmlinux-6.18.65.config         $K/vmlinux-6.18.65.config
sha256sum firecracker-v1.19.0-x86_64.tgz vmlinux-6.18.65 vmlinux-6.18.65.config
```

| File | sha256 |
|---|---|
| firecracker-v1.19.0-x86_64.tgz | `400ed33374acad0ab938d0462bfcc4b86a972ea0ae36c8caaab2cf9dc9df5d4a` |
| vmlinux-6.18.65 | `7f8ba4d0787cdd4167530c686a041943b999afc1157eaf558240541a679f1030` |
| vmlinux-6.18.65.config | `014085af24ebb9b284e54acc76ce1750c46b72c3987b67765487bb9c940acc07` |

A digest that differs: delete `$T/dl` and stop; nothing from it runs. (The kernel's folder is Firecracker's CI bucket; if
it is gone, tell me: a newer kernel is a new choice with new digests.)

```bash
tar -xzf firecracker-v1.19.0-x86_64.tgz
(cd release-v1.19.0-x86_64 && sha256sum -c --ignore-missing SHA256SUMS)       # every line OK
cp release-v1.19.0-x86_64/firecracker-v1.19.0-x86_64 $T/bin/firecracker
$T/bin/firecracker --version                                                 # Firecracker v1.19.0
grep -E '^CONFIG_(VIRTIO_BLK|EXT4_FS|DEVTMPFS_MOUNT|SERIAL_8250_CONSOLE)=' vmlinux-6.18.65.config   # four lines, all =y
```

The jailer in the same folder is not used: it needs root, and it is a bring-your-own option only.

## D. Build the root disk (your user, no image, no root)

The disk holds a static busybox and a three-line init. `mkfs.ext4 -d` writes a folder into an image file without root.

```bash
W=$T/work; R=$W/rootfs; rm -rf $R; mkdir -p $R/bin $R/sbin $R/proc $R/dev
cp /bin/busybox $R/bin/busybox
for a in sh mount cut echo reboot; do ln -s busybox $R/bin/$a; done
cat > $R/sbin/tinyinit <<'EOF'
#!/bin/sh
mount -t proc proc /proc
echo "TINYVM-READY uptime=$(cut -d' ' -f1 /proc/uptime)"
reboot -f
EOF
chmod 0755 $R/sbin/tinyinit
rm -f $W/rootfs.ext4; truncate -s 16M $W/rootfs.ext4
mkfs.ext4 -q -E root_owner=0:0 -d $R -F $W/rootfs.ext4

cat > $W/vm.json <<EOF
{"boot-source": {"kernel_image_path": "$T/dl/vmlinux-6.18.65",
                 "boot_args": "console=ttyS0 reboot=k panic=1 pci=off init=/sbin/tinyinit"},
 "drives": [{"drive_id": "rootfs", "path_on_host": "$W/rootfs.ext4", "is_root_device": true, "is_read_only": true}],
 "machine-config": {"vcpu_count": 1, "mem_size_mib": 128}}
EOF
```

No `network-interfaces`: the VM has no network device and so no route anywhere. The disk is read-only.

## E. Start it (your user)

```bash
cd $W
prlimit --nofile=256:256 --core=0:0 -- \
  unshare --user --map-root-user --mount --net --pid --fork --mount-proc -- \
  $T/bin/firecracker --no-api --config-file $W/vm.json
```

**When it works:** the kernel's lines, then `TINYVM-READY uptime=0.8` (or so), then `reboot: Restarting system` and
`Firecracker exiting successfully. exit_code=0`. It takes about a second.

**When it does not,** read the last lines first:
- `Permission denied` on `/dev/kvm`: the ACL of part A is missing (`getfacl -p /dev/kvm`).
- `unshare: ... Operation not permitted`: user namespaces are off on this machine; part B's `userns-ok` did not print.
- `Kernel panic ... VFS: Unable to mount root fs`: the disk is not ext4; part D again.
- no `TINYVM-READY`: busybox is not the static one (`busybox-static-ok` in part B), or the init is not executable.

## F. Test the walls

Each line is a claim of the sandbox; each should hold.

1. **It is your user, not root.** In a second terminal, while part E runs (add `sleep 5;` to the init before `reboot -f` and build
   the disk again to give yourself time): `ps -o user=,pid=,args= -C firecracker` prints your user name.
2. **Root inside the namespace is your user outside.**
   `unshare --user --map-root-user -- cat /proc/self/uid_map` prints `0 <your uid> 1`: uid 0 inside maps to you and nothing else.
3. **No network.** `unshare --user --map-root-user --net -- ip -brief link` shows only `lo`, and it is DOWN.
4. **Its own process list.** `unshare --user --map-root-user --mount --pid --fork --mount-proc -- ps -e` lists about two
   processes, not the machine's.
5. **The ACL is the only door.** As root: `setfacl -x u:<your user> /dev/kvm`; part E now ends with `Permission denied` on
   `/dev/kvm`. As root again: `setfacl -m u:<your user>:rw /dev/kvm`; part E works again.
6. **The disk cannot be written.** Replace the init's `echo` line with these two and build the disk again (part D):
   `touch /written 2>/dev/null && echo WROTE || echo READ-ONLY` and
   `mount -o remount,rw / 2>/dev/null && echo REMOUNTED || echo STAYS-READ-ONLY`.
   Part E prints `READ-ONLY` and `STAYS-READ-ONLY`: the drive is read-only to the guest.

## G. Optional: limits by cgroup (only if your systemd delegates them)

```bash
cat /sys/fs/cgroup/user.slice/user-$(id -u).slice/user@$(id -u).service/cgroup.controllers   # lists memory and cpu?
```

If it does, put `systemd-run --user --scope -p MemoryMax=256M -p CPUQuota=100% --` in front of the `prlimit` of part E.
If it does not, skip this: the VM's own `vcpu_count` and `mem_size_mib` are its limits, and nothing here asks root for more.

## H. Clean up

```bash
rm -rf ~/tinyvm/work           # the disk and the configuration; part D makes them again
rm -rf ~/tinyvm                # everything, downloads included (they need your download again)
```

As root, if you want the machine back as it was: `setfacl -x u:<your user> /dev/kvm` and
`rm -f /etc/udev/rules.d/70-tinyvm-kvm.rules`.

## What to tell me

The part and the line where it stopped, with the last ten lines of output; or, if all of F held, "F 1-6 held" and the
`uptime=` value of three runs. That result goes into row 8640's open points.
