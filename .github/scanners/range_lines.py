r"""What a range of commits would publish, read once and the same way for every check of secret-scan.sh.

  added(rng)  -> (commit or None, path, line number, text) for every ADDED line: of every commit, and of the range's net diff
                 (None). A push publishes each commit, so a line added by one and removed by the next is not gone. Of a merge commit
                 it is what the merge itself wrote (`--diff-merges=remerge`: the difference to the merge git would have made alone).
  names(rng)  -> (commit or None, path) for every file the range adds or changes: a picture and an empty file have no added line
                 one could read, so their names are never read off a "+++" line.
  messages(rng) -> (commit, text).
  packed(rng) -> (commit, path of the file, name of the part, line number, text) for what lies inside a packed file, and
                 (commit, path, None, 0, why) for a packed file nobody can look into here. A file is packed by its first bytes,
                 whatever it is called; a packed part is opened in turn ("outer!inner" names it), DEEPEST layers down.

 - hunk counts, not a "+++" prefix test: an added line whose text starts with "++" is "+++..." in a diff and was skipped.
 - split on b"\n" only and decode with errors="replace": a NUL byte, a lone CR or a form feed in a diff is just a character.
 - --text and --no-textconv: git shows "Binary files differ" and NO line of a file that has a NUL near its
   start, of a UTF-16 text and of a file an attribute names "-diff". A line with NUL bytes is read
   a second time without them, which is how a UTF-16 text becomes readable.
 - core.quotepath=off, or a name with an umlaut arrives as "\303\274" and matches nothing.

  python3 -I range_lines.py names <range>      every name once (secret-scan.sh, the suspicious paths)
"""
import bz2
import gzip
import io
import lzma
import re
import struct
import subprocess
import sys
import tarfile
import zipfile
import zlib

COMMON = ["-p", "-U0", "--no-color", "--no-ext-diff", "--no-textconv", "--no-renames", "--text"]
EACH = ["--diff-merges=remerge", "--root", "--format=@@COMMIT@@ %H"]
HUNK = re.compile(rb"^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@")


def git_lines(argv):
    proc = subprocess.Popen(["git", "-c", "core.quotepath=off", *argv], stdout=subprocess.PIPE)
    yield from proc.stdout   # a binary pipe iterates by b"\n" only
    if proc.wait() != 0:
        raise RuntimeError(f"git {argv[0]} failed")


def added_lines(argv):
    """Yield (commit or None, path, new line number, text) for every added line of `git <argv>`, found by the hunk counts."""
    commit, path, old_left, new_left, lineno = None, "", 0, 0, 0
    for raw in git_lines(argv):
        raw = raw.rstrip(b"\n")
        if old_left > 0 or new_left > 0:
            c = raw[:1]
            if c == b"+":
                new_left -= 1
                lineno += 1
                text = raw[1:].decode("utf-8", "replace")
                yield commit, path, lineno, text
                if "\0" in text:
                    yield commit, path, lineno, text.replace("\0", "")
            elif c == b"-":
                old_left -= 1
            elif c != b"\\":   # "\ No newline at end of file" belongs to no side
                old_left -= 1
                new_left -= 1
                lineno += 1
        elif raw.startswith(b"@@COMMIT@@ "):
            commit = raw[11:].decode("ascii", "replace")
        elif raw.startswith(b"+++ "):
            path = raw[4:].decode("utf-8", "replace")
            path = path[2:] if path.startswith("b/") else ""
        else:
            h = HUNK.match(raw)
            if h:
                old_left = int(h.group(1)) if h.group(1) is not None else 1
                new_left = int(h.group(3)) if h.group(3) is not None else 1
                lineno = int(h.group(2)) - 1


def added_by_source(rng):
    """The two streams of `added`, apart: every commit's own lines first, then the net diff of the range."""
    yield added_lines(["log", *COMMON, *EACH, rng])
    yield added_lines(["diff", *COMMON, rng])


def added(rng):
    for stream in added_by_source(rng):
        yield from stream


def _records(argv):
    out = subprocess.run(["git", *argv], stdout=subprocess.PIPE, check=True).stdout
    return [r.decode("utf-8", "replace") for r in out.split(b"\0")]


