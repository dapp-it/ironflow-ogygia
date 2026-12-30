// node --test box/example.test.mjs - the example of the README: its text there is box/example.mjs, and its commands do what the README says;
// and the German pages in docs/de/: each is held to its English page
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { HOME } from "./box.mjs";
import { NODE_LEAST } from "./doctor.mjs";
import { scratch } from "./scratch.mjs";
import { BOX } from "./tiers.mjs";

const COMMANDS = `mkdir -p try/in && echo "one two three" > try/in/words
run node box/example.mjs try sh -c 'wc -w < in/words > out/count'
node box/result.mjs try/out count                # 3
run node box/example.mjs try cat /etc/passwd     # No such file or directory: the program does not see it
`;
/** The PATH of the commands below: the node that runs these tests first. box/example.mjs hands its PATH on to the step. */
const PATH = `${join(process.execPath, "..")}:${process.env.PATH}`;
/** These lines of bash in a new folder that holds this box as box/, with run as it stands where the group is this user's already. */
const typed = (lines) => {
  const dir = scratch("example-"); symlinkSync(join(HOME, "box"), join(dir, "box")); mkdirSync(join(dir, "try/in"), { recursive: true });
  return { dir, ...spawnSync("bash", ["-c", `run() { "$@"; }\n${lines}`], { cwd: dir, encoding: "utf8", env: { ...process.env, PATH } }) };
};
/** The folders box/example.mjs shows a step, read from its text: the README shows that file word for word, so it stays as it is. */
const SHOWN = JSON.parse(`[${/runtime: \[([^\]]*)\]/.exec(readFileSync(join(HOME, "box/example.mjs"), "utf8"))[1]}]`);
/** Why a step of box/example.mjs finds no node on this path, or false where it finds one: a folder of the path that the step is shown by
 *  its name and that holds a node lying in what the step is shown. A Node.js installed with nvm lies in the home folder, which the box
 *  rightly shows no step. That is no missing part of the box, so the test of node is left out with this reason, also where tier 2 is forced. */
function noNode(path = PATH, shown = SHOWN) {
  const within = (one, folder) => one === folder || one.startsWith(`${folder}/`), real = (one) => { try { return realpathSync(one); } catch { return null; } };
  const places = shown.map(real).filter(Boolean), nodes = path.split(":").filter((folder) => folder.startsWith("/")).map((folder) => ({ folder, node: real(join(folder, "node")) })).filter((one) => one.node);
  if (nodes.some(({ folder, node }) => shown.some((one) => within(folder, one)) && places.some((one) => within(node, one)))) return false;
  return `no node lies in the folders box/example.mjs shows a step (${shown.join(", ")}): ${nodes.length ? `the node on PATH is ${nodes[0].node}` : "PATH holds none"}`;
}

test("the README shows box/example.mjs word for word, and the commands the next test types", (t) => {
  const readme = join(HOME, "README.md"), example = readFileSync(join(HOME, "box/example.mjs"), "utf8");
  if (!existsSync(readme) && !existsSync(join(HOME, ".github"))) return t.diagnostic("box/ lies here without its repository, so there is no README to hold");
  const text = readFileSync(readme, "utf8");
  assert.ok(text.includes(`\`\`\`js\n${example}\`\`\`\n`), "the README's js block is box/example.mjs"); assert.ok(text.includes(`\`\`\`bash\n${COMMANDS}\`\`\`\n`), "its bash block is COMMANDS");
});

/** The texts and their German pages. A German page says what its English page says, part for part. */
const PAGES = [["README.md", "docs/de/README.md"], ["INSTALL.md", "docs/de/INSTALL.md"], ["CHANGELOG.md", "docs/de/CHANGELOG.md"], ["SECURITY.md", "docs/de/SECURITY.md"],
  ["docs/walls.md", "docs/de/walls.md"], ["docs/tiny-vm.md", "docs/de/tiny-vm.md"], ["docs/words.md", "docs/de/words.md"], ["vm/README.md", "docs/de/vm/README.md"]];
/** What a page is made of, whatever its language: its code blocks word for word, how many headings of each level, list points and table rows
 *  it has, and where its links to other files lead. */
