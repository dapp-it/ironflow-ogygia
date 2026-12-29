// box/tiers.mjs - which of the box's tests this computer runs. Tier 1 needs Node.js only (and, where a test says so, a kernel
// header or Go's call tables); tier 2 needs the box itself: bubblewrap, a user namespace, seccomp and a cgroup v2 group this user may
// write (doctor.mjs names each). Tier 3 is the tiny VM: no test starts one yet; the tests there are of the program that confines
// Firecracker, in the folder vm beside box (they need Landlock in the kernel and say so themselves). OGYGIA_TIER chooses:
//   unset  a test of tier 2 runs where the doctor finds every part the box needs, and is skipped with the part it lacks elsewhere
//   2      every test of tier 2 runs: a part that is missing makes it red, never a skip (the Raspberry Pi, the gate before a push)
//   1      every test of tier 2 is skipped, said as left out (a CI runner where the doctor said the box cannot close a step there),
//          and so is every test of tier 3 that needs Landlock
// A few tests of tier 1 need one program beside Node.js: flock (util-linux), under whose lock the box counts the disk of its steps. Where
// the box finds none they are skipped with that reason, with OGYGIA_TIER=1 too; with OGYGIA_TIER=2 they run and are red, as every part is.
// One more needs mkfifo (coreutils), a tool of the test and no part of the box: Node.js cannot make a named pipe by itself. That test
// takes it from PATH, and is held the same way.
// The room gvisor is not one of the box's own parts: its tests run where gVisor's runtime is declared (gvisor.mjs) and the tests of tier 2 do, and
// are skipped with that reason elsewhere. A runtime that is declared and cannot be started makes them red.
import { delimiter } from "node:path";
import { boxMissing } from "./doctor.mjs";
import { RUNTIME } from "./gvisor.mjs";
import { FOLDERS, program } from "./walls.mjs";

const TIER = process.env.OGYGIA_TIER ?? "";
if (!["", "1", "2"].includes(TIER)) throw new Error(`OGYGIA_TIER is ${JSON.stringify(TIER)}: it is 1, 2 or unset`);
const missing = TIER === "2" ? null : TIER === "1" ? "left out by OGYGIA_TIER=1, the doctor's lines say why" : boxMissing();

/** The skip of a test of tier 2: false where it runs, else why not, beginning with "tier 2: ". */
export const BOX = missing ? `tier 2: ${missing}` : false;
/** The skip of a test that needs the lock on the claims of disk and no other part of the box: false where it runs, else why not. */
export const FLOCK = TIER === "2" || program("flock") ? false : `flock (util-linux) is not in the folders the box starts its programs from (${FOLDERS.folders.join(", ")}): without its lock the box cannot count the disk of its steps`;
/** The skip of a test that makes a named pipe with mkfifo (coreutils) from PATH: false where it runs, else why not. */
export const MKFIFO = TIER === "2" || program("mkfifo", (process.env.PATH ?? "").split(delimiter).filter(Boolean)) ? false : "mkfifo (coreutils) is not on PATH: Node.js cannot make a named pipe by itself, so the test cannot make the one it needs";
/** The skip of a test of the room gvisor. */
export const GVISOR = BOX || (RUNTIME ? false : "gVisor: no runtime of it is declared here (OGYGIA_GVISOR)");
/** The skip of a test of tier 3, the confinement of the tiny VM's program: false where it may run (it then asks the kernel for Landlock
 *  itself), else why not. */
export const VM = TIER === "1" ? "tier 3: left out by OGYGIA_TIER=1" : false;
