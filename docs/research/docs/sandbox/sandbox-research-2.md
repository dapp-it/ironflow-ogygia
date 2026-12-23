Firecracker Sandbox: Security Priorities and Testing Roadmap

Based on everything we've discussed, I would focus on one objective:

Even if an attacker obtains full root access inside your microVM, they must not be able to compromise the host, access another VM, steal secrets, or escape their assigned resource limits.

Your current setup is a good starting point, but a successfully booting Firecracker VM is not yet a secure sandbox.

I would organize the work into five security layers.

1. The five security layers
Layer	Technology	What we want to protect
1. Host	Linux, KVM, systemd	Host kernel, services, credentials
2. VMM	Firecracker, jailer, seccomp	Prevent VM escape through the VMM
3. Process isolation	Namespaces, cgroups v2, capabilities	Restrict Firecracker's host privileges
4. Guest	Minimal Linux, read-only rootfs	Limit what untrusted code can do inside the VM
5. Controller	GraalVM Native Image, OpenFGA, OPA	Prevent unauthorized VM creation and configuration

My recommendation: Prioritize layers 1–4 during your initial testing. Integrate the authorization controller after you have a reproducible, hardened VM lifecycle.

2. Priority 1: Protect the host

This is the most important boundary.

Your Linux host runs KVM and Firecracker. If either has a vulnerability, an attacker may attempt to escape the VM.

Recommended controls

A. Keep the host minimal

Use a dedicated Linux machine or VM host with:

No unnecessary services.
No desktop environment if not required.
No development credentials.
No unrelated applications.
Regular kernel and security updates.

B. Restrict /dev/kvm

You've already experimented with:

setfacl -m u:sandboxvm:rw /dev/kvm


For testing, that's acceptable.

For production, I recommend a dedicated VMM identity managed by your trusted launcher.

Do not grant /dev/kvm access to the user executing untrusted code.

C. Disable unnecessary networking

The host should expose only the services required for management.

The VM should have no network connectivity by default.

D. Separate trusted and untrusted operations

Never execute downloaded user programs directly on the host.

The host should only run trusted infrastructure components.

3. Priority 2: Harden Firecracker

Your current command uses:

unshare --user --map-root-user --mount --net --pid --fork --mount-proc


This is useful, but it is not sufficient.

Add the Firecracker jailer

Firecracker provides a jailer intended to constrain the VMM process.

The jailer can help configure:

Restricted filesystem access.
Dedicated UID/GID.
Namespace isolation.
Resource restrictions.
Controlled execution paths.

I would prefer using the official jailer rather than maintaining a large custom namespace-launch script.

Verify seccomp

Firecracker supports syscall filtering.

Keep the default seccomp protections enabled.

Do not disable them merely to make an incompatible configuration work.

Minimize VM devices

For the first sandbox:

One vCPU.
128 MiB RAM.
One read-only root disk.
No network interface.
No additional block devices.
No unnecessary device emulation.

Every additional interface increases the potential attack surface.

4. Priority 3: Enforce resource limits

Your current VM configuration:

{
  "vcpu_count": 1,
  "mem_size_mib": 128
}


limits guest-visible resources.

But we also need host-side resource limits.

Use cgroups v2

For example:

Resource	Initial test limit
Guest vCPUs	1
Guest memory	128 MiB
Host memory	256 MiB
CPU quota	1 CPU
Process count	64
Execution timeout	10 seconds
Root filesystem	16 MiB
Network	Disabled

These are experimental values. Actual limits must be measured against Firecracker's overhead and the guest workload.

For example, a host memory limit of 256 MiB may be too restrictive depending on the VMM configuration.

Why host-side limits matter

A malicious guest may attempt to exhaust:

Memory.
CPU time.
Disk I/O.
File descriptors.
Host processes.

The controller must enforce resource limits independently of the guest.

5. Priority 4: Secure the guest

Your BusyBox root filesystem is a good initial test environment.

However, I would improve it.

A. Keep the root filesystem read-only

You already have:

"is_read_only": true


Keep this.

B. Avoid unnecessary software

The guest should contain only:

Required executables.
Required runtime libraries.
Minimal configuration.
Workload-specific files.

Do not install SSH servers, package managers, or network tools unless required.

C. Separate workload storage

If code needs writable storage, provide a dedicated ephemeral filesystem or scratch disk.

Do not make the root filesystem writable simply for convenience.

D. Enforce a timeout

If a guest loops forever, the host controller must terminate the VM.

Do not rely on the guest to shut itself down.

