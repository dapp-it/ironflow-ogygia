Step 4: Launch Firecracker inside Linux namespaces

This command starts your Firecracker microVM with additional host-side isolation and resource limits.

The important distinction is that we're creating two layers:

Linux namespaces: Isolate the Firecracker process from parts of the host environment.
KVM microVM: Isolate the guest Linux kernel and its processes from the host.

Let's break down the command.

cd "$W"

prlimit --nofile=256:256 --core=0:0 -- \
  unshare --user --map-root-user --mount --net --pid --fork --mount-proc -- \
  "$T/bin/firecracker" --no-api --config-file "$W/vm.json"

1. Change to the working directory
cd "$W"


This enters:

~/tinyvm/work


The working directory contains:

work/
├── rootfs/
├── rootfs.ext4
└── vm.json


This does not isolate Firecracker's filesystem access. It merely changes the current directory.

2. Apply process resource limits
prlimit --nofile=256:256 --core=0:0 --


prlimit configures Linux resource limits for the command that follows.

--nofile=256:256

Limits the number of open file descriptors.

The syntax is:

soft_limit:hard_limit


Here:

Soft limit: 256
Hard limit: 256

File descriptors represent resources such as:

Open files.
Sockets.
Pipes.
Device handles.

This limits how many descriptors the Firecracker process can open.

It does not limit the total amount of disk space the process can consume.

--core=0:0

Disables core dumps through the process's RLIMIT_CORE setting.

A core dump is a memory snapshot that may be produced when a program crashes.

Disabling core dumps helps reduce accidental exposure of sensitive memory contents.

It is not a complete guarantee against every mechanism that could capture process memory.

The first --
prlimit ... -- unshare ...


Marks the end of options for prlimit.

Everything after it is the command to execute.

3. Create Linux namespaces
unshare --user --map-root-user --mount --net --pid --fork --mount-proc


This creates new Linux namespaces for the Firecracker process.

Namespaces provide different views of system resources.

Option	Namespace	Purpose
--user	User	Create a separate user-identity namespace
--map-root-user	User mapping	Map the invoking user to UID 0 inside the namespace
--mount	Mount	Isolate mount-table changes
--net	Network	Create a separate network namespace
--pid	PID	Create a separate process-ID namespace
--fork	Process creation	Fork so the child enters the new PID namespace
--mount-proc	Mount/proc	Mount a /proc view appropriate to the new PID namespace

Let's examine the security implications.

3.1 User namespace
--user --map-root-user


Suppose your host user is:

sandboxvm
UID 1001


Inside the new user namespace, the process sees itself as:

root
UID 0


But this does not mean it becomes host root.

The mapping is conceptually:

Host UID 1001
      |
      v
Namespace UID 0


This allows some namespace-management operations without granting full root privileges on the host.

Security consideration: User namespaces expand the kernel interfaces available to an unprivileged process. They are useful isolation mechanisms, but they also increase the importance of keeping the host kernel patched.

Important KVM detail

Access to /dev/kvm is still governed by the host device permissions and KVM's security checks.

Being UID 0 inside a user namespace does not automatically grant access to /dev/kvm.

Your earlier ACL grant may therefore still be necessary.

3.2 Mount namespace
--mount


Creates a separate mount namespace.

Mount changes made inside it do not automatically alter the host's mount table.

However:

A mount namespace does not automatically hide the host filesystem.

Unless we additionally use a restricted root filesystem, chroot, pivot_root, or Firecracker's jailer, the process can still see host paths that remain mounted.

This is an important limitation of your current command.

3.3 Network namespace
--net


Creates a new network namespace.

Initially, it normally contains no configured external network interface.

This means Firecracker does not automatically have access to the host's normal network interfaces.

For your first sandbox test, that is desirable.

However, network namespaces are not a substitute for seccomp, filesystem isolation, or comprehensive egress controls.

3.4 PID namespace
--pid --fork


Creates a new process-ID namespace.

