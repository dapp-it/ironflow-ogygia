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
node box/result.mjs try/out count                # 3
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

test("node, python3 and sh run in the closed box with /proc covered, and what they ask of the computer is answered", { skip: BOX }, () => {
  const { stdout, stderr } = typed(`run node box/example.mjs try sh -c 'echo "sh $(nproc)"'; echo "exit $?"
run node box/example.mjs try node -e 'const os = require("node:os"); console.log("node", os.cpus().length > 0, os.totalmem() > 0, os.freemem() > 0, os.uptime() > 0, os.loadavg().length, require("node:crypto").randomUUID().length, require("node:child_process").execFileSync("sh", ["-c", "echo child"]).toString().trim())'; echo "exit $?"
run node box/example.mjs try python3 -c 'import os, platform, uuid, threading, subprocess; t = threading.Thread(target=lambda: None); t.start(); t.join(); print("python", os.cpu_count() > 0, len(platform.release()) > 0, len(str(uuid.uuid4())), os.getloadavg()[0] >= 0, subprocess.run(["sh", "-c", "echo child"], capture_output=True, text=True).stdout.strip())'; echo "exit $?"`);
  assert.match(stdout, /^\| sh \d+$/m, stderr); assert.match(stdout, /^\| node true true true true 3 36 child$/m, stdout + stderr); assert.match(stdout, /^\| python True True 36 True child$/m, stdout + stderr);
  assert.equal((stdout.match(/^exit 0$/gm) ?? []).length, 3, stdout + stderr);
});

test("a closed step has its own processes, network, IPC, host name and cgroup view and no capability, and still reads the computer's name", { skip: BOX }, () => {
  const views = ["user", "mnt", "pid", "net", "ipc", "uts", "cgroup"];
  const { stdout, stderr } = typed(`run node box/example.mjs try sh -c 'for one in ${views.join(" ")}; do echo "$one $(readlink /proc/self/ns/$one)"; done; grep CapEff /proc/self/status; ulimit -c; ls -d /proc/[0-9]*; cat /proc/sys/kernel/hostname'`);
  for (const one of views) { const seen = new RegExp(`^\\| ${one} (${one}:\\[\\d+\\])$`, "m").exec(stdout)?.[1]; assert.ok(seen, `${one}: ${stdout}${stderr}`); assert.notEqual(seen, readlinkSync(`/proc/self/ns/${one}`), `${one} is its own`); }
  assert.match(stdout, /^\| CapEff:\s+0{16}$/m); assert.match(stdout, /^\| 0$/m, "no core dump"); assert.match(stdout, /^\| \/proc\/1$/m);
  assert.ok(stdout.includes(`| ${hostname()}\n`), "docs/walls.md says that the computer's name is seen");
});
