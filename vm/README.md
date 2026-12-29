# vm/: the launcher of the tiny VM

**Deutsch:** [../docs/de/vm/README.md](../docs/de/vm/README.md)

What this folder is: one small program for the experiment in [docs/tiny-vm.md](../docs/tiny-vm.md), and its tests. The tiny VM
is not built. The box in `box/` does not use this folder, and the tiny VM is no wall of the box.

| File | What it is |
|---|---|
| `confine.py` | The launcher. It starts Firecracker so that Firecracker can open the files of its own VM and no other file of the computer. It uses Landlock, a part of the Linux kernel, and needs no root. It uses Python's own library only |
| `confine.test.mjs` | The tests of the launcher. None of them starts a VM |

## How to use it

Only as part E of the guide says: as the last program after `unshare`, with its output through a pipe.

```bash
python3 -I confine.py abi
python3 -I confine.py start FIRECRACKER VM.JSON 2>&1 | cat
python3 -I confine.py try FIRECRACKER VM.JSON PATH...
```

- `abi` prints the version of Landlock that this kernel speaks, or says why it speaks none.
- `start` confines itself to the files that `VM.JSON` names, and then becomes Firecracker.
- `try` confines itself the same way, starts nothing, and says for each `PATH` whether it could be read before and is
  refused after. This is wall 12 of the guide.

The launcher needs Landlock version 3, so Linux 6.2 or newer. What it cannot confine, it does not start, and it ends with 2.
There is no switch to start all the same.

## How to test it

```bash
node --test vm/*.test.mjs
OGYGIA_FIRECRACKER=/absolute/path/to/firecracker node --test vm/*.test.mjs
```

Most tests need Landlock in this kernel. Where the kernel has none they are skipped and say so. Two tests need Firecracker
itself and run only where `OGYGIA_FIRECRACKER` names it; we used v1.19.0, downloaded and checked as part C of the guide says.
With `OGYGIA_TIER=1` the tests that need Landlock are left out.

## What it does not hold

The guide has the whole list, under "What the launcher holds, and what it does not". In short:

- Firecracker can still learn that a file exists, and its size and its times.
- Firecracker can still talk to a service through a socket in the file system, Docker's for example.
- Landlock does not stop a program from changing the rights, times or extended attributes of files of the same user. The
  file still cannot be opened. Today Firecracker's own filter of system calls refuses these calls.
- Control sequences that the VM prints reach your terminal through `cat`.
- A hole in the kernel leads past it. No independent expert has tested it.
- It has started a VM on one computer only, with Landlock version 4.