--fork is necessary because a new PID namespace applies to subsequently created child processes.

The Firecracker process will typically appear as PID 1 inside that namespace.

This limits its view of host processes through a correctly mounted /proc.

It does not, by itself, prevent all interactions with host resources.

3.5 Mount /proc
--mount-proc


Mounts a new /proc filesystem appropriate to the PID namespace.

This helps ensure that process listings reflect the new namespace rather than the host's process namespace.

Notice that this is separate from the /proc mounted by tinyinit inside the microVM.

We now have:

Host Linux /proc.
Firecracker namespace /proc.
Guest Linux /proc.

These are distinct contexts.

4. Start Firecracker
"$T/bin/firecracker" --no-api --config-file "$W/vm.json"

--no-api

Disables Firecracker's API server.

Normally, Firecracker exposes a local API over a Unix domain socket for configuring and controlling the VM.

With --no-api, Firecracker does not expose that API.

This reduces the available management interface.

--config-file
--config-file "$W/vm.json"


Loads the VM configuration we created earlier.

It specifies:

Guest kernel.
Root filesystem.
Boot arguments.
Number of vCPUs.
Guest memory.

Firecracker then attempts to initialize and start the microVM.

5. What happens during execution?

The intended sequence is:

prlimit applies process limits.
unshare creates the requested namespaces.
The invoking user is mapped to root inside the new user namespace.
A child process enters the new PID namespace.
/proc is mounted for that namespace.
Firecracker starts.
Firecracker attempts to access /dev/kvm.
KVM creates the virtual machine.
Firecracker loads the guest kernel and attaches the root filesystem.
The guest kernel boots.
/sbin/tinyinit executes.
The guest prints its readiness message.
The guest reboots or shuts down, depending on your init script.

If your original tinyinit still contains:

reboot -f


the guest may reboot repeatedly.

For a one-shot test, I recommend using poweroff -f instead.

6. Important: This command may fail

There are several potential failure points.

A. User namespaces are disabled

You might see:

unshare: unshare failed: Operation not permitted


Possible causes include:

Unprivileged user namespaces are disabled.
A container runtime blocks namespace creation.
A security policy restricts unshare.

Do not immediately solve this by running the entire command with sudo.

That could weaken the security boundary.

B. Firecracker cannot access KVM

You might see a permission error involving:

/dev/kvm


Check:

ls -l /dev/kvm
getfacl -p /dev/kvm


Remember that an ACL for sandboxvm is separate from membership in the kvm group.

C. Firecracker cannot find its kernel or disk

Check:

ls -l "$T/dl/vmlinux-6.18.65"
ls -l "$W/rootfs.ext4"

D. The guest fails to boot

Potential causes include:

Missing kernel filesystem support.
Incorrect root-device configuration.
Missing BusyBox interpreter.
Incorrect boot arguments.
Guest kernel incompatibility.
7. What security does this actually provide?
Security control	Status
Separate user identity	Yes, through user namespace
Isolated process-ID namespace	Yes
Separate network namespace	Yes
Separate mount namespace	Yes
Restricted file-descriptor count	Yes
Core dump limit	Yes
KVM guest isolation	Yes, if VM starts successfully
Host filesystem hidden	No
Host filesystem read-only	No
CPU time limit	No
Host memory limit	No
Explicit cgroup isolation	No
Explicit privilege dropping	No
Independently verified seccomp policy	No
Firecracker jailer	Not used

The distinction between guest memory and host memory limits is important.

Your VM configuration specifies:

"mem_size_mib": 128


This allocates 128 MiB of guest memory.

It does not impose a strict 128 MiB memory limit on the entire Firecracker host process.

For that, we need cgroups.

8. What I would improve for production

Because your goal is to run untrusted code securely, I would not treat this command as the final sandbox.

I recommend adding:

Firecracker jailer: Restrict the Firecracker process's filesystem and execution environment.
cgroups v2: Enforce CPU, memory, and process limits.
Restricted filesystem: Expose only required kernel, disk, and runtime files.
Seccomp: Verify and enforce syscall restrictions.
Dedicated service identity: Run the VMM under a tightly controlled host identity.
Immutable guest root filesystem: Prevent persistent modifications.
Execution timeout: Terminate workloads exceeding their allotted time.
Audit logging: Record VM creation, execution, termination, and failures.

These should be enforced by your trusted controller rather than configured by untrusted workloads.

9. What I recommend doing next

Before changing the command, test the namespace setup independently:

unshare --user --map-root-user --mount --net --pid --fork --mount-proc \
  sh -c 'id; echo "PID=$$"; ip link show; ls /proc | head'


This helps establish that the namespace configuration works before introducing Firecracker.

Then check KVM access:

test -r /dev/kvm && echo "KVM readable"
test -w /dev/kvm && echo "KVM writable"


Finally, execute your Firecracker command.

One caveat: Namespace creation and KVM access can interact with host security policies. If Firecracker fails after unshare, we should inspect the exact error rather than disabling security controls.

Our next milestone

Once the VM boots and prints TINYVM-READY, we should implement cgroups v2 resource limits and a restricted host filesystem, then test that the microVM cannot access unauthorized host resources.

That is the next meaningful step toward the secure execution sandbox you want to build.


Step 3: Building a Minimal Linux Root Filesystem for Firecracker

This script creates a minimal Linux filesystem, packages it into a 16 MiB ext4 disk image, and prepares the configuration for your first Firecracker microVM.

The interesting part is that we're building a tiny operating environment ourselves, without installing Ubuntu, Debian, or another full Linux distribution.

When everything works, the microVM will:

Boot its Linux kernel.
Mount /proc.
Print a message containing its uptime.
Reboot immediately.

Let's go through it step by step.

1. Define the working directories
W=$T/work
R=$W/rootfs


Remember our earlier variable:

T=$HOME/tinyvm


Therefore:

T = /home/<username>/tinyvm
W = /home/<username>/tinyvm/work
R = /home/<username>/tinyvm/work/rootfs


These variables make the script easier to maintain.

T: Main Firecracker project directory.
W: Working directory.
R: Directory containing the guest's root filesystem.

Important: These variables must be defined in your current shell session.

2. Create the Linux root filesystem
rm -rf $R
mkdir -p $R/bin $R/sbin $R/proc $R/dev

First command
rm -rf $R


Deletes the existing root filesystem directory.

-r: Recursive deletion.
-f: Force deletion without confirmation.

⚠️ Security warning: Never use this command with an unverified or empty variable.

A safer version is:

R="$HOME/tinyvm/work/rootfs"

if [ -d "$R" ]; then
    rm -rf -- "$R"
fi


This is still destructive, but the target path is explicitly defined.

Second command
mkdir -p $R/bin $R/sbin $R/proc $R/dev


Creates:

Directory	Purpose
/bin	Executable programs
/sbin	System administration programs
/proc	Mount point for the process information filesystem
/dev	Device files

These directories will exist inside the guest VM, not as additional host system directories.

3. Add BusyBox
cp /bin/busybox $R/bin/busybox


BusyBox is a collection of common Unix utilities packaged into one executable.

Instead of installing many separate programs, we use one binary.

For example, BusyBox can provide:

sh
mount
cut
echo
reboot

This is particularly useful for microVMs because it keeps the filesystem small.

Why did we install busybox-static earlier?

Because a statically linked BusyBox does not require the guest to contain the usual shared libraries and dynamic linker.

Check it:

file /bin/busybox


You should see something indicating a statically linked executable.

If it is dynamically linked, the guest may fail to start because the required libraries are missing.

4. Create BusyBox command links
for a in sh mount cut echo reboot; do
    ln -s busybox $R/bin/$a
done


This is a shell loop.

It iterates over:

sh
mount
cut
echo
reboot


For each command, it creates a symbolic link pointing to busybox.

The resulting directory looks like:

