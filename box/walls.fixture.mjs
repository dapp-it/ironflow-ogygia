// For the tests of the box: an entry that names no wall gets the one the test is about, closed with declared reads and open without. Outside the
// tests an entry without a wall gets the strongest (walls.mjs), which walls.test.mjs holds with the real runner.
export const walled = (runEntry) => (...setup) => {
  const run = runEntry(...setup);
  return (entry, how) => run({ wall: { room: entry.reads === undefined ? "open" : "closed", lighterBecause: "a test of this wall" }, ...entry }, how);
};