RAW = ["-z", "--raw", "--no-abbrev", "--no-renames", "--diff-filter=d"]


def changed(rng):
    """(commit or None, path, mode, blob) of every file the range adds or changes: of every commit (what a merge wrote included)
    and of the range's net diff (None)."""
    for argv in (["log", *RAW, *EACH, rng], ["diff", *RAW, rng]):
        commit, meta = None, None
        for rec in _records(argv):
            if meta is not None:       # the path follows its ":<old mode> <new mode> <old blob> <new blob> <status>" record
                yield commit, rec, *meta
                meta = None
            elif rec.lstrip("\n").startswith("@@COMMIT@@ "):
                commit = rec.lstrip("\n")[11:]
            elif rec.lstrip("\n").startswith(":"):
                _, mode, _, blob, _ = rec.lstrip("\n").split(" ")
                meta = (mode, blob)


def names(rng):
    for commit, path, _, _ in changed(rng):
        yield commit, path


def messages(rng):
    for rec in _records(["log", "-z", "--format=%H%x1f%B", rng]):
        commit, sep, text = rec.partition("\x1f")
        if sep:
            yield commit, text


# What a file is, told by its first bytes and never by its name. The kinds this opens with Python's own library come first; every
# other kind here is packed too (or holds its text as drawing orders, a PDF), and nobody can look into it here.
BINARY = rb"(?=.{0,7999}\x00)"      # a NUL in the first 8000 bytes, as git tells a binary file: a mark of plain letters counts only there
LZMA_DICT = b"|".join(re.escape(d.to_bytes(4, "little")) for n in range(12, 32) for d in (1 << n, 3 << (n - 1)))
KINDS = [(re.compile(mark, re.S), name) for mark, name in (
    (rb"PK\x03\x04|PK\x05\x06|PK\x07\x08", "zip"),          # and every kind made of a zip: jar, docx, xlsx, odt, epub, whl, ...
    (rb"\x1f\x8b", "gzip"),
    (rb"BZh[1-9](?:1AY&SY|\x17rE8P\x90)", "bz2"),
    (rb"\xfd7zXZ\x00", "xz"),
    (BINARY + rb".{257}ustar", "tar"),
    (rb"7z\xbc\xaf\x27\x1c", "7z"),
    (rb"\x28\xb5\x2f\xfd|[\x50-\x5f]\x2a\x4d\x18", "zstd"),
    (rb"Rar!\x1a\x07", "rar"),
    (rb"%PDF-", "pdf"),
    (BINARY + rb"PAR1", "parquet"),
    (rb"Obj\x01", "avro"),
    (BINARY + rb"ORC", "orc"),
    (rb"\x04\x22\x4d\x18|\x02\x21\x4c\x18", "lz4"),
    (rb"\x1f\x9d", "compress"),
    (BINARY + rb"LZIP", "lzip"),
    (rb"MSCF\x00{4}", "cab"),
    (rb"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", "ole2"),          # an Office file of the old kind, a mail message
    # xz's older form has no mark: its header is told as liblzma tells it (a dictionary of 2^n or 3 * 2^(n-1) bytes, a size
    # unknown or below 256 GiB)
    (rb"[\x00-\xe0](?:" + LZMA_DICT + rb")(?:\xff{8}|.{4}[\x00-\x3f]\x00{3})", "lzma"),
)]
STREAM = {"gzip": gzip.open, "bz2": bz2.open, "xz": lzma.open, "lzma": lzma.open}
OPENS = {"zip", "tar", *STREAM}
MOST = 200_000_000      # bytes unpacked of one file, all its layers together: a packed file can be small and endless
DEEPEST = 4             # layers opened one inside the other; a packed file deeper inside is not looked into
DOES_NOT_OPEN = (zipfile.BadZipFile, tarfile.TarError, OSError, EOFError, ValueError, RuntimeError, NotImplementedError, struct.error,
                 lzma.LZMAError, zlib.error)