/bin/
├── busybox
├── sh     -> busybox
├── mount  -> busybox
├── cut    -> busybox
├── echo   -> busybox
└── reboot -> busybox

Why does this work?

BusyBox examines the name under which it was invoked.

For example:

/bin/mount


actually executes BusyBox's mount functionality.

Likewise:

/bin/reboot


executes its reboot functionality.

This allows one executable to provide multiple commands.

5. Create the guest initialization program

This is the most important part.

cat > $R/sbin/tinyinit <<'EOF'
#!/bin/sh
mount -t proc proc /proc
echo "TINYVM-READY uptime=$(cut -d' ' -f1 /proc/uptime)"
reboot -f
EOF


This creates a shell script at:

/sbin/tinyinit


inside the guest filesystem.

What does cat > ... <<'EOF' mean?

This is a shell here-document.

Everything between:

<<'EOF'


and:

EOF


is written into the target file.

The quoted delimiter prevents the host shell from expanding variables or executing command substitutions while creating the file.

That matters because:

$(cut -d' ' -f1 /proc/uptime)


must run inside the guest, not on your host.

6. Understand the initialization script
Line 1
#!/bin/sh


Tells Linux to execute the script using /bin/sh.

In our guest, /bin/sh points to BusyBox.

Line 2
mount -t proc proc /proc


Mounts the proc pseudo-filesystem.

/proc exposes kernel and process information.

For example:

/proc/uptime
/proc/meminfo
/proc/cpuinfo


Without mounting /proc, the next command would not be able to read /proc/uptime.

Line 3
echo "TINYVM-READY uptime=$(cut -d' ' -f1 /proc/uptime)"


Prints a readiness message.

Let's break down the command substitution:

cut -d' ' -f1 /proc/uptime

-d' ': Use a space as the delimiter.
-f1: Select the first field.
/proc/uptime: Read the guest kernel's uptime.

Example output:

TINYVM-READY uptime=0.42


The number is the guest's uptime in seconds.

Important: This message proves that the guest reached the initialization script. It does not prove that the sandbox is secure.

Line 4
reboot -f


Forces a reboot.

Because the guest is intentionally minimal, we are not running a full init system such as systemd.

The -f option requests an immediate reboot rather than an orderly shutdown.

One practical improvement: For a one-shot boot test, use poweroff -f instead. That avoids a potential reboot loop.

You would also need to add the BusyBox poweroff link.

7. Make the initialization script executable
chmod 0755 $R/sbin/tinyinit


Permissions:

Identity	Permissions
Owner	Read, write, execute
Group	Read, execute
Others	Read, execute

The executable bit is required because Linux will execute this script as the guest's init process.

8. Create a 16 MiB virtual disk
rm -f $W/rootfs.ext4
truncate -s 16M $W/rootfs.ext4

First command

Deletes any existing disk image.

Second command
truncate -s 16M


Creates a file with a logical size of 16 MiB.

This file will become the guest's virtual disk.

It may initially be sparse, meaning it does not necessarily consume the full 16 MiB of physical disk space.

9. Format the disk as ext4
mkfs.ext4 -q -E root_owner=0:0 -d $R -F $W/rootfs.ext4


This is where the directory tree becomes a usable filesystem image.

Option	Meaning
mkfs.ext4	Create an ext4 filesystem
-q	Quiet mode
-E root_owner=0:0	Set the filesystem root directory owner to UID 0, GID 0
-d $R	Populate the filesystem from the prepared directory
-F	Force filesystem creation on the specified file

The result is:

rootfs.ext4


containing:

/
├── bin/
│   ├── busybox
│   ├── sh
│   ├── mount
│   ├── cut
│   ├── echo
│   └── reboot
├── sbin/
│   └── tinyinit
├── proc/
└── dev/

Why ext4?

The guest Linux kernel can mount this image as its root filesystem, provided the necessary block-device and ext4 support is available.

Security benefit

We can later configure Firecracker to expose this image as read-only.