E. Avoid persistent secrets

Never bake production credentials into the root filesystem.

6. Priority 5: Protect the controller

Your planned Java/GraalVM Native Image controller should eventually own the VM lifecycle.

It should be the only application component allowed to request sandbox execution.

Controller responsibilities
Authenticate the caller.
Authorize the requested operation.
Select an approved sandbox profile.
Allocate CPU and memory.
Prepare an isolated filesystem.
Launch Firecracker.
Monitor execution.
Enforce timeout.
Collect approved outputs.
Terminate and clean up the VM.
Record an audit event.

The user must never be able to submit arbitrary Firecracker configuration or host paths.

Instead, the user requests something like:

{
  "runtime": "java",
  "cpu": 1,
  "memory_mib": 256,
  "timeout_seconds": 10,
  "network": false
}


The controller translates that into a trusted, validated VM configuration.

7. Security testing: What to test first

I recommend testing in this order.

Test	Expected result
Boot minimal guest	Guest prints readiness message
Run as non-root host user	Firecracker starts without host root
Access /dev/kvm	Only trusted VMM identity can access it
Guest network access	Denied
Guest host-file access	Denied
Guest filesystem modification	Root filesystem remains unchanged
Guest memory exhaustion	Host remains stable
Guest CPU exhaustion	Workload is throttled or terminated
Guest process exhaustion	Host remains stable
Guest infinite loop	Controller terminates VM
VM crash	Host remains stable
Concurrent VM execution	VMs cannot access each other's resources
VM cleanup	No orphaned processes, mounts, or writable disks
Particularly important: Negative tests

Do not only test that authorized operations work.

Test that unauthorized operations fail.

For example:

Launch without KVM permission.
Attempt to access another VM's disk.
Attempt to use a forbidden network interface.
Attempt to modify the root filesystem.
Attempt to exceed memory limits.
Attempt to reuse another VM's configuration.
8. What I would change in your current setup

Your current launch command:

prlimit --nofile=256:256 --core=0:0 -- \
  unshare --user --map-root-user --mount --net --pid --fork --mount-proc -- \
  "$T/bin/firecracker" --no-api --config-file "$W/vm.json"


is useful for learning namespace isolation.

However, for the hardened version, I would replace the custom launcher with:

Trusted launcher → Firecracker jailer → Firecracker → Guest

The trusted launcher should configure cgroups and enforce resource limits.

I would also add:

Immutable, verified Firecracker binaries.
Verified guest kernels.
Read-only root filesystem.
Dedicated VMM UID/GID.
Restricted host filesystem view.
No network by default.
Default seccomp protections.
Per-VM execution timeout.
Mandatory cleanup.
9. Suggested development milestones
Milestone	Objective	Completion condition
M1	Minimal boot	TINYVM-READY appears
M2	Non-root execution	VM runs without host root
M3	Filesystem isolation	VMM cannot access unauthorized host paths
M4	Network isolation	No unauthorized network access
M5	Resource isolation	CPU, memory, and process limits enforced
M6	Jailer integration	VM runs through Firecracker jailer
M7	Host security testing	Escape and privilege-boundary tests completed
M8	Concurrent execution	Multiple VMs remain isolated
M9	Controller integration	Only authorized requests launch VMs
M10	Production hardening	Monitoring, audit, cleanup, and security review
10. Three things I would be especially careful about
1. User namespaces are not a replacement for VM isolation

They help restrict host processes, but they expose additional kernel functionality.

Use them deliberately and test compatibility with your host security policy.

2. Firecracker does not eliminate kernel vulnerabilities

The security boundary still depends on:

Firecracker.
KVM.
Host Linux kernel.
Guest device interfaces.
Host process confinement.

Keep these components patched and minimize exposed interfaces.

3. The controller must not trust the guest

Even if the guest reports:

TINYVM-READY


that is only a functional signal.

The controller must independently enforce:

Timeouts.
Resource limits.
Termination.
Output restrictions.
Cleanup.
My final recommendation

For your first testing cycle, focus on these five things:

Get the minimal Firecracker VM booting reliably.
Run Firecracker without host root privileges.
Integrate the official Firecracker jailer.
Enforce cgroups v2 resource limits.
Test negative cases, especially filesystem, network, and privilege isolation.

Only after these work should we integrate the GraalVM controller, OpenFGA, OPA, and the larger legal AI training platform.

The most important next milestone is not running code inside the VM. It is proving that the VM remains contained when the code inside it behaves maliciously.
