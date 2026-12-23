# A tiny VM with Firecracker: get it, register it, build its disk, start it in a jail

**Out of spec since 2026-12-21 (owner): no sandbox of ours, and nothing in the stack, uses root or sudo.** Section 5's
start with `sudo jailer` was the first smoke run and stays here only as a record. The jailer is a bring-your-own option for an
operator whose own security policy asks for it; our start runs as an ordinary user and is being proven under row 8640.
That user reaches `/dev/kvm` and `/dev/vhost-vsock` through one ACL entry each (`setfacl -m u:<user>:rw`), granted by the
box's preparation at every start (the container's `/dev` is made new each time); not a group, which would admit every member,
and never sudo in the stack (owner 2026-12-21: "instead 100% leverage of acl").

Row 8640, first proof of the tiny VM (design: [DESIGN_WALLS_AND_HOOKS.md](../business/designs/DESIGN_WALLS_AND_HOOKS.md), section 5).
Every command below ran on the team's Codespace on 2026-12-21. The measurements of start time, memory and the attack
drill are still open; section 8 says which.

**Why.** Code we did not write gets a wall of its own: its own kernel, no route out, one declared door, a user that owns
nothing. The rules are the ones every wall of ours keeps (non-root, read-only, limits, pinned and listed, no internet,
every connection declared). A tiny VM is the strongest of our walls: our closed box, then gVisor inside it, then this.
The images stay our package; only the runtime changes.

**Who may do what.**
- Downloading Firecracker or a kernel needs the owner's yes, each time. What lands is registered before anything uses it (section 2).
- (Out of spec, see the top.) Only the jailer starts as root, to build the jail. The VM runs as a user id that owns nothing. `/dev/kvm` is never opened to
  the operator's own user: the jailer makes it inside the jail for that one VM.
- Nothing here publishes a port. The VM in this guide has no network device at all.

## 0. What the host needs

```bash
ls -l /dev/kvm /dev/vhost-vsock            # both must exist; /dev/kvm belongs to a group the operator is NOT in, and stays so
grep -c -wE 'vmx|svm' /proc/cpuinfo        # > 0: the processor can run VMs (a Codespace is a VM itself: tiny VMs run nested)
stat -fc %T /sys/fs/cgroup                 # cgroup2fs: the jailer is started with --cgroup-version 2
sudo -n true && echo sudo-ok               # the jailer needs root to build the jail
command -v mkfs.ext4 docker curl sha256sum
```

## 1. Get the files (only with the owner's yes)

The release comes from Firecracker's GitHub page; the kernel is the newest one in Firecracker's own CI bucket, the way its
getting-started guide for v1.19.0 takes it (`docs/getting-started.md`, "Getting a rootfs and Guest Kernel Image").
Read the sizes and digests first, then download into a new, empty folder outside git.

```bash
TINYVM=/workspaces/.wq-agent-state/tinyvm          # outside git; survives a Codespace stop (never /tmp: it is wiped then)
D=$TINYVM/dl; mkdir -p "$D"; cd "$D"

# what the maker publishes: name, size, sha256
curl -fsSL https://api.github.com/repos/firecracker-microvm/firecracker/releases/tags/v1.19.0 \
  | python3 -c "import sys,json; [print(a['name'], a['size'], a.get('digest','')) for a in json.load(sys.stdin)['assets'] if 'x86_64' in a['name']]"
S3=https://s3.amazonaws.com/spec.ccfc.min
P=$(curl -fsSL "$S3?list-type=2&prefix=firecracker-ci/&delimiter=/" | grep -oP "(?<=<Prefix>)firecracker-ci/[0-9]{8}-[^/]+/(?=</Prefix>)" | sort | tail -1)
curl -fsSL "$S3?list-type=2&prefix=${P}x86_64/vmlinux-"     # each kernel's <Key> and <Size>; the bucket gives no sha256

# the download
R=https://github.com/firecracker-microvm/firecracker/releases/download/v1.19.0
curl -fsSL -o firecracker-v1.19.0-x86_64.tgz            $R/firecracker-v1.19.0-x86_64.tgz
curl -fsSL -o firecracker-v1.19.0-x86_64.tgz.sha256.txt $R/firecracker-v1.19.0-x86_64.tgz.sha256.txt
curl -fsSL -o vmlinux-6.18.65        "$S3/${P}x86_64/vmlinux-6.18.65"
curl -fsSL -o vmlinux-6.18.65.config "$S3/${P}x86_64/vmlinux-6.18.65.config"

# check: the archive against both published digests, the kernel against the listed size
cat firecracker-v1.19.0-x86_64.tgz.sha256.txt; sha256sum firecracker-v1.19.0-x86_64.tgz vmlinux-6.18.65
stat -c %s vmlinux-6.18.65
```

