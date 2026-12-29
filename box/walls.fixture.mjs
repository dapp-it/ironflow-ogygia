// For the tests of the box: an entry that names no wall gets the one the test is about, closed with declared reads and open without. Outside the
// tests an entry without a wall gets the strongest (walls.mjs), which walls.test.mjs holds with the real runner.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FOLDERS, program } from "./walls.mjs";

export const walled = (runEntry) => (...setup) => {
  const run = runEntry(...setup);
  return (entry, how) => run({ wall: { room: entry.reads === undefined ? "open" : "closed", lighterBecause: "a test of this wall" }, ...entry }, how);
};

/** What a test says that needs the box's bubblewrap where the box's folders hold none: the doctor's own words for it. */
export const NO_BWRAP = "bwrap is not in the folders the box starts its programs from";

/** The bubblewrap the box starts, for a test that starts one itself: from the folders of walls.mjs (the system's own, or the ones
 *  OGYGIA_PROGRAMS names), never the first bwrap on PATH. Where they hold none, the test is red and says so; where no tier is forced,
 *  tiers.mjs has left it out before, for the same reason. */
export function bubblewrap() { const found = program("bwrap"); assert.ok(found, `${NO_BWRAP} (OGYGIA_PROGRAMS names others)`); return found; }

/** One test of a test file (the ones whose name holds pattern), run three times in a process of its own, to see which bubblewrap a helper
 *  of that test starts. other: OGYGIA_PROGRAMS names a folder that holds another bwrap before the box's own folders; that one notes
 *  the words it was started with (words) and then becomes the box's own. left: the folders hold no bwrap, and no tier is forced.
 *  forced: the same with OGYGIA_TIER=2. PATH stays as it is, so a bwrap started by its bare name is the computer's, and is seen as none of these. */
export function triedElsewhere(file, pattern, scratch) {
  const real = program("bwrap"), other = scratch("other-bwrap-"), marker = join(scratch("marker-"), "words"), none = scratch("no-bwrap-");
  writeFileSync(join(other, "bwrap"), `#!/bin/sh\necho "$*" >> ${marker}\nexec ${real} "$@"\n`, { mode: 0o755 });
  for (const name of ["prlimit", "sh", "python3", "flock"]) { const found = program(name); if (found) symlinkSync(found, join(none, name)); }
  // the test runner's own word to its children is not handed on: this run is one of its own
  const { NODE_TEST_CONTEXT: _context, OGYGIA_TIER: tier, ...env } = process.env;
  const run = (programs, forced) => {
    const made = spawnSync(process.execPath, ["--test", "--test-reporter=tap", "--test-name-pattern", pattern, file], { encoding: "utf8", env: { ...env, OGYGIA_PROGRAMS: programs, ...(forced === undefined ? {} : { OGYGIA_TIER: forced }) } });
    return { status: made.status, said: `${made.stdout}${made.stderr}` };
  };
  const first = run([other, ...FOLDERS.folders].join(":"), tier);
  return { other: { ...first, words: existsSync(marker) ? readFileSync(marker, "utf8").split("\n") : [] }, left: run(none), forced: run(none, "2") };
}