That prevents the guest from modifying the backing root filesystem through its normal block-device interface.

It does not prevent the guest from attempting attacks against the virtual machine monitor or host kernel.

10. Create the Firecracker configuration
cat > $W/vm.json <<EOF
{
  "boot-source": {
    "kernel_image_path": "$T/dl/vmlinux-6.18.65",
    "boot_args": "console=ttyS0 reboot=k panic=1 pci=off init=/sbin/tinyinit"
  },
  "drives": [
    {
      "drive_id": "rootfs",
      "path_on_host": "$W/rootfs.ext4",
      "is_root_device": true,
      "is_read_only": true
    }
  ],
  "machine-config": {
    "vcpu_count": 1,
    "mem_size_mib": 128
  }
}
EOF


Unlike the previous here-document, EOF is not quoted.

Therefore, the host shell expands:

$T
$W


before writing the JSON file.

This is intentional because Firecracker needs absolute paths to the kernel and disk image.

11. Understand the VM configuration
Boot source
"boot-source": {
  "kernel_image_path": "...",
  "boot_args": "console=ttyS0 reboot=k panic=1 pci=off init=/sbin/tinyinit"
}

Kernel image
"kernel_image_path": "..."


Specifies the guest Linux kernel.

Boot arguments
Argument	Purpose
console=ttyS0	Send kernel console output to the first serial console
reboot=k	Request keyboard-controller-style reboot behavior
panic=1	Reboot one second after a kernel panic
pci=off	Disable PCI subsystem initialization
init=/sbin/tinyinit	Execute our custom initialization script

The last argument is particularly important.

Instead of launching systemd, Linux launches:

/sbin/tinyinit


as PID 1.

Root filesystem
"drives": [
  {
    "drive_id": "rootfs",
    "path_on_host": "...",
    "is_root_device": true,
    "is_read_only": true
  }
]


This tells Firecracker:

Attach the ext4 image.
Treat it as the guest's root device.
Expose it as read-only.

Because the root filesystem is read-only, your initialization script must not depend on writing to it.

Our script only mounts /proc, reads uptime, prints a message, and reboots.

Machine configuration
"machine-config": {
  "vcpu_count": 1,
  "mem_size_mib": 128
}


This creates a microVM with:

1 virtual CPU
128 MiB RAM

That is sufficient for a basic BusyBox boot test.

It is not sufficient for running your legal language models.

Later, we will configure different resource profiles for different workloads.

12. What happens when Firecracker starts?

The intended boot sequence is:

Firecracker opens /dev/kvm.
It creates a KVM virtual machine.
It allocates 128 MiB of guest memory.
It configures one virtual CPU.
It loads the guest Linux kernel.
It attaches rootfs.ext4.
Linux mounts the root filesystem.
Linux executes /sbin/tinyinit.
BusyBox mounts /proc.
The guest prints TINYVM-READY.
The guest requests a reboot.

No network interface is configured.

No host directory is explicitly shared with the guest.

13. Important security observations

For our sandbox project, several details matter.

Area	Current state	Recommendation
Guest root filesystem	Read-only	Keep it read-only
Network	Not configured	Keep disabled initially
CPU	1 vCPU	Appropriate for first test
Memory	128 MiB	Appropriate for first test
Guest user	PID 1 runs as root	Acceptable for this boot experiment
Host privileges	Not yet specified	Run Firecracker with minimal host privileges
Filesystem isolation	Not yet enforced	Add jailer and filesystem restrictions
Resource isolation	Partially configured	Add cgroups and execution timeouts
Artifact verification	Not yet established	Verify kernel and Firecracker provenance
Syscall filtering	Not yet independently verified	Review Firecracker's seccomp configuration
One subtle point: Guest root is not host root

The initialization script runs as root inside the guest.

That does not automatically make it root on the host.

The VM boundary is what separates the two environments.

However, this boundary depends on the security of Firecracker, KVM, the host kernel, and the surrounding configuration.

