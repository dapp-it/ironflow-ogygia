Landlock: Another Security Layer for Your Firecracker Sandbox

Landlock is a Linux security mechanism that allows a process to restrict its own access to filesystems and certain network operations.

For your security-focused sandbox, I would seriously consider using it.

Landlock is especially interesting because it allows an unprivileged process to apply additional restrictions without requiring root privileges.

1. What problem does Landlock solve?

Imagine your Firecracker process runs as sandboxvm.

That user can potentially access:

/home/sandboxvm/
/tmp/
/etc/
/proc/
/dev/kvm


Even if Firecracker runs inside a mount namespace, it may still have access to host files visible within that namespace.

Landlock lets us define rules such as:

Firecracker may read its kernel image, read its root filesystem, access the required KVM device, and write only to an explicitly approved working directory.

Everything else covered by the Landlock policy is denied.

This follows the principle of least privilege.

2. How Landlock works

Landlock is a Linux Security Module (LSM).

It allows a process to establish restrictions on itself and its descendants.

A simplified sequence is:

Trusted Launcher
      |
      v
Create Landlock Ruleset
      |
      v
Define Allowed Paths
      |
      v
Apply Restrictions
      |
      v
Execute Firecracker
      |
      v
Firecracker inherits restrictions


Once enforced, Landlock restrictions cannot simply be removed by the restricted process.

Example policy
Path	Allowed access
/home/sandboxvm/tinyvm/bin/firecracker	Read and execute
/home/sandboxvm/tinyvm/dl/vmlinux-6.18.65	Read
/home/sandboxvm/tinyvm/work/rootfs.ext4	Read
/home/sandboxvm/tinyvm/work/vm.json	Read
/home/sandboxvm/tinyvm/work/logs/	Write
/etc/shadow	Denied
/home/otheruser/	Denied
/root/	Denied

This is a conceptual policy. Actual access must be determined by the executable's dependencies and runtime requirements.

3. Landlock versus the other security mechanisms

These technologies protect different boundaries.

Technology	Main responsibility
Firecracker	Isolate the guest VM from the host
KVM	Hardware-assisted virtualization
Firecracker jailer	Restrict the host-side Firecracker process
Linux namespaces	Isolate resource views
Landlock	Restrict filesystem and supported network operations
Seccomp	Restrict system calls
cgroups v2	Limit resource consumption
OpenFGA	Determine which users may request operations
OPA	Enforce platform security policies

Landlock does not replace Firecracker, namespaces, seccomp, or cgroups.

It complements them.

4. Where I would use Landlock

For your architecture, I would apply Landlock to the host-side Firecracker process, not rely on it as the primary boundary for code inside the VM.

GraalVM Controller
       |
       v
Trusted VM Launcher
       |
       ├── Set UID/GID
       ├── Configure cgroups
       ├── Configure namespaces
       ├── Apply Landlock
       ├── Apply seccomp / jailer
       |
       v
Firecracker
       |
       v
KVM MicroVM
       |
       v
Untrusted Code


The order needs careful implementation because filesystem and device access must remain available to Firecracker.

The official jailer should remain the primary confinement mechanism for the VMM.

Landlock provides an additional layer of restriction.

5. Can Landlock restrict /dev/kvm?

This requires an important distinction.

Landlock's filesystem rules can restrict supported file operations on filesystem objects.

However, Landlock is not a general-purpose device-operation firewall.

Even if a process is allowed to open /dev/kvm, Landlock does not provide fine-grained control over KVM ioctls.

For that, we rely on:

Host device permissions.
The VMM's security design.
Seccomp where applicable.
The KVM kernel implementation.
Additional host confinement.

Therefore, Landlock should not be treated as a replacement for your /dev/kvm ACL or the Firecracker jailer.

6. Does Landlock restrict networking?

Yes, but with limitations.

Landlock ABI version 4 introduced support for restricting TCP bind and connect operations.

This allows policies controlling which TCP ports a process may bind to or connect through.

However, Landlock is not a complete network firewall.

For example, it does not provide comprehensive restrictions for all network protocols or destination IP addresses.

For your sandbox, I would still use:

unshare --net


and avoid configuring a guest network interface unless explicitly required.

7. Does Landlock require root?

No.

One of Landlock's main design goals is allowing unprivileged processes to restrict themselves.

Typically, a launcher:

Creates a Landlock ruleset.
Adds permitted filesystem paths.
Sets no_new_privs.
Applies the ruleset.
Executes the target process.

The process cannot subsequently remove the enforced restrictions.

This makes Landlock particularly suitable for your trusted launcher.

8. How to check whether Landlock is available

On your Linux host, run:

uname -r


Then:

cat /sys/kernel/security/lsm


Look for:

landlock


For example:

lockdown,capability,landlock,yama,apparmor,bpf


If landlock is present, the LSM is enabled.

You can also inspect the kernel configuration:

grep CONFIG_SECURITY_LANDLOCK /boot/config-$(uname -r)


Expected:

CONFIG_SECURITY_LANDLOCK=y


The available Landlock ABI version determines which restrictions your kernel supports.

9. What I recommend for your first Landlock experiment

Before integrating Landlock with Firecracker, test it using a simple process.

The goal is:

Allow reading a designated directory.
Deny reading another directory.
Verify the process cannot bypass the restriction.
Verify restrictions are inherited by child processes.

For example:

Allowed:
  /tmp/landlock-test/allowed/

Denied:
  /tmp/landlock-test/private/


Then move to Firecracker.

This avoids debugging Landlock and Firecracker simultaneously.

10. What would make your sandbox stronger?

I would now recommend the following security stack:

Layer	Mechanism
Authentication	Keycloak
Authorization	OpenFGA
Security policy	OPA
Trusted controller	Java + GraalVM Native Image
VM isolation	Firecracker + KVM
VMM confinement	Firecracker jailer
Filesystem restrictions	Landlock
Syscall restrictions	Seccomp
Process isolation	Linux namespaces
Resource limits	cgroups v2
Network isolation	Network namespace + firewall policy
Guest filesystem	Read-only rootfs
Auditing	Centralized audit logging
My recommendation

Yes, include Landlock in your design.

But introduce it after your basic Firecracker VM works with the jailer.

The order I recommend is:

Boot Firecracker successfully.
Configure the official jailer.
Enforce cgroups v2.
Verify seccomp protections.
Add Landlock to the trusted launcher.
Run filesystem-access denial tests.
Run network-isolation tests.
Integrate the GraalVM controller.

Landlock is valuable because it can reduce the damage a compromised Firecracker process could cause on the host, even if that process manages to execute unintended filesystem operations.
