// SPDX-License-Identifier: Apache-2.0
// The file registry's check of this repository: every file git holds has exactly one entry in
// docs/registry/files.yaml, and each entry holds to the rules of Iron-Flow's file registry, whose vectors this repository carries
// in docs/registry/places.yaml. It runs in the tests workflow with Node.js alone: no package, no Iron-Flow file. It reads the two
// files with the reader below, which takes only the shapes they are written in and refuses any other line, so a registry it cannot
// read is red, never half read. Iron-Flow holds this check to its own over the same planted mistakes.
//   node .github/registry/check.mjs [ROOT]   names every fault; exit 0 when there is none, 1 with one line a fault, 2 when it cannot read
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const FILES = "docs/registry/files.yaml", PLACES = "docs/registry/places.yaml";

// ---- the reader: the YAML of the two files, and nothing else ----

const PLAIN_END = { flow: /[,\]}]|\s#|:\s|:$/, block: /\s#|:\s|:$/ };
/** One scalar as YAML's core schema reads it: true, false, null, a number, or the text. */
const scalar = (text) => text === "true" ? true : text === "false" ? false : text === "null" || text === "~" ? null
  : /^[-+]?(?:\d+|\d*\.\d+)(?:[eE][-+]?\d+)?$/.test(text) ? Number(text) : text;

