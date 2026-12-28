# Changelog

Every version of this repository, newest first. A release is a signed tag `v<version>` in this repository. No release has been
published yet. The versions before the first tag were made before this repository was public and have no tag here.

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