function shape(text) {
  const blocks = [], counts = { h1: 0, h2: 0, h3: 0, points: 0, rows: 0 }, links = []; let block = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("```")) { if (block === null) block = [line]; else { blocks.push([...block, line].join("\n")); block = null; } continue; }
    if (block) { block.push(line); continue; }
    const heading = /^(#{1,3}) /.exec(line); if (heading) counts[`h${heading[1].length}`]++;
    if (/^\s*- /.test(line)) counts.points++;
    if (line.trimStart().startsWith("|")) counts.rows++;
    for (const [, target] of line.matchAll(/\]\(([^)\s]+)\)/g)) if (!/^[a-z]+:/.test(target) && !target.startsWith("#")) links.push(target.split("#")[0]);
  }
  return { blocks, counts, links, open: block !== null };
}

test("every text has a German page in docs/de/ with the same code, headings, list points and table rows, and each page's links lead to files that are there", (t) => {
  if (!existsSync(join(HOME, "README.md")) && !existsSync(join(HOME, ".github"))) return t.diagnostic("box/ lies here without its repository, so there are no texts to hold");
  for (const [english, german] of PAGES) {
    assert.ok(existsSync(join(HOME, german)), `${english} has its German page ${german}`);
    const [en, de] = [english, german].map((file) => shape(readFileSync(join(HOME, file), "utf8")));
    assert.equal(en.open || de.open, false, `${english} and ${german}: every code block is closed`);
    assert.deepEqual(de.counts, en.counts, `${german} has the headings, list points and table rows of ${english}`);
    assert.equal(de.blocks.length, en.blocks.length, `${german} has as many code blocks as ${english}`);
    en.blocks.forEach((block, at) => assert.equal(de.blocks[at], block, `${german}: its code block ${at + 1} is the one of ${english}, word for word`));
    for (const [file, page] of [[english, en], [german, de]]) for (const target of page.links) assert.ok(existsSync(join(HOME, dirname(file), target)), `${file} links to ${target}, which is not there`);
    assert.ok(en.links.some((target) => join(dirname(english), target) === german), `${english} names its German page`);
    assert.ok(de.links.some((target) => join(dirname(german), target) === english), `${german} names its English page`);
  }
});

