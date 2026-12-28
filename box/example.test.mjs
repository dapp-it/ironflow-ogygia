// node --test box/example.test.mjs - the example of the README: its text there is box/example.mjs, and its commands do what the README says
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { HOME } from "./box.mjs";
import { scratch } from "./scratch.mjs";
import { BOX } from "./tiers.mjs";

const COMMANDS = `mkdir -p try/in && echo "one two three" > try/in/words
run node box/example.mjs try sh -c 'wc -w < in/words > out/count'
cat try/out/count                                # 3
run node box/example.mjs try cat /etc/passwd     # No such file or directory: the program does not see it
`;
/** These lines of bash in a new folder that holds this box as box/, with run as it stands where the group is this user's already. */
const typed = (lines) => {
  const dir = scratch("example-"); symlinkSync(join(HOME, "box"), join(dir, "box")); mkdirSync(join(dir, "try/in"), { recursive: true });
  return { dir, ...spawnSync("bash", ["-c", `run() { "$@"; }\n${lines}`], { cwd: dir, encoding: "utf8", env: { ...process.env, PATH: `${join(process.execPath, "..")}:${process.env.PATH}` } }) };
};

test("the README shows box/example.mjs word for word, and the commands the next test types", (t) => {
  const readme = join(HOME, "README.md"), example = readFileSync(join(HOME, "box/example.mjs"), "utf8");
  if (!existsSync(readme) && !existsSync(join(HOME, ".github"))) return t.diagnostic("box/ lies here without its repository, so there is no README to hold");
  const text = readFileSync(readme, "utf8");
  assert.ok(text.includes(`\`\`\`js\n${example}\`\`\`\n`), "the README's js block is box/example.mjs"); assert.ok(text.includes(`\`\`\`bash\n${COMMANDS}\`\`\`\n`), "its bash block is COMMANDS");
});

test("the README's commands: the program reads in/, writes out/, and does not see a file of the computer it was not given", { skip: BOX }, () => {
  const { dir, stdout, stderr, status } = typed(COMMANDS);
  assert.match(stdout, /^3$/m, stderr); assert.equal(readFileSync(join(dir, "try/out/count"), "utf8").trim(), "3");
  assert.match(stdout, /^\| cat: \/etc\/passwd: No such file or directory$/m); assert.equal(status, 1, "the exit code is the program's");
  const missing = typed("run node box/example.mjs nowhere true"), called = typed("run node box/example.mjs try");
  assert.equal(missing.stderr, "nowhere: no such folder\n"); assert.equal(missing.status, 1); assert.equal(called.stderr, "usage: node box/example.mjs FOLDER COMMAND...\n"); assert.equal(called.status, 1);
});

test("the example's program cannot change what it reads or see a file beside its folders, and is ended over its disk", { skip: BOX }, () => {
  const beside = scratch("beside-"); writeFileSync(join(beside, "mine"), "not for the program");
  const { dir, stdout } = typed(`echo kept > try/in/words; echo beside > try/secret
run node box/example.mjs try sh -c 'echo changed > in/words; cat ${beside}/mine secret; ls'
run node box/example.mjs try sh -c 'head -c 90000000 /dev/zero > out/1; head -c 90000000 /dev/zero > out/2; sleep 5'; echo "exit $?"`);
  assert.equal(readFileSync(join(dir, "try/in/words"), "utf8"), "kept\n"); assert.match(stdout, /in\/words: Read-only file system/);
  assert.ok(!stdout.includes("not for the program") && !/^\| beside$/m.test(stdout)); assert.match(stdout, /^\| in\n\| out$/m, "its folder holds in/ and out/ only");
  assert.match(stdout, /over: 'it wrote more than its 50 MB and was ended'/); assert.match(stdout, /^exit 1$/m);
});

test("a closed step has its own processes, network, IPC, host name and cgroup view and no capability, and still reads the computer's name", { skip: BOX }, () => {
  const views = ["user", "mnt", "pid", "net", "ipc", "uts", "cgroup"];
  const { stdout, stderr } = typed(`run node box/example.mjs try sh -c 'for one in ${views.join(" ")}; do echo "$one $(readlink /proc/self/ns/$one)"; done; grep CapEff /proc/self/status; ulimit -c; ls -d /proc/[0-9]*; cat /proc/sys/kernel/hostname'`);
  for (const one of views) { const seen = new RegExp(`^\\| ${one} (${one}:\\[\\d+\\])$`, "m").exec(stdout)?.[1]; assert.ok(seen, `${one}: ${stdout}${stderr}`); assert.notEqual(seen, readlinkSync(`/proc/self/ns/${one}`), `${one} is its own`); }
  assert.match(stdout, /^\| CapEff:\s+0{16}$/m); assert.match(stdout, /^\| 0$/m, "no core dump"); assert.match(stdout, /^\| \/proc\/1$/m);
  assert.ok(stdout.includes(`| ${hostname()}\n`), "docs/walls.md says that the computer's name is seen");
});