14. What I would improve before the first boot

I recommend three small changes.

A. Use safer variable handling
T="$HOME/tinyvm"
W="$T/work"
R="$W/rootfs"


Quote variables in subsequent commands.

B. Shut down instead of rebooting

Add:

ln -s busybox "$R/bin/poweroff"


Change the final line of tinyinit to:

poweroff -f


This makes the test finish cleanly rather than repeatedly rebooting.

C. Explicitly specify the root device

For a Firecracker virtio block root filesystem, consider adding:

root=/dev/vda ro


to the kernel boot arguments.

For example:

console=ttyS0 root=/dev/vda ro reboot=k panic=1 pci=off init=/sbin/tinyinit


This makes the intended root filesystem explicit.

Next step

Before launching Firecracker, verify that the image and configuration exist:

ls -lh "$W/rootfs.ext4" "$W/vm.json"


Validate the JSON:

python3 -m json.tool "$W/vm.json"


Inspect the filesystem:

sudo debugfs -R "ls -l /sbin" "$W/rootfs.ext4"


We should also verify that the guest kernel supports the required virtio block device and ext4 filesystem.

The next logical step is launching this microVM with Firecracker, observing the TINYVM-READY message, and confirming that it shuts down without accessing the host filesystem or network.

Step 2: Download Firecracker and the Linux kernel

These commands prepare the files needed to run a Firecracker microVM on your Linux machine.

We are downloading two main components:

Firecracker v1.19.0: The virtual machine monitor (VMM).
Linux kernel 6.18.65: The kernel that will run inside our microVM.

Let's examine each command, including the security implications.

1. Create the directory structure
T=~/tinyvm
mkdir -p $T/dl $T/bin $T/work
cd $T/dl

What does T=~/tinyvm do?

It creates a shell variable:

T=~/tinyvm


~ represents the current user's home directory.

For example, if your username is sandboxvm, the path becomes:

/home/sandboxvm/tinyvm

What does mkdir -p do?
mkdir -p $T/dl $T/bin $T/work


It creates three directories:

Directory	Purpose
dl	Store downloaded files
bin	Store executable binaries
work	Store temporary VM configuration and working files

The -p option creates missing parent directories and does not fail if a directory already exists.

What does cd $T/dl do?

It changes your current working directory to:

~/tinyvm/dl


All subsequent downloads will be saved there.

Security recommendation: Use quoted variables:

T="$HOME/tinyvm"

mkdir -p "$T/dl" "$T/bin" "$T/work"
cd "$T/dl"


This prevents problems with spaces or special characters in paths.

2. Define the download locations
R=https://github.com/firecracker-microvm/firecracker/releases/download/v1.19.0


R stores the base URL for the Firecracker release.

K=https://s3.amazonaws.com/spec.ccfc.min/firecracker-ci/20261216-389b9d58e0cc-0/x86_64


K stores the base URL for the Linux kernel artifacts.

These are shell variables, not environment variables exported to child processes.

Why use variables?

Instead of repeating long URLs, you can reference them:

$R/firecracker-v1.19.0-x86_64.tgz


This makes scripts easier to maintain.

3. Download Firecracker
curl -fsSL -o firecracker-v1.19.0-x86_64.tgz \
  "$R/firecracker-v1.19.0-x86_64.tgz"

Understanding the options
Option	Meaning
-f	Fail when the server returns an HTTP error
-s	Run silently
-S	Show errors even when silent mode is enabled
-L	Follow HTTP redirects
-o	Save the response to a specified filename

The result should be:

~/tinyvm/dl/firecracker-v1.19.0-x86_64.tgz


This archive should contain Firecracker release binaries.

Do not extract and execute it before verifying its authenticity and integrity.

4. Download the Linux kernel
curl -fsSL -o vmlinux-6.18.65 \
  "$K/vmlinux-6.18.65"


This downloads a Linux kernel image intended for use as a guest kernel.

Firecracker uses a guest kernel to boot the microVM.