def kind(data):
    """The kind of a file by its first bytes (KINDS), "zip" too for a zip behind other bytes (a jar after its start script), None
    for every other file: what it says stands in its lines."""
    for mark, name in KINDS:
        if mark.match(data):
            return name
    return "zip" if zipfile.is_zipfile(io.BytesIO(data)) else None


class TooLarge(ValueError):
    pass


def take(left, n):
    if n > left[0]:
        raise TooLarge("it unpacks to more than this check reads")
    left[0] -= n


def opened(data, k, left):
    """(name, bytes) of each part one layer of kind k holds, in memory; what it unpacks is taken from `left`. Raises when it
    cannot be opened."""
    if k == "zip":
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            files = [i for i in z.infolist() if not i.is_dir()]
            take(left, sum(i.file_size for i in files))
            for i in files:
                yield i.filename, z.read(i)      # a part under a password raises
    elif k == "tar":
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:") as t:
            for m in t:
                if m.isfile():
                    take(left, m.size)
                    yield m.name, t.extractfile(m).read()
    else:
        with STREAM[k](io.BytesIO(data)) as f:
            body = f.read(left[0] + 1)
        take(left, len(body))
        yield "", body


def parts(data, k, at="", depth=1, left=None):
    """(name, bytes, None) of every part a packed file of kind k holds, to be read as text, and of the parts of each packed part,
    DEEPEST layers down; (name, None, why) of what nobody can look into here. A tar holds its files as they are, and is read as
    text like any file: only the packed files in it are opened."""
    left = [MOST] if left is None else left
    try:
        for name, body in opened(data, k, left):
            name = f"{at}!{name}" if at and not at.endswith("!") else at + name     # "a.zip!b.gz!" is what b.gz unpacks to
            if k != "tar":
                yield name, body, None
            inner = kind(body)
            if inner is None:
                continue
            if inner not in OPENS:
                yield name, None, f"no reader for this kind: {inner}{where(name)}"
            elif depth == DEEPEST:
                yield name, None, f"packed {DEEPEST + 1} layers deep, deeper than this opens{where(name)}"
            else:
                yield from parts(body, inner, name, depth + 1, left)
    except TooLarge as e:
        yield at, None, f"{e}{where(at) if at else ''}"
    except DOES_NOT_OPEN as e:
        yield at, None, f"it does not open: {type(e).__name__}{where(at) if at else ''}"


def where(name):
    return f", at {name} inside it" if name else ", inside it"


def contents(blobs):
    """(blob, its bytes) of every blob named, from one git cat-file."""
    proc = subprocess.Popen(["git", "cat-file", "--batch"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    for blob in blobs:
        proc.stdin.write(f"{blob}\n".encode())
        proc.stdin.flush()
        size = int(proc.stdout.readline().split()[2])      # "<blob> blob <size>"; a missing blob has no size and stops the check
        yield blob, proc.stdout.read(size)
        proc.stdout.read(1)
    proc.stdin.close()
    if proc.wait() != 0:
        raise RuntimeError("git cat-file failed")


def packed(rng):
    """Every file the range adds or changes is judged by its first bytes, whatever it is called (kind): a packed one is opened, the
    parts that are packed in turn; a kind nobody can open here is named."""
    places = {}      # blob -> its places (commit, path): each blob is read once, each place named once
    for commit, path, mode, blob in changed(rng):
        if mode != "160000" and all(p != path for _, p in places.setdefault(blob, [])):      # 160000: a submodule, no file here
            places[blob].append((commit, path))
    for blob, data in contents(places):
        k = kind(data)
        if k is None:
            continue
        for commit, path in places[blob]:
            if k not in OPENS:
                yield commit, path, None, 0, f"no reader for this kind: {k}"
                continue
            for name, body, why in parts(data, k):
                if why is not None:
                    yield commit, path, None, 0, why
                    continue
                yield commit, path, name, 0, name      # its name goes out too
                for n, raw in enumerate(body.split(b"\n"), 1):
                    text = raw.decode("utf-8", "replace")
                    yield commit, path, name, n, text.replace("\0", "") if "\0" in text else text


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] != "names":
        raise SystemExit("usage: range_lines.py names <range>")
    for one in sorted({path.replace("\n", " ") for _, path in names(sys.argv[2])}):
        print(one)
