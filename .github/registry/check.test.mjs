// SPDX-License-Identifier: Apache-2.0
// node --test .github/registry/check.test.mjs - the file registry's check: its reader takes the two files' shapes
// and refuses any other, each rule is red on its own planted mistake in a repository made here, and this repository has no fault.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { FILES, PLACES, check, read } from "./check.mjs";

const HERE = join(dirname(fileURLToPath(import.meta.url)), "..", ".."), made = [];
after(() => { for (const one of made) rmSync(one, { recursive: true, force: true }); });

const REGISTRY = `# planted
makers:
  a person or an agent: "written by hand"

licences:
  Apache-2.0: {means: "open source", models: "yes"}

of_its_own: [zip, pdf]

families:
  - {id: code, is: "the code", in: ["box/*"], kinds: [mjs], by: a person or an agent, licence: Apache-2.0, answers: us}
  - {id: front, is: "the front page", in: ["README.md"], kinds: [md], by: a person or an agent, licence: Apache-2.0, answers: us}
  - {id: this registry, is: "this list", in: ["docs/registry/*"], kinds: [yaml], by: a person or an agent, licence: Apache-2.0, answers: us}

own: []
`;
/** A repository made here: this repository's vectors, a registry, and files git holds; `plant` changes one of them first. */
function planted({ registry = REGISTRY, vectors = readFileSync(join(HERE, PLACES), "utf8"), files = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), "registry-check-")); made.push(root);
  const all = { "README.md": "# planted\n", "box/a.mjs": "export const a = 1;\n", [FILES]: registry, [PLACES]: vectors, ...files };
  for (const [rel, text] of Object.entries(all)) { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), text); }
  execFileSync("git", ["init", "-q", root]); execFileSync("git", ["-C", root, "add", "--", ...Object.keys(all)]);
  return check(root).faults;
}

test("the reader takes the registry's shapes as YAML reads them: comments, flow maps and lists over lines, quoted and plain texts", () => {
  assert.deepEqual(read(`# a comment\nmakers:\n  a person: "by hand: yes" # after\n\nkinds: [a, "7z", 'it''s',\n  b]\nflags:\n  - {x: true, y: false, z: 12, w: null}\nnone: []\n`),
    { makers: { "a person": "by hand: yes" }, kinds: ["a", "7z", "it's", "b"], flags: [{ x: true, y: false, z: 12, w: null }], none: [] });
  const reg = read(readFileSync(join(HERE, FILES), "utf8"), FILES), vectors = read(readFileSync(join(HERE, PLACES), "utf8"), PLACES);
  assert.ok(reg.families.length >= 9 && reg.families.every((one) => typeof one.id === "string" && Array.isArray(one.in) && Array.isArray(one.kinds)));
  assert.ok(vectors.places.some((one) => one.everywhere === true) && vectors.places.some((one) => one.everywhere === false));
});

test("the reader refuses what it does not take, with its line, so a registry is never half read", () => {
  for (const [text, why] of [["a:\n\tb: c\n", /:2: a tab/], ["a: &x [b]\n", /:1: a value this reader does not take/], ["a: |\n  text\n", /:1: a value this reader does not take/],
    ["a:\n    b: c\n", /:2: an indent of 4/], ["a: [b, c\n", /:1: brackets that do not close/], ["a: 1\na: 2\n", /:2: the key a twice/],
    ["a: {b: 1, b: 2}\n", /:1: the key b twice in one map/], ["a: [b] c\n", /:1: more after the value/], ["- a\n", /:1: a top-level line that is not `key:`/],
    ["a:\n  - b\n  c: d\n", /:3: a key in a list/], ["a: \"b\\q\"\n", /:1: a quoted text with an escape/]]) {
    assert.throws(() => read(text, "planted"), why, JSON.stringify(text));
  }
});

test("a repository whose every file has one entry has no fault", () => {
  assert.deepEqual(planted(), []);
});