/** Every file of this repository as git lists it; where this is no checkout of git, every file that lies here, but for git's own folder. */
function tracked() {
  const listed = spawnSync("git", ["-C", HOME, "ls-files", "-z"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (!listed.error && listed.status === 0 && listed.stdout) return listed.stdout.split("\0").filter(Boolean);
  const below = (folder) => readdirSync(join(HOME, folder), { withFileTypes: true }).flatMap((one) => one.name === ".git" || one.name === "node_modules" ? [] : one.isDirectory() ? below(join(folder, one.name)) : [join(folder, one.name)]);
  return below("");
}

test("no name that an earlier project left is in a file of this repository, or in a file's own name: the group's prefix, the names in tests and the variables that 3.0.0 renamed. The one line of the CHANGELOG that says what the variable for the evidence folder was called is the only exception", (t) => {
  if (!existsSync(join(HOME, "README.md")) && !existsSync(join(HOME, ".github"))) return t.diagnostic("box/ lies here without its repository, so there are no files of it to read");
  // each name is built from its parts, so that this file does not hold one itself
  const variable = ["LAB", "OUT"].join("_"), kept = "OGYGIA_OUT";
  const old = [[["world", "step", ""].join("-"), "the old prefix of a step's control group"], [["world", "test", ""].join("-"), "the old prefix of a test's control group"], [["world", "worker"].join("-"), "the old name in what a test's step prints"],
    [variable, "the old variable for the evidence folder"], [["SHOWCASE", "OLLAMA", "URL"].join("_"), "an old name of a caller's variable"], [["STEP", "TOKENS"].join("_"), "an old name of a caller's variable"], [["STEP", "REQUESTS"].join("_"), "an old name of a caller's variable"]];
  const files = tracked(), found = []; assert.ok(files.includes("box/example.test.mjs") && files.includes("CHANGELOG.md"), "the files of this repository are found");
  for (const file of files) {
    for (const [name, what] of old) if (file.includes(name)) found.push({ file, line: 0, name, what, times: 1, text: "" });
    let text; try { text = readFileSync(join(HOME, file), "latin1"); } catch (error) { if (["ENOENT", "EISDIR"].includes(error.code)) continue; throw error; }   // removed and not committed yet, or a folder of another repository
    text.split("\n").forEach((line, at) => { for (const [name, what] of old) { const times = line.split(name).length - 1; if (times) found.push({ file, line: at + 1, name, what, times, text: line }); } });
  }
  // the exception: in the CHANGELOG and in its German page, one line that names the old variable once, and the new one with it
  const excepted = (hit) => ["CHANGELOG.md", "docs/de/CHANGELOG.md"].includes(hit.file) && hit.name === variable && hit.times === 1 && hit.text.includes(kept);
  assert.deepEqual(found.filter((hit) => !excepted(hit)).map((hit) => `${hit.file}${hit.line ? `:${hit.line}` : ", in its own name"}: ${hit.what}${hit.times > 1 ? `, ${hit.times} times` : ""}`), [], "an old name is back");
  for (const page of ["CHANGELOG.md", "docs/de/CHANGELOG.md"]) assert.ok(found.filter((hit) => hit.file === page).length <= 1, `${page} names the old variable in one line at most`);
});

test("no compiled Python file is a file of this repository: Python writes one beside a file it imports, and .gitignore names both of its forms", (t) => {
  const listed = spawnSync("git", ["-C", HOME, "ls-files", "-z"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (!existsSync(join(HOME, ".git"))) return t.diagnostic("this is no checkout of git, so nobody here can say which files the repository holds");
  assert.ok(!listed.error && listed.status === 0, `git lists the files of this checkout: ${listed.error?.message ?? listed.stderr}`);
  const files = listed.stdout.split("\0").filter(Boolean); assert.ok(files.includes("box/example.test.mjs") && files.includes("vm/confine.py"), "the files of this repository are found");
  assert.deepEqual(files.filter((file) => /(^|\/)__pycache__\/|\.py[cod]$/.test(file)), [], "a compiled Python file is tracked");
  const ignored = readFileSync(join(HOME, ".gitignore"), "utf8").split("\n");
  for (const line of ["__pycache__/", "*.pyc"]) assert.ok(ignored.includes(line), `.gitignore has the line ${line}`);
});

test("the texts agree that a release exists: none says that no release has been published, and the changelog names the first one, in both languages", (t) => {
  if (!existsSync(join(HOME, "README.md")) && !existsSync(join(HOME, ".github"))) return t.diagnostic("box/ lies here without its repository, so there are no texts to hold");
  const none = [/no release (of Ogygia )?has been published yet/i, /(Bisher|Noch) ist keine Veröffentlichung( \(Release\))?( von Ogygia)? erschienen/i, /until there is a first one/i, /Bis es eine erste gibt/i];
  for (const page of ["CHANGELOG.md", "INSTALL.md", "SECURITY.md", "docs/words.md", "README.md"].flatMap((one) => [one, `docs/de/${one.replace(/^docs\//, "")}`])) {
    const text = readFileSync(join(HOME, page), "utf8").replace(/\s+/g, " ");
    for (const words of none) assert.doesNotMatch(text, words, `${page} still says that there is no release`);
  }
  const words = (page) => readFileSync(join(HOME, page), "utf8").replace(/\s+/g, " ");
  assert.match(words("CHANGELOG.md"), /The first release is 3\.1\.1, published on 2026-12-30\./, "CHANGELOG.md names the first release");
  assert.match(words("docs/de/CHANGELOG.md"), /Die erste Veröffentlichung ist 3\.1\.1, erschienen am 2026-12-30\./, "docs/de/CHANGELOG.md names the first release");
  // which release gets a security fix: the latest and no older one
  assert.match(words("SECURITY.md"), /Only the latest release gets security fixes\. Older releases get none/, "SECURITY.md says which release gets fixes");
  assert.match(words("docs/de/SECURITY.md"), /Nur die neueste Veröffentlichung bekommt Sicherheitskorrekturen\. Ältere bekommen keine/, "docs/de/SECURITY.md says which release gets fixes");
});

/** The versions of a changelog from 3.1.2 on whose heading has a date and whose entry lacks the line with the result of the walls' test by hand. */
function untested(text, line) {
  const parts = text.split(/^## /m).slice(1), newer = ([a, b, c]) => a > 3 || (a === 3 && (b > 1 || (b === 1 && c >= 2)));
  return parts.flatMap((part) => {
    const head = /^(\d+)\.(\d+)\.(\d+) \((\d{4}-\d{2}-\d{2})\)\n/.exec(part);
    if (!head || !newer(head.slice(1, 4).map(Number))) return [];
    return part.split(/^- /m).slice(1).some((point) => line.test(point.replace(/\s+/g, " "))) ? [] : [head.slice(1, 4).join(".")];
  });
}

test("before every release the walls are tested by hand: the README names the command and says that the result goes into the changelog, and no version with a date lacks that line, in both languages", (t) => {
  if (!existsSync(join(HOME, "README.md")) && !existsSync(join(HOME, ".github"))) return t.diagnostic("box/ lies here without its repository, so there are no texts to hold");
  const command = "run env OGYGIA_TIER=2 node --test box/*.test.mjs";
  const pages = [["README.md", "CHANGELOG.md", "## Before a release", /^The walls, tested by hand before this release: .*Node\.js \d+\.\d+\.\d+.* \d+ passed, \d+ failed, \d+ skipped/],
    ["docs/de/README.md", "docs/de/CHANGELOG.md", "## Vor einer Veröffentlichung", /^Die Wände, vor dieser Veröffentlichung von Hand getestet: .*Node\.js \d+\.\d+\.\d+.* \d+ bestanden, \d+ fehlgeschlagen, \d+ übersprungen/]];
  for (const [readme, changelog, heading, line] of pages) {
    const rule = readFileSync(join(HOME, readme), "utf8").split(/^(?=## )/m).find((part) => part.startsWith(heading + "\n"));
    assert.ok(rule, `${readme} has the part "${heading}"`);
    assert.ok(rule.includes("`" + command + "`"), `${readme} names the command`); assert.ok(rule.includes("CHANGELOG.md"), `${readme} says where the result goes`);
    assert.deepEqual(untested(readFileSync(join(HOME, changelog), "utf8"), line), [], `${changelog}: a version with a date has no line with the result of the walls' test`);
    // the check is checked: an entry with a date and without the line is found, one with the line is not, and neither is one without a date or an older one
    const point = line.source.includes("passed") ? "- The walls, tested by hand before this release: one computer; Node.js 24.22.2;\n  commit abc1234; 190 passed, 0 failed, 1 skipped (why).\n" : "- Die Wände, vor dieser Veröffentlichung von Hand getestet: ein Computer; Node.js 24.22.2;\n  Commit abc1234; 190 bestanden, 0 fehlgeschlagen, 1 übersprungen (warum).\n";
    assert.deepEqual(untested(`intro\n\n## 4.0.0 (not yet on main)\n\n- a\n\n## 3.2.0 (2027-01-02)\n\n- a\n\n## 3.1.3 (2027-01-01)\n\n- a\n${point}\n## 3.1.1 (2026-12-30)\n\n- a\n`, line), ["3.2.0"]);
  }
});

test("the install guide gives the floor as a sum beside its OGYGIA_LEAVE_FREE line, in both languages: 512 MB together under 1 GiB, 1024 MB together under 2 GiB (box/room.test.mjs holds the box to these sums)", (t) => {
  if (!existsSync(join(HOME, "README.md")) && !existsSync(join(HOME, ".github"))) return t.diagnostic("box/ lies here without its repository, so there are no texts to hold");
  for (const page of ["INSTALL.md", "docs/de/INSTALL.md"]) {
    const text = readFileSync(join(HOME, page), "utf8").replace(/\s+/g, " ");
    assert.match(text, /- 1073741824 \(1 GiB\): [^-]*512 MB[^-]*500 MB[^-]*256 MB/, `${page} gives the sum and the examples for 1 GiB`);
    assert.match(text, /- 2147483648 \(2 GiB\): [^-]*1024 MB[^-]*500 MB/, `${page} gives the sum and the example for 2 GiB`);
  }
});

test("GitHub runs the tests twice: the check \"tests\" on Node.js 24, and a check of its own on exactly the oldest Node.js the box takes; the install guide says in both languages that this oldest one gets no more fixes", (t) => {
  if (!existsSync(join(HOME, ".github"))) return t.diagnostic("box/ lies here without its repository, so there is no workflow to hold");
  const workflow = readFileSync(join(HOME, ".github/workflows/ci.yml"), "utf8"), least = NODE_LEAST.replaceAll(".", "\\.");
  assert.match(workflow, /^ {10}- \{runner: ubuntu-24\.04, check: tests, node: '24'\}$/m, "the check the rules of main ask for keeps its name");
  assert.match(workflow, new RegExp(`^ {10}- \\{runner: ubuntu-24\\.04, check: 'tests \\(Node\\.js ${least}\\)', node: '${least}'\\}$`, "m"), `a check of its own on exactly ${NODE_LEAST}`);
  assert.match(workflow, /^ {10}node-version: \$\{\{ matrix\.node \}\}$/m, "and each check sets up its own Node.js");
  for (const [page, words] of [["INSTALL.md", /Node\.js 18 gets no more security fixes from its makers/g], ["docs/de/INSTALL.md", /Node\.js 18 bekommt von seinen Herstellern keine Sicherheitskorrekturen mehr/g]])
    assert.equal(readFileSync(join(HOME, page), "utf8").replace(/\s+/g, " ").match(words)?.length, 2, `${page} says it in both of its guides`);
});

test("on GitHub the tests have a limit of their own, well below the job's: tests that do not end are red there, and the step says what still ran", (t) => {
  if (!existsSync(join(HOME, ".github"))) return t.diagnostic("box/ lies here without its repository, so there is no workflow to hold");
  const workflow = readFileSync(join(HOME, ".github/workflows/ci.yml"), "utf8");
  const job = Number(/^ {4}timeout-minutes: (\d+)$/m.exec(workflow)?.[1]) * 60, most = Number(/^ {10}MOST_S: '(\d+)'$/m.exec(workflow)?.[1]);
  assert.ok(most >= 120, `the limit of the tests is a number of seconds, and no run of them here took a tenth of 120 s: ${most}`);
  assert.ok(most * 2 <= job, `the job (${job} s) lasts at least twice as long as the tests may (${most} s): GitHub ends a job at its limit without a word of the tests`);
  assert.match(workflow, /^ {12}OGYGIA_TIER=\$tier node --test --test-reporter=tap "\$\{tests\[@\]\}" > "\$tap" &$/m, "the tests run beside the step, so the step can watch the clock");
  assert.match(workflow, /^ {10}left=\$MOST_S$/m, "one limit for all tests together, the box's and the tiny VM's launcher's");
  assert.match(workflow, /echo "\$name: the tests did not end within \$MOST_S s\."/, "at the limit the step says so");
  assert.match(workflow, /^ {14}ps .*--forest/m, "and shows the programs that still run");
});

test("the README's commands: the program reads in/, writes out/, and does not see a file of the computer it was not given", { skip: BOX }, () => {
  const { dir, stdout, stderr, status } = typed(COMMANDS);
  assert.match(stdout, /^3$/m, stderr); assert.equal(readFileSync(join(dir, "try/out/count"), "utf8").trim(), "3");
  assert.match(stdout, /^\| cat: \/etc\/passwd: No such file or directory$/m); assert.equal(status, 1, "the exit code is the program's");
  const missing = typed("run node box/example.mjs nowhere true"), called = typed("run node box/example.mjs try");
  assert.equal(missing.stderr, "nowhere: no such folder\n"); assert.equal(missing.status, 1); assert.equal(called.stderr, "usage: node box/example.mjs FOLDER COMMAND...\n"); assert.equal(called.status, 1);
});

test("the example's program cannot change what it reads or see a file beside its folders, and is ended over its disk", { skip: BOX }, () => {
  // over its disk by names: 14,000 empty files, each a place in the disk's table that the box counts as 4 KB, 55 MB together. They are made
  // without writing data, so how fast the disk is, or how busy, does not decide whether the step gets there within the example's 10 s.
  // That bytes written end a step as well: room.test.mjs, "one file without end, many files"
  const beside = scratch("beside-"); writeFileSync(join(beside, "mine"), "not for the program");
  const { dir, stdout } = typed(`echo kept > try/in/words; echo beside > try/secret
run node box/example.mjs try sh -c 'echo changed > in/words; cat ${beside}/mine secret; ls'
run node box/example.mjs try sh -c 'i=0; while [ $i -lt 14000 ]; do : > out/$i; i=$((i+1)); done; sleep 5'; echo "exit $?"`);
  assert.equal(readFileSync(join(dir, "try/in/words"), "utf8"), "kept\n"); assert.match(stdout, /in\/words: Read-only file system/);
  assert.ok(!stdout.includes("not for the program") && !/^\| beside$/m.test(stdout)); assert.match(stdout, /^\| in\n\| out$/m, "its folder holds in/ and out/ only");
  assert.match(stdout, /over: 'it wrote more than its 50 MB and was ended'/); assert.match(stdout, /^exit 1$/m);
});

test("a link the example's program leaves as its result is named when it ends, and the README's way of reading a result does not follow it", { skip: BOX }, () => {
  const beside = scratch("beside-"); writeFileSync(join(beside, "mine"), "not for a result");
  const { stdout, stderr } = typed(`run node box/example.mjs try sh -c 'ln -s ${beside}/mine out/count; mkfifo out/pipe'; echo "exit $?"
node box/result.mjs try/out count; echo "read $?"
node box/result.mjs try/out pipe; echo "read $?"`);
  assert.match(stdout, /^exit 0$/m, "the step is not refused"); assert.match(stdout, /notPlain: \{/); assert.match(stdout, /path: 'out\/count',\s+kind: 'link'/); assert.match(stdout, /path: 'out\/pipe', kind: 'pipe'/);
  assert.ok(!stdout.includes("not for a result"), "the file the link points to is not printed"); assert.equal((stdout.match(/^read 1$/gm) ?? []).length, 2);
  assert.equal(stderr, '"count" is a link: a link is never followed\n"pipe" is a pipe, not a plain file\n');
});

test("of /proc a closed step reads its own processes and a short list that programs need; every other entry is covered and gives nothing, and the step cannot take a cover away", { skip: BOX }, () => {
  const kept = ["meminfo", "stat", "uptime", "cpuinfo", "loadavg", "version", "filesystems", "cgroups", "sys/kernel/random/boot_id", "self/mountinfo", "self/status", "mounts", "net/dev"];
  const covered = ["cmdline", "modules", "vmstat", "diskstats", "partitions", "interrupts", "kallsyms", "devices", "swaps", "zoneinfo", "buddyinfo", "softirqs", "crypto", "iomem", "ioports", "consoles", "misc", "keys", "kmsg", "kcore"].filter((one) => existsSync(`/proc/${one}`));
  const folders = ["bus", "irq", "fs", "driver", "tty", "scsi", "acpi", "pressure", "sysvipc"].filter((one) => existsSync(`/proc/${one}`));
  assert.ok(covered.length >= 10 && folders.length >= 4, "this computer has the entries this test asks for");
  const { stdout, stderr } = typed(`run node box/example.mjs try sh -c 'for one in ${kept.join(" ")}; do [ -n "$(head -c 1 /proc/$one)" ] && echo "read $one"; done
for one in ${covered.join(" ")}; do echo "covered $one: $(cat /proc/$one 2>&1 | wc -c) bytes"; done
for one in ${folders.join(" ")}; do echo "folder $one: $(ls -A /proc/$one | wc -l) entries"; done
ls /proc | grep -v "^[0-9]*$" | tr "\\n" " "; echo
echo "boot $(cat /proc/sys/kernel/random/boot_id)"
umount /proc/cmdline 2>&1; umount -l /proc/bus 2>&1; echo taken > /proc/cmdline; mkdir /proc/bus/mine; mount -t proc proc /proc 2>&1
echo "after: $(cat /proc/cmdline | wc -c) bytes, $(ls -A /proc/bus | wc -l) entries"'`);
  for (const one of kept) assert.ok(stdout.includes(`| read ${one}\n`), `${one} stays: ${stdout}${stderr}`);
  for (const one of covered) assert.ok(stdout.includes(`| covered ${one}: 0 bytes\n`), `${one} gives nothing: ${stdout}`);
  for (const one of folders) assert.ok(stdout.includes(`| folder ${one}: 0 entries\n`), `${one} is empty: ${stdout}`);
  // every name the step lists is still there, so a program that looks for one finds it, empty
  const listed = /^\| ((?:\S+ )+)$/m.exec(stdout)?.[1].trim().split(" ") ?? []; for (const one of [...covered, ...folders]) assert.ok(listed.includes(one), `${one} is listed: ${listed}`);
  assert.ok(stdout.includes(`| boot ${readFileSync("/proc/sys/kernel/random/boot_id", "utf8")}`), "docs/walls.md says it: this number is the computer's, the same in every step");
  assert.match(stdout, /^\| after: 0 bytes, 0 entries$/m, `no cover was taken away or written into: ${stdout}`);
});

test("python3 and sh run in the closed box with /proc covered, and what they ask of the computer is answered", { skip: BOX }, () => {
  const { stdout, stderr } = typed(`run node box/example.mjs try sh -c 'echo "sh $(nproc)"'; echo "exit $?"
run node box/example.mjs try python3 -c 'import os, platform, uuid, threading, subprocess; t = threading.Thread(target=lambda: None); t.start(); t.join(); print("python", os.cpu_count() > 0, len(platform.release()) > 0, len(str(uuid.uuid4())), os.getloadavg()[0] >= 0, subprocess.run(["sh", "-c", "echo child"], capture_output=True, text=True).stdout.strip())'; echo "exit $?"`);
  assert.match(stdout, /^\| sh \d+$/m, stderr); assert.match(stdout, /^\| python True True 36 True child$/m, stdout + stderr);
  assert.equal((stdout.match(/^exit 0$/gm) ?? []).length, 2, stdout + stderr);
});

test("node runs in the closed box with /proc covered, and what it asks of the computer is answered", { skip: BOX || noNode() }, () => {
  const { stdout, stderr } = typed(`run node box/example.mjs try node -e 'const os = require("node:os"); console.log("node", os.cpus().length > 0, os.totalmem() > 0, os.freemem() > 0, os.uptime() > 0, os.loadavg().length, require("node:crypto").randomUUID().length, require("node:child_process").execFileSync("sh", ["-c", "echo child"]).toString().trim())'; echo "exit $?"`);
  assert.match(stdout, /^\| node true true true true 3 36 child$/m, stdout + stderr);
  assert.equal((stdout.match(/^exit 0$/gm) ?? []).length, 1, stdout + stderr);
});

test("the test of node is left out only where a step of box/example.mjs finds no node: a node in the home folder is none, one in a folder the step is shown is one", () => {
  const usr = scratch("usr-"), home = scratch("home-"), shown = [usr, "/no/such/folder"];
  for (const folder of [join(usr, "bin"), join(usr, "linked"), join(home, ".nvm/versions/node/v26.1.0/bin")]) mkdirSync(folder, { recursive: true });
  const own = join(home, ".nvm/versions/node/v26.1.0/bin"); writeFileSync(join(own, "node"), "", { mode: 0o755 });
  assert.equal(noNode(`${own}:${join(usr, "bin")}`, shown), `no node lies in the folders box/example.mjs shows a step (${shown.join(", ")}): the node on PATH is ${realpathSync(join(own, "node"))}`);
  assert.equal(noNode(`relative:${join(usr, "bin")}`, shown), `no node lies in the folders box/example.mjs shows a step (${shown.join(", ")}): PATH holds none`);
  // a link in a shown folder to a node outside leads nowhere in the box
  symlinkSync(join(own, "node"), join(usr, "linked/node")); assert.match(noNode(join(usr, "linked"), shown), /^no node lies in the folders/);
  writeFileSync(join(usr, "bin/node"), "", { mode: 0o755 }); assert.equal(noNode(`${own}:${join(usr, "bin")}`, shown), false, "a later folder of PATH holds one the step sees");
  assert.deepEqual(SHOWN, ["/usr", "/bin", "/sbin", "/lib", "/lib64"], "what box/example.mjs shows, read from its text");
});

test("a closed step has its own processes, network, IPC, host name and cgroup view and no capability, and still reads the computer's name", { skip: BOX }, () => {
  const views = ["user", "mnt", "pid", "net", "ipc", "uts", "cgroup"];
  const { stdout, stderr } = typed(`run node box/example.mjs try sh -c 'for one in ${views.join(" ")}; do echo "$one $(readlink /proc/self/ns/$one)"; done; grep CapEff /proc/self/status; ulimit -c; ls -d /proc/[0-9]*; cat /proc/sys/kernel/hostname'`);
  for (const one of views) { const seen = new RegExp(`^\\| ${one} (${one}:\\[\\d+\\])$`, "m").exec(stdout)?.[1]; assert.ok(seen, `${one}: ${stdout}${stderr}`); assert.notEqual(seen, readlinkSync(`/proc/self/ns/${one}`), `${one} is its own`); }
  assert.match(stdout, /^\| CapEff:\s+0{16}$/m); assert.match(stdout, /^\| 0$/m, "no core dump"); assert.match(stdout, /^\| \/proc\/1$/m);
  assert.ok(stdout.includes(`| ${hostname()}\n`), "docs/walls.md says that the computer's name is seen");
});