The guest kernel is different from the kernel running on your Linux host.

Host versus guest
Component	Purpose
Host Linux kernel	Runs your physical machine and provides KVM
Firecracker	Creates and manages the microVM
Guest Linux kernel	Runs inside the microVM
Guest root filesystem	Provides programs and files inside the microVM

At this point, we have not downloaded or created a guest root filesystem.

That comes later.

5. Download the kernel configuration
curl -fsSL -o vmlinux-6.18.65.config \
  "$K/vmlinux-6.18.65.config"


This downloads the kernel build configuration.

It can tell us which kernel features were enabled when the guest kernel was compiled.

For example, later we can inspect:

grep '^CONFIG_VIRTIO' vmlinux-6.18.65.config


VirtIO support is relevant because Firecracker uses paravirtualized devices for functions such as block storage and networking.

The configuration file is useful for auditing and troubleshooting.

6. Calculate SHA-256 checksums
sha256sum \
  firecracker-v1.19.0-x86_64.tgz \
  vmlinux-6.18.65 \
  vmlinux-6.18.65.config


This calculates a SHA-256 digest for each downloaded file.

Example output format:

<64-character-hash>  firecracker-v1.19.0-x86_64.tgz
<64-character-hash>  vmlinux-6.18.65
<64-character-hash>  vmlinux-6.18.65.config

Important security distinction

Calculating a checksum does not prove that a file is trustworthy.

It only identifies the bytes you downloaded.

To verify integrity, compare the calculated digest against an independently trusted checksum or a verified release signature.

For Firecracker, we should use the release's official verification materials.

For the guest kernel, we should establish its provenance and verify it against a trusted artifact manifest.

Do not assume the kernel is trustworthy merely because it was downloaded from an S3 URL.

7. What should exist after these commands?

Your directory structure should look like:

tinyvm/
├── bin/
├── dl/
│   ├── firecracker-v1.19.0-x86_64.tgz
│   ├── vmlinux-6.18.65
│   └── vmlinux-6.18.65.config
└── work/


You can verify:

ls -lh "$T/dl"


Inspect the downloaded files:

file "$T/dl/"*


And inspect the archive without extracting it:

tar -tzf "$T/dl/firecracker-v1.19.0-x86_64.tgz"


This lists its contents.

8. Security considerations for our sandbox

Because security is your highest priority, I would enforce these rules before proceeding.

Security control	Recommendation
Firecracker version	Pin the exact release
Guest kernel	Pin the exact image and configuration
Checksums	Verify against trusted published values
Download permissions	Use a dedicated, non-root user
Firecracker execution	Never run as root unless a specific setup operation requires it
KVM access	Grant only to the trusted VM-management identity
Network	Disabled by default
Guest filesystem	Minimal, isolated, and preferably immutable
Resource limits	Explicit CPU and memory limits
Host filesystem	Never mount arbitrary host directories into the guest

For the first microVM, we should use:

One virtual CPU.
128 MiB or 256 MiB of memory.
No network interface.
A minimal BusyBox-based root filesystem.
No host filesystem sharing.

These are initial test settings, not production limits.

9. Recommended verification commands

Before extracting anything, run:

cd "$HOME/tinyvm/dl"

ls -lh

file firecracker-v1.19.0-x86_64.tgz
file vmlinux-6.18.65

tar -tzf firecracker-v1.19.0-x86_64.tgz

sha256sum \
  firecracker-v1.19.0-x86_64.tgz \
  vmlinux-6.18.65 \
  vmlinux-6.18.65.config

What we want to establish
All downloads completed successfully.
The Firecracker archive is valid.
The kernel file has the expected format.
The kernel configuration exists.
We have recorded the downloaded files' hashes.
We can verify their provenance before execution.

Next step: After these checks, we'll extract the Firecracker binary, verify it, and prepare a minimal guest root filesystem.

We should not start Firecracker until the downloaded artifacts have passed the integrity and provenance checks.