/** Reads one value from text at `at`: a flow sequence or map, a quoted text or a plain scalar. Answers [value, where it ended]. */
function value(text, at, context, where) {
  const fail = (why) => { throw new Error(`${where}: ${why}`); };
  const skip = (from) => { let i = from; while (i < text.length && /\s/.test(text[i])) i++; if (text[i] === "#" && /\s/.test(text[i - 1] ?? " ")) { while (i < text.length && text[i] !== "\n") i++; return skip(i); } return i; };
  at = skip(at);
  const first = text[at];
  if (first === "[" || first === "{") {
    const list = first === "[", out = list ? [] : {}, close = list ? "]" : "}";
    at = skip(at + 1);
    while (text[at] !== close) {
      if (at >= text.length) fail(`a ${list ? "list" : "map"} that does not end`);
      if (list) { const [one, next] = value(text, at, "flow", where); out.push(one); at = skip(next); }
      else {
        const [key, next] = value(text, at, "flow", where); at = skip(next);
        if (typeof key !== "string" || text[at] !== ":") fail("a key of a map without its colon");
        if (Object.hasOwn(out, key)) fail(`the key ${key} twice in one map`);
        const [one, after] = value(text, at + 1, "flow", where); out[key] = one; at = skip(after);
      }
      if (text[at] === ",") at = skip(at + 1); else if (text[at] !== close) fail(`no comma or ${close} where one belongs`);
    }
    return [out, at + 1];
  }
  if (first === '"') {
    let end = at + 1; while (end < text.length && text[end] !== '"') end += text[end] === "\\" ? 2 : 1;
    if (end >= text.length) fail("a quoted text that does not end");
    try { return [JSON.parse(text.slice(at, end + 1)), end + 1]; } catch { return fail("a quoted text with an escape this reader does not take"); }
  }
  if (first === "'") {
    let end = at + 1; while (end < text.length && (text[end] !== "'" || text[end + 1] === "'")) end += text[end] === "'" ? 2 : 1;
    if (end >= text.length) fail("a quoted text that does not end");
    return [text.slice(at + 1, end).replaceAll("''", "'"), end + 1];
  }
  if (first === undefined || /[&*!|>%@`\-?:,\]}]/.test(first)) fail(`a value this reader does not take (${JSON.stringify(first ?? "the end")})`);
  const rest = text.slice(at), stop = rest.search(PLAIN_END[context]), cut = stop < 0 ? rest.length : stop;
  const plain = rest.slice(0, cut).replace(/\s+$/, "");
  if (context === "block" && plain.includes("\n")) fail("a plain text over two lines");
  return [scalar(plain), at + plain.length];
}

/** The two files' YAML: top-level keys, each with a value on its line or a block below it, indented by two: `key: value` lines or
 *  `- value` lines; a value may run over lines while its brackets are open. Anything else throws, with its line. */
export function read(text, name = "the registry") {
  const out = {}, lines = text.split("\n");
  let key = null, block = null;
  const where = (n) => `${name}:${n + 1}`;
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n];
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const indent = /^ */.exec(line)[0].length;
    if (line.includes("\t")) throw new Error(`${where(n)}: a tab`);
    // a value over several lines: take lines until its brackets close
    let chunk = line, last = n;
    const open = (t) => { let depth = 0, quote = null; for (let i = 0; i < t.length; i++) { const c = t[i]; if (quote) { if (c === "\\" && quote === '"') i++; else if (c === quote) quote = null; } else if (c === '"' || c === "'") quote = c; else if (c === "#" && /\s/.test(t[i - 1] ?? " ")) { while (i < t.length && t[i] !== "\n") i++; } else if (c === "[" || c === "{") depth++; else if (c === "]" || c === "}") depth--; } return depth; };
    while (open(chunk) > 0 && last + 1 < lines.length) chunk += "\n" + lines[++last];
    if (open(chunk) !== 0) throw new Error(`${where(n)}: brackets that do not close`);
    const body = chunk.slice(indent);
    if (indent === 0) {
      const colon = /^([A-Za-z_][\w-]*):(?:\s|$)/.exec(body);
      if (!colon) throw new Error(`${where(n)}: a top-level line that is not \`key:\``);
      key = colon[1]; if (Object.hasOwn(out, key)) throw new Error(`${where(n)}: the key ${key} twice`);
      const after = body.slice(colon[0].length);
      if (after.trim() && !/^\s*#/.test(after)) { out[key] = end(after, "block", where(n)); block = null; }
      else { out[key] = null; block = key; }
    } else if (indent === 2 && block) {
      if (body.startsWith("- ")) {
        if (out[block] === null) out[block] = []; else if (!Array.isArray(out[block])) throw new Error(`${where(n)}: a list item in a map`);
        out[block].push(end(body.slice(2), "block", where(n)));
      } else {
        const [name_, next] = value(body, 0, "block", where(n));
        if (typeof name_ !== "string" || body[next] !== ":") throw new Error(`${where(n)}: a line that is neither \`- value\` nor \`key: value\``);
        if (out[block] === null) out[block] = {}; else if (Array.isArray(out[block])) throw new Error(`${where(n)}: a key in a list`);
        if (Object.hasOwn(out[block], name_)) throw new Error(`${where(n)}: the key ${name_} twice`);
        out[block][name_] = end(body.slice(next + 1), "block", where(n));
      }
    } else throw new Error(`${where(n)}: an indent of ${indent} where 0, or 2 below a key, belongs`);
    n = last;
  }
  return out;
}
/** A whole value: what follows it on its line may only be a comment. */
function end(text, context, where) {
  const [one, at] = value(text, 0, context, where), rest = text.slice(at);
  if (rest.trim() && !/^\s+#/.test(rest)) throw new Error(`${where}: more after the value: ${JSON.stringify(rest.trim().slice(0, 20))}`);
  return one;
}

// ---- the rules: those of Iron-Flow's file registry ----

/** The kind of a file: its ending, or its whole name when it has none (Dockerfile, .gitignore). */
export const kind = (file) => { const name = path.posix.basename(file), dot = name.lastIndexOf("."); return dot > 0 ? name.slice(dot + 1).toLowerCase() : name; };
/** `**` any folders, `*` anything inside one name, `{a,b}` one of them. Nothing else is special. */
export const shape = (glob) => new RegExp(`^${glob.replace(/\*\*\/|\*\*|\*|\{[^}]*\}|[.+?^$()|[\]\\]/g, (part) => part === "**/" ? "(?:[^/]+/)*" : part === "**" ? ".+" : part === "*" ? "[^/]*"
  : part[0] === "{" ? `(?:${part.slice(1, -1).split(",").map((one) => one.replace(/[.+?^$()|[\]\\*]/g, "\\$&")).join("|")})` : `\\${part}`)}$`);
/** A family names its folder: a place that begins with `*` takes files from everywhere. The bare `*` is the top's own files. */
export const fromEverywhere = (place) => place.startsWith("*") && place !== "*";

const git = (root, ...args) => execFileSync("git", ["-C", root, "-c", "core.quotePath=false", ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
/** What git holds. */
export const tracked = (root) => git(root, "ls-files", "-z").split("\0").filter(Boolean);
/** The licence a file names in its first five lines, for every file in git that names one. */
export function headers(root) {
  let said = ""; try { said = git(root, "grep", "-I", "-n", "-o", "-E", "SPDX-License-Identifier: [A-Za-z0-9.-]+"); } catch (error) { if (error.status !== 1) throw error; }
  const found = new Map(); for (const line of said.split("\n")) { const m = /^(.+?):(\d+):SPDX-License-Identifier: (.+)$/.exec(line); if (m && Number(m[2]) <= 5 && !found.has(m[1])) found.set(m[1], m[3]); }
  return found;
}
const digest = (at) => createHash("sha256").update(readFileSync(at)).digest("hex");

/** The rule against its vectors, before it judges: the checker is checked first. */
export function rulesHold(vectors) {
  const places = Array.isArray(vectors?.places) ? vectors.places : [];
  if (!places.some((one) => one.everywhere === true) || !places.some((one) => one.everywhere === false)) return [`${PLACES} holds no place of one verdict or the other: the rule is not checked`];
  return places.filter((one) => fromEverywhere(String(one.place)) !== one.everywhere)
    .map((one) => `${PLACES}: the rule reads ${one.place} as ${fromEverywhere(String(one.place)) ? "from everywhere" : "naming its folder"}, its vector does not`);
}

/** Every place where the registry and the files differ, in the words of Iron-Flow's rules. */
export function faults(root, reg, vectors, held = tracked(root), named = headers(root)) {
  const out = [...rulesHold(vectors)];
  const list = (one) => (Array.isArray(one) ? one : []), map = (one) => (one && typeof one === "object" && !Array.isArray(one) ? one : {});
  const families = list(reg.families), own = list(reg.own), licences = map(reg.licences), makers = map(reg.makers), kindsOfOwn = new Set(list(reg.of_its_own));
  const said = (one, what, names) => names.forEach((name) => { if (!String(one[name] ?? "").trim()) out.push(`${what} does not say: ${name}`); });
  const licence = (one, what) => { if (one.licence && !Object.hasOwn(licences, one.licence)) out.push(`${what} names the licence ${one.licence}, which the registry does not know`); };
  const maker = (one, what) => { if (one.by && !Object.hasOwn(makers, one.by)) out.push(`${what} says it is made by ${one.by}, which the registry does not know`); };
  const ids = new Set();
  for (const one of families) {
    const what = `the family ${one.id}`;
    said(one, what, ["is", "by", "licence", "answers"]); licence(one, what); maker(one, what);
    if (ids.has(one.id)) out.push(`${what} stands there twice`); ids.add(one.id);
    if (one.by === "a program" && !one.again) out.push(`${what} is made by a program and does not say how it is made again`);
    for (const program of String(one.again ?? "").match(/(?<![\w/-])[\w.-]+(?:\/[\w.-]+)+\.(?:mjs|py|sh|ts)/g) ?? []) if (!existsSync(path.join(root, /^cd (\S+)/.exec(one.again)?.[1] ?? "", program))) out.push(`${what} is made again with ${program}, which is not there`);
    for (const place of list(one.in)) if (fromEverywhere(String(place))) out.push(`${what} takes files from everywhere (${place}): a family names its folder`);
    for (const each of list(one.kinds)) if (kindsOfOwn.has(each)) out.push(`${what} takes .${each} files: each of those needs a line of its own`); else if (/[*{]/.test(each)) out.push(`${what} takes the kind ${each}: a kind is named, not guessed`);
  }
  const ready = families.map((one) => ({ ...one, places: list(one.in).map((place) => shape(String(place))), except: list(one.but).map((place) => shape(String(place))), kinds: new Set(list(one.kinds)) }));
  const fits = (family, file) => family.kinds.has(kind(file)) && family.places.some((one) => one.test(file)) && !family.except.some((one) => one.test(file));
  const lined = new Set(own.map((one) => one.file)), takes = new Map(ready.map((one) => [one.id, []]));
  for (const file of held) {
    if (lined.has(file)) continue;
    const found = ready.filter((one) => fits(one, file));
    if (found.length === 1) takes.get(found[0].id).push(file);
    else if (found.length) out.push(`${file} belongs to ${found.length} families: ${found.map((one) => one.id).join(", ")}`);
    else out.push(kindsOfOwn.has(kind(file)) ? `${file} has no line of its own: look into it, then give it one with its sha256` : `${file} belongs to no family`);
  }
  for (const [id, files] of takes) if (!files.length) out.push(`the family ${id} has no file any more`);
  const other = new Map(list(reg.other_licence).map((one) => [one.file, one.says]));
  const familyOf = new Map([...takes].flatMap(([id, files]) => files.map((file) => [file, families.find((one) => one.id === id).licence])));
  for (const [file, says] of named) if (familyOf.has(file) && says !== familyOf.get(file) && other.get(file) !== says) out.push(`${file} says ${says}, its family says ${familyOf.get(file)}`);
  for (const [file, says] of other) if (named.get(file) !== says) out.push(`${file} is listed with the licence ${says}, which its first lines do not name`);
  const holds = new Set(held), names = new Set();
  for (const one of own) {
    said(one, one.file, ["is", "from", "licence", "models", "sha256"]); licence(one, one.file);
    if (names.has(one.file)) out.push(`${one.file} has two lines of its own`); names.add(one.file);
    if (!holds.has(one.file)) out.push(`${one.file} has a line of its own and is not in git`);
    else if (existsSync(path.join(root, one.file)) && digest(path.join(root, one.file)) !== one.sha256) out.push(`${one.file} is not the file that was looked into: its digest has changed`);
  }
  return out;
}

/** The faults of a checkout: its registry and vectors read, then judged; a registry that cannot be read is one fault that says so. */
export function check(root) {
  let reg, vectors;
  try { reg = read(readFileSync(path.join(root, FILES), "utf8"), FILES); } catch (error) { return { read: false, faults: [`${FILES} cannot be read: ${error.code ?? error.message}`] }; }
  try { vectors = read(readFileSync(path.join(root, PLACES), "utf8"), PLACES); } catch (error) { return { read: false, faults: [`${PLACES} cannot be read: the rule is not checked (${error.code ?? error.message})`] }; }
  return { read: true, faults: faults(root, reg, vectors), files: tracked(root).length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".."));
  const { read: readable, faults: found, files } = check(root);
  for (const one of found) console.log(one);
  console.log(found.length ? `${found.length} fault(s) in the file registry` : `${files} files in git, each with one entry`);
  process.exitCode = !readable ? 2 : found.length ? 1 : 0;
}