Taken on 2026-12-21 (CI folder `firecracker-ci/20261216-389b9d58e0cc-0/`):

| File | Bytes | sha256 |
|---|---|---|
| firecracker-v1.19.0-x86_64.tgz | 7,848,623 | `400ed33374acad0ab938d0462bfcc4b86a972ea0ae36c8caaab2cf9dc9df5d4a` (as GitHub publishes it) |
| vmlinux-6.18.65 | 27,947,464 | `7f8ba4d0787cdd4167530c686a041943b999afc1157eaf558240541a679f1030` (computed; the size is the bucket's) |
| vmlinux-6.18.65.config | 103,000 | `014085af24ebb9b284e54acc76ce1750c46b72c3987b67765487bb9c940acc07` (computed) |

A digest or size that differs: stop, delete the folder, tell the owner. Nothing from it runs.

## 2. Register it before anything uses it

```bash
cd <a checkout of the repository>
node scripts/file-registry.mjs list "$TINYVM/dl" "$TINYVM/REGISTRY-dl.txt"     # file by file with sha256, outside the repository
```

Then a `counted` line in [docs/registry/outside.yaml](../registry/outside.yaml) names the folder, the day, the number of files and
megabytes, and what it holds (in general words), and `node scripts/file-registry.mjs check` is green.

## 3. Unpack and check the parts

```bash
mkdir -p "$TINYVM/unpack" "$TINYVM/bin"
tar -xzf "$TINYVM/dl/firecracker-v1.19.0-x86_64.tgz" -C "$TINYVM/unpack"
(cd "$TINYVM/unpack/release-v1.19.0-x86_64" && sha256sum -c SHA256SUMS)     # 17 files, every one OK
rm -f "$TINYVM/unpack/release-v1.19.0-x86_64/"*.debug                         # debug symbols, 13 MB: not needed, the archive has them
cp "$TINYVM/unpack/release-v1.19.0-x86_64/firecracker-v1.19.0-x86_64" "$TINYVM/bin/firecracker"
cp "$TINYVM/unpack/release-v1.19.0-x86_64/jailer-v1.19.0-x86_64"      "$TINYVM/bin/jailer"
"$TINYVM/bin/firecracker" --version; "$TINYVM/bin/jailer" --version            # Firecracker v1.19.0, Jailer v1.19.0
grep -E '^CONFIG_(VIRTIO_VSOCKETS|VIRTIO_BLK|EXT4_FS)=' "$TINYVM/dl/vmlinux-6.18.65.config"   # all three =y: the one door (vsock), the disk, its file system
```

## 4. Build the root disk from an image we already have

No download: the disk is made from a pinned image on the host. Its init says when the guest is up and stops the VM
(Firecracker ends when the guest reboots). The disk can be rebuilt at any time, so it may live in `/tmp`.

```bash
W=/tmp/tinyvm; R=$W/rootfs-src; sudo rm -rf "$R"; mkdir -p "$W" "$R"
cid=$(docker create alpine:3.20 /bin/true); docker export "$cid" | sudo tar -x -C "$R"; docker rm -f "$cid"
sudo tee "$R/sbin/tinyinit" >/dev/null <<'EOF'
#!/bin/sh
mount -t proc proc /proc
echo "TINYVM-READY uptime=$(cut -d' ' -f1 /proc/uptime)"
reboot -f
EOF
sudo chmod 0755 "$R/sbin/tinyinit"
truncate -s 64M "$W/rootfs.ext4"; sudo mkfs.ext4 -q -d "$R" -F "$W/rootfs.ext4"; sudo rm -rf "$R"

cat > "$W/vm.json" <<'EOF'
{"boot-source": {"kernel_image_path": "vmlinux", "boot_args": "console=ttyS0 reboot=k panic=1 pci=off init=/sbin/tinyinit"},
 "drives": [{"drive_id": "rootfs", "path_on_host": "rootfs.ext4", "is_root_device": true, "is_read_only": true}],
 "machine-config": {"vcpu_count": 1, "mem_size_mib": 128}}
EOF
```

The configuration has no `network-interfaces`: the VM has no network device, so it has no route anywhere. The root disk
is read-only.

## 5. Start it in a jail (record of the first smoke run, out of spec: uses sudo)

The jailer builds a folder of its own (`<base>/firecracker/<id>/root`), makes `/dev/kvm` inside it for this VM only, moves
into it, drops to the given user and group, and starts Firecracker there. The user id must own nothing on the host
(`getent passwd 64123` prints nothing).

```bash
BASE=$W/jail; ID=smoke1; J=$BASE/firecracker/$ID/root
sudo rm -rf "$BASE/firecracker/$ID"; sudo mkdir -p "$J"
sudo cp "$TINYVM/dl/vmlinux-6.18.65" "$J/vmlinux"; sudo cp "$W/rootfs.ext4" "$W/vm.json" "$J/"
sudo chown 64123:64123 "$J/vmlinux" "$J/rootfs.ext4" "$J/vm.json"
sudo "$TINYVM/bin/jailer" --id "$ID" --exec-file "$TINYVM/bin/firecracker" --uid 64123 --gid 64123 \
  --chroot-base-dir "$BASE" --cgroup-version 2 -- --config-file vm.json --no-api
```

**What you see when it works:** the kernel's lines on the console, then `TINYVM-READY uptime=0.81`, then
`reboot: Restarting system` and `Firecracker exiting successfully. exit_code=0`. On 2026-12-21, nested in the Codespace,
the guest reached its init 0.81 s after the kernel started, and the whole run took 1.3 s, the jail and the console included
(one run, beside an image build: not a measurement).

**When it does not:** read the log before anything else.
- `Permission denied` on `/dev/kvm`: the jailer did not run as root, or the host has no `/dev/kvm`.
- a jailer error about the folder: a jail of the same id is still there; remove `$BASE/firecracker/$ID` first.
- `Kernel panic ... VFS: Unable to mount root fs`: the disk is not ext4 or the kernel misses `CONFIG_EXT4_FS`.
- the guest never prints `TINYVM-READY`: the init is missing or not executable (`init=` in `boot_args`).

## 6. Clean up

```bash
sudo rm -rf "$W/jail/firecracker/smoke1"        # one jail per run; the VM is gone when Firecracker exits
```

The files in `$TINYVM` stay (they need the owner's yes to come again). `/tmp/tinyvm` may go at any time.

## 7. Rules that hold here

- No lab or world job runs beside a build, deploy or tag gate: the measurements of section 8 wait for a quiet machine.
- Every VM gets its own jail id and its own user id that owns nothing; never the operator's user, never root.
- No VM gets a network device. A connection is one declared door (vsock), section 8.
- A newer Firecracker or kernel is a new download: the owner's yes, sections 1 and 2 again.

## 8. Still open (row 8640)

1. Measure on a quiet machine: start to `TINYVM-READY`, memory per VM, CPU at idle, ten at once; medians of 7, taken in turns.
2. The drill's 21 attacks (`experiments/agentic/showcase-poc/lab/drill.yaml`) inside the tiny VM, beside our box and gVisor.
3. The one door: a vsock device, the host side answering for one declared target, nothing else reachable.
4. One FireFly part (dataexchange-https or IPFS) from its pinned image in a tiny VM, reached through that door only.
