// For the tests of the box: an entry that names no wall gets the one the test is about, closed with declared reads and open without. Outside the
// tests an entry without a wall gets the strongest (walls.mjs), which walls.test.mjs holds with the real runner.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FOLDERS, program } from "./walls.mjs";

export const walled = (runEntry) => (...setup) => {
  const run = runEntry(...setup);
  return (entry, how) => run({ wall: { room: entry.reads === undefined ? "open" : "closed", lighterBecause: "a test of this wall" }, ...entry }, how);
};

/** Every name below a folder, each with the way to it from there ("a/b/three"): files, folders, links and the rest. A link is named
 *  and not followed. A walk of the tests' own: readdirSync's `recursive` came with Node.js 18.17, and an older one ignores it
 *  without a word and lists the top of the folder only, so a test would look at less there and stay green. */
export function below(dir, at = "") {
  return readdirSync(join(dir, at), { withFileTypes: true }).flatMap((one) => { const name = at ? `${at}/${one.name}` : one.name; return one.isDirectory() ? [name, ...below(dir, name)] : [name]; });
}

/** The words that start a node of its own with a program text and the values it needs. The text is a constant of the test file, and no
 *  value is ever put into it: the values go in as ONE JSON argument after it, and the program reads them with
 *  JSON.parse(process.argv[1]), the address of the box's file it imports among them. A value written into program text would have to be
 *  made safe for JavaScript first, and JSON.stringify does not do that for every letter; an argument is never read as program text. */
export const withValues = (program, values) => ["--input-type=module", "-e", program, JSON.stringify(values)];

/** What a test says that needs the box's bubblewrap where the box's folders hold none: the doctor's own words for it. */
export const NO_BWRAP = "bwrap is not in the folders the box starts its programs from";

/** The bubblewrap the box starts, for a test that starts one itself: from the folders of walls.mjs (the system's own, or the ones
 *  OGYGIA_PROGRAMS names), never the first bwrap on PATH. Where they hold none, the test is red and says so; where no tier is forced,
 *  tiers.mjs has left it out before, for the same reason. */
export function bubblewrap() { const found = program("bwrap"); assert.ok(found, `${NO_BWRAP} (OGYGIA_PROGRAMS names others)`); return found; }

/** OGYGIA_PROGRAMS as this run of the tests has it, for a test that gives a child an env of its own. Without it the child's box takes the
 *  system's folders, and so another bubblewrap than the one this run is about: on a computer whose own bubblewrap is too old, a red test. */
export const PROGRAMS = process.env.OGYGIA_PROGRAMS === undefined ? {} : { OGYGIA_PROGRAMS: process.env.OGYGIA_PROGRAMS };

/** One test of a test file (the ones whose name holds pattern), run in a process of its own with these folders as OGYGIA_PROGRAMS and this
 *  tier (undefined: none is forced). PATH stays as it is. The test runner's own word to its children is not handed on: this run is one of its own. */
function alone(file, pattern, programs, tier) {
  const { NODE_TEST_CONTEXT: _context, OGYGIA_TIER: _tier, ...env } = process.env;
  const made = spawnSync(process.execPath, ["--test", "--test-reporter=tap", "--test-name-pattern", pattern, file], { encoding: "utf8", env: { ...env, OGYGIA_PROGRAMS: programs, ...(tier === undefined ? {} : { OGYGIA_TIER: tier }) } });
  return { status: made.status, said: `${made.stdout}${made.stderr}` };
}

/** That one test, run with a folder first in OGYGIA_PROGRAMS that holds another program of this name: that one notes the words of each
 *  start (words, one line a start) and then becomes the box's own. The tier is the one of this run. So a test can see whether a box that
 *  the other test starts, also one in a child with an env of its own, takes its programs from the folders OGYGIA_PROGRAMS names. */
export function noting(file, pattern, scratch, name = "bwrap") {
  const own = program(name); assert.ok(own, `${name === "bwrap" ? NO_BWRAP : `${name}${name === "flock" ? " (util-linux)" : ""} is not in the folders the box starts its programs from`} (OGYGIA_PROGRAMS names others)`);
  const other = scratch(`other-${name}-`), marker = join(scratch("marker-"), "words");
  writeFileSync(join(other, name), `#!/bin/sh\necho "$*" >> ${marker}\nexec ${own} "$@"\n`, { mode: 0o755 });
  const made = alone(file, pattern, [other, ...FOLDERS.folders].join(":"), process.env.OGYGIA_TIER);
  return { ...made, words: existsSync(marker) ? readFileSync(marker, "utf8").split("\n").filter(Boolean) : [] };
}

/** The tests of a test file whose names hold pattern, run twice where the box's folders hold every program it starts but this one:
 *  left with OGYGIA_TIER=1, forced with OGYGIA_TIER=2. So a test can see that a test which needs this program is left out with a reason
 *  that names it, and is red and names it where a tier is forced. */
export function triedWithout(file, pattern, scratch, name) {
  const none = scratch(`no-${name}-`);
  for (const one of ["bwrap", "prlimit", "sh", "python3", "flock"]) { const found = program(one); if (found && one !== name) symlinkSync(found, join(none, one)); }
  return { left: alone(file, pattern, none, "1"), forced: alone(file, pattern, none, "2") };
}

/** That one test, run three times, to see which bubblewrap a helper of that test starts. other: noting() of it. left: the folders hold no
 *  bwrap, and no tier is forced. forced: the same with OGYGIA_TIER=2. A bwrap started by its bare name is the computer's, and is seen as
 *  none of these. */
export function triedElsewhere(file, pattern, scratch) {
  const none = scratch("no-bwrap-");
  for (const name of ["prlimit", "sh", "python3", "flock"]) { const found = program(name); if (found) symlinkSync(found, join(none, name)); }
  return { other: noting(file, pattern, scratch), left: alone(file, pattern, none), forced: alone(file, pattern, none, "2") };
}
