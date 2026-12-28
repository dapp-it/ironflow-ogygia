// node box/result.mjs FOLDER NAME - prints one result a step left: the plain file NAME below FOLDER, read through no link, never waited
// for, at most 1 MB. A step's outputs are a stranger's files (room.mjs): a link in them may point to any file of the computer, and a named
// pipe keeps whoever opens it waiting. cat follows the one and waits at the other; this does neither. It reads node's own library only.
import { closeSync, constants, fstatSync, openSync, readSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const O_PATH = 0o10000000, HOLD = O_PATH | constants.O_NOFOLLOW, by = (fd) => `/proc/self/fd/${fd}`;   // O_PATH: as in room.mjs
/** The most that is read of one result, in bytes, unless the caller names another. */
export const MOST = 1024 * 1024;
const whatIs = (kind) => kind.isDirectory() ? "folder" : kind.isFIFO() ? "pipe" : kind.isSocket() ? "socket" : "device";

/** One result of a step: the plain file `name` below `folder`, an output of the step. { data }, a Buffer, or { refused }, why not, in words.
 *  Each part of the name is opened through the descriptor that holds the part before it, with no link followed, and is looked at through
 *  its own descriptor: no name is read twice, so nothing can be put in its place in between. Refused: a name with a .. part or from the
 *  root, a link in any part (whatever it points to), a folder, a pipe, a socket or a device as the result, and a file larger than `most`.
 *  It never waits: what is no plain file is never opened for reading. */
export function readResult(folder, name, { most = MOST } = {}) {
  const parts = typeof name === "string" ? name.split("/").filter((part) => part !== "" && part !== ".") : [];
  if (typeof name !== "string" || name.startsWith("/") || name.includes("\0") || !parts.length || parts.includes("..")) return { refused: `${JSON.stringify(name)} is no name of a result below its folder` };
  let held; try { held = openSync(folder, HOLD | constants.O_DIRECTORY); } catch (error) { return { refused: `the folder ${JSON.stringify(folder)} cannot be opened as a folder (${error.code ?? error.message})` }; }
  try {
    for (const [at, part] of parts.entries()) {
      const said = JSON.stringify(parts.slice(0, at + 1).join("/")), last = at === parts.length - 1;
      let next; try { next = openSync(`${by(held)}/${part}`, HOLD); } catch (error) { return { refused: error.code === "ENOENT" ? `${said} is not there (ENOENT)` : `${said} cannot be opened (${error.code ?? error.message})` }; }
      closeSync(held); held = next;
      const kind = fstatSync(held);
      if (kind.isSymbolicLink()) return { refused: `${said} is a link: a link is never followed` };
      if (!last) { if (!kind.isDirectory()) return { refused: `${said} is no folder` }; continue; }
      if (!kind.isFile()) return { refused: `${said} is a ${whatIs(kind)}, not a plain file` };
      const large = { refused: `${said} is larger than ${most} bytes, the most that is read` };
      if (kind.size > most) return large;
      // the file that is held, opened again for reading: the same file, whatever its name leads to by now
      let fd; try { fd = openSync(by(held), constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOCTTY); } catch (error) { return { refused: `${said} cannot be read (${error.code ?? error.message})` }; }
      try {
        const data = Buffer.alloc(most + 1); let got = 0;
        for (let more; got <= most && (more = readSync(fd, data, got, data.length - got, null)) > 0;) got += more;
        return got > most ? large : { data: data.subarray(0, got) };   // it may have grown since it was looked at
      } finally { closeSync(fd); }
    }
    return { refused: `${JSON.stringify(name)} is no name of a result below its folder` };
  } finally { closeSync(held); }
}

// started as a program, also where box/ is reached through a link
const started = () => { try { return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; } };
if (started()) {
  const [folder, name] = process.argv.slice(2);
  const { data, refused } = name === undefined ? { refused: "usage: node box/result.mjs FOLDER NAME" } : readResult(folder, name);
  if (refused) { console.error(refused); process.exitCode = 1; } else process.stdout.write(data);
}
