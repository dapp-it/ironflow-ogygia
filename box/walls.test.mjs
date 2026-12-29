// node --test box/walls.test.mjs - the strongest wall is the default, a lighter one carries its reason, and a wall that is not here is never replaced
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ROOMS, STRONGEST, roomOf, wallFaults, wallMissing } from "./walls.mjs";
import { runEntry } from "./box.mjs";
import { scratch } from "./scratch.mjs";
import { BOX } from "./tiers.mjs";

const RUNTIME = ["/usr", "/bin", "/sbin", "/lib", "/lib32", "/lib64", "/etc"], LIMITS = { memoryMb: 256, cpus: 1, processes: 32, diskMb: 8, printKb: 8 }, WHY = "a test of this wall";
const closed = { room: "closed", lighterBecause: WHY }, open = { room: "open", lighterBecause: WHY };

/** Starts a step that leaves a file behind; answers why it was refused and whether it ran. */
async function started(more, options = {}) {
  const evidence = scratch("walls-"); mkdirSync(join(evidence, "out"));
  const result = await runEntry(evidence, ["PATH"], [], { runtime: RUNTIME, ...options })({ run: ["bash", "-c", 'echo here > "$OGYGIA_OUT/out/ran"'], outputs: ["{evidence}/out/"], reads: [], limits: LIMITS, ...more }, { timeoutMs: 20000 });
  return { refused: result.refused, code: result.code, ran: existsSync(join(evidence, "out/ran")) };
}

test("the strongest wall is gvisor, and a step that names no wall asks for it", () => {
  assert.deepEqual(ROOMS, ["gvisor", "closed", "open"]); assert.equal(STRONGEST, "gvisor");
  assert.equal(roomOf({}), "gvisor"); assert.equal(roomOf({ wall: closed }), "closed");
});

test("a step runs behind the wall it declares, and with the same words it does not run when it names none or gvisor and no runtime of gVisor is declared", { skip: BOX }, async () => {
  const [named, none, strongest, whole] = await Promise.all([started({ wall: closed }), started({}, { gvisor: null }), started({ wall: { room: "gvisor" } }, { gvisor: null }), started({ wall: open, reads: undefined, limits: undefined })]);
  assert.deepEqual(named, { refused: undefined, code: 0, ran: true }); assert.deepEqual(whole, { refused: undefined, code: 0, ran: true });
  const why = "its wall gvisor is not here: no runtime of gVisor is declared (OGYGIA_GVISOR)";
  assert.deepEqual(none, { refused: why, code: null, ran: false }); assert.deepEqual(strongest, { refused: why, code: null, ran: false });
});

test("a lighter wall without a reason does not run either, whoever checked the schedule before", async () => {
  const { refused, ran } = await started({ wall: { room: "closed" } });
  assert.match(refused, /^its wall closed is lighter than gvisor and lighterBecause is missing/); assert.equal(ran, false);
});

test("a wall whose program is missing on this computer is named, and nothing lighter takes its place", () => {
  const bin = scratch("bin-"), put = (name) => { writeFileSync(join(bin, name), ""); chmodSync(join(bin, name), 0o755); }, at = (wall, runtime = null) => wallMissing({ wall }, `/no/such/folder:${bin}`, runtime);
  assert.equal(at(undefined), "its wall gvisor is not here: bwrap is missing on this computer");
  assert.equal(at(open), "its wall open is not here: bwrap is missing on this computer"); put("bwrap");
  assert.equal(at(open), null); assert.equal(at(closed), "its wall closed is not here: prlimit is missing on this computer"); put("prlimit");
  assert.equal(at(closed), null); assert.equal(at(undefined), "its wall gvisor is not here: no runtime of gVisor is declared (OGYGIA_GVISOR)"); assert.equal(at(undefined, { runsc: "/no/runsc", files: { "/no/runsc": "0" } }), "its wall gvisor is not here: /no/runsc is missing");
});

test("what is wrong with a declared wall is said in words", () => {
  const said = (wall, reads = []) => wallFaults({ wall, reads }).join("; ");
  assert.equal(said(closed), ""); assert.equal(said({ room: "gvisor" }), ""); assert.deepEqual(wallFaults({ wall: open }), []);
  for (const no of [null, "closed", [closed]]) assert.equal(said(no), "wall must be {room, lighterBecause}");
  assert.equal(said({ ...closed, because: "x" }), "wall knows no because");
  for (const room of [undefined, "box", "toString"]) assert.equal(said({ room, lighterBecause: WHY }), "wall: room must be one of gvisor, closed, open, the strongest first");
  for (const reason of [undefined, "", "  ", 7, true]) assert.match(said({ room: "closed", lighterBecause: reason }), /lighterBecause is missing, so nobody can challenge it/);
  assert.match(said({ room: "gvisor", lighterBecause: WHY }), /stands beside the strongest wall/);
  assert.match(said(open), /declares its reads and asks for the open room/);
  assert.match(wallFaults({ wall: closed }).join(), /declares no reads, so the wall closed cannot stand around it/);
});