test("each rule of Iron-Flow's file registry is red on its own planted mistake", () => {
  const family = (line) => REGISTRY.replace("\nown: []", `  ${line}\n\nown: []`);
  const pdf = Buffer.from("%PDF-1.4 planted\n"), sum = createHash("sha256").update(pdf).digest("hex");
  const cases = [
    [{ files: { "notes.txt": "x\n" } }, ["notes.txt belongs to no family"]],
    [{ files: { "box/b.pdf": pdf } }, ["box/b.pdf has no line of its own: look into it, then give it one with its sha256"]],
    [{ registry: family('- {id: twice, is: "again", in: ["box/**"], kinds: [mjs], by: a person or an agent, licence: Apache-2.0, answers: us}') }, ["box/a.mjs belongs to 2 families: code, twice", "the family code has no file any more", "the family twice has no file any more"]],
    [{ registry: family('- {id: empty, is: "nothing", in: ["vm/*"], kinds: [md], by: a person or an agent, licence: Apache-2.0, answers: us}') }, ["the family empty has no file any more"]],
    [{ registry: REGISTRY.replace("kinds: [md], by: a person or an agent, licence: Apache-2.0", "kinds: [md], by: a person or an agent, licence: MIT") }, ["the family front names the licence MIT, which the registry does not know"]],
    [{ registry: REGISTRY.replace("kinds: [md], by: a person or an agent,", "kinds: [md], by: a robot,") }, ["the family front says it is made by a robot, which the registry does not know"]],
    [{ registry: REGISTRY.replace('in: ["README.md"]', 'in: ["*.md"]') }, ["the family front takes files from everywhere (*.md): a family names its folder"]],
    [{ registry: REGISTRY.replace("kinds: [mjs]", "kinds: [mjs, pdf]") }, ["the family code takes .pdf files: each of those needs a line of its own"]],
    [{ registry: REGISTRY.replace('is: "the front page", ', "") }, ["the family front does not say: is"]],
    [{ files: { "box/a.mjs": "// SPDX-License-Identifier: MIT\n" } }, ["box/a.mjs says MIT, its family says Apache-2.0"]],
    [{ files: { "box/b.pdf": pdf }, registry: REGISTRY.replace("own: []", `own:\n  - {file: box/b.pdf, is: "a planted file", from: us, licence: Apache-2.0, models: "yes", sha256: "${"0".repeat(64)}"}`) }, ["box/b.pdf is not the file that was looked into: its digest has changed"]],
    [{ files: { "box/b.pdf": pdf }, registry: REGISTRY.replace("own: []", `own:\n  - {file: box/b.pdf, is: "a planted file", from: us, licence: Apache-2.0, models: "yes", sha256: "${sum}"}`) }, []],
    [{ registry: REGISTRY.replace("own: []", `own:\n  - {file: box/gone.pdf, is: "gone", from: us, licence: Apache-2.0, models: "yes", sha256: "${sum}"}`) }, ["box/gone.pdf has a line of its own and is not in git"]],
  ];
  for (const [plant, faults] of cases) assert.deepEqual(planted(plant).sort(), [...faults].sort(), JSON.stringify(plant).slice(0, 160));
});

test("the rule is checked against its vectors first: a vector the rule reads otherwise is a fault, and so are vectors of one verdict only", () => {
  const vectors = readFileSync(join(HERE, PLACES), "utf8"), flipped = vectors.replace('{place: "**", everywhere: true,', '{place: "**", everywhere: false,');
  assert.notEqual(flipped, vectors);
  assert.deepEqual(planted({ vectors: flipped }), [`${PLACES}: the rule reads ** as from everywhere, its vector does not`]);
  assert.deepEqual(planted({ vectors: 'places:\n  - {place: "**", everywhere: true, why: "every file"}\n' }), [`${PLACES} holds no place of one verdict or the other: the rule is not checked`]);
  assert.match(planted({ registry: "families:\n  - {id: x, in: [\"*\"]\n" })[0], new RegExp(`^${FILES} cannot be read: ${FILES}:2: brackets that do not close`));
});

test("this repository: every file git holds has one entry", () => {
  const { read: readable, faults } = check(HERE);
  assert.equal(readable, true); assert.deepEqual(faults, []);
});
