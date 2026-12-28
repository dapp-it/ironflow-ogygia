"""Does the secret scan find what it looks for, here and now? The checker is checked first.

    python3 -I planted.py <secret-scan.sh>

Builds a throwaway repository with one planted mistake of every kind and one range without any, and lets the script read both with the
git, the python and the settings of this machine. Exit 0: it found every planted one and nothing in the clean range. 1: it did not, and
which. It proves the machine, not only the rules: a grep that skips binary files, or a git that shows no line of them, would let the
scan answer "clean".

Every planted value is put together while this runs, so none of them stands in this file."""
import base64
import gzip
import hashlib
import io
import os
import subprocess
import sys
import tempfile
import zipfile


def made(seed, n):
    return hashlib.sha256(seed.encode()).hexdigest()[:n]


KEY, TOKEN, VALUE, WORD = "AK" + "IA" + "QWERTYUIOPASDFGH", "gh" + "p_" + "A" * 35 + "7", "v" + made("planted value", 24), "zq" + made("planted word", 8)
D = base64.urlsafe_b64encode(hashlib.sha256(b"planted key").digest()).rstrip(b"=").decode()
# An Ed25519 private key in base64 PKCS#8, as Java's PrivateKey.getEncoded() gives it: its 32 key bytes are drawn anew each run.
P8 = base64.b64encode(bytes.fromhex("302e020100300506032b657004220420") + os.urandom(32)).decode()


def zipped(data, name="inside.txt"):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(name, data)
    return out.getvalue()


# name of the file -> (what is in it, what the scan must say)
PLANTED = {
    "plain.txt": (f"one\n{KEY}\n".encode(), "aws access key id: plain.txt:2"),
    "nul.bin": (b"a\0b\n" + TOKEN.encode() + b"\n", "github token (ghp_ gho_ ghu_ ghs_ ghr_): nul.bin:2"),
    "wide.txt": (KEY.encode("utf-16"), "aws access key id: wide.txt:1"),
    "marked.lock": (f"{KEY}\n".encode(), "aws access key id: marked.lock:1"),
    "packed.zip": (zipped(KEY), "aws access key id: packed.zip!inside.txt:1"),
    "packed.gz": (gzip.compress(TOKEN.encode()), "github token (ghp_ gho_ ghu_ ghs_ ghr_): packed.gz!:1"),
    "sheet.xlsm": (zipped(KEY, "cell.txt"), "aws access key id: sheet.xlsm!cell.txt:1"),      # a packed file is known by its bytes
    "box.bin": (zipped(gzip.compress(TOKEN.encode()), "inner.dat"), "github token (ghp_ gho_ ghu_ ghs_ ghr_): box.bin!inner.dat!:1"),
    "shut.dat": (b"7z\xbc\xaf\x27\x1c\0\x04", "NOT LOOKED INTO, read it yourself: shut.dat (no reader for this kind: 7z); once read, name its blob"),
    "note.txt": (b'{"kty":"EC","d":"' + D.encode() + b'"}\n', "private JWK: note.txt:1"),
    # a constant whose value stands on the line after its name
    "KeyTest.java": (f'    private static final String TEST_PRIVATE_KEY_PKCS8 =\n            \"{P8}\";\n'.encode(),
                     "private key (PKCS#8 in base64): KeyTest.java:2"),
    "store.p12": (b"x", "store.p12"),
    "value.bin": (b"\0\n" + VALUE.encode() + b"\n", "1 secret value(s)"),
    "word.txt": (f"a {WORD} in a line\n".encode(), "word.txt:1 (commit"),
    f"{WORD}.png": (b"\x89PNG\0", "a private word in the file name ***.png"),
}
ALSO = ["aws access key id: the commit message:3", "a private word in the commit message"]


def main(script):
    with tempfile.TemporaryDirectory() as t:
        repo, secrets, words = os.path.join(t, "repo"), os.path.join(t, "secrets"), os.path.join(t, "words.txt")
        os.makedirs(secrets)

        def git(*args):
            subprocess.run(["git", "-C", repo, "-c", "user.name=planted", "-c", "user.email=planted@example.invalid", "-c", "commit.gpgsign=false",
                            "-c", "core.hooksPath=/dev/null", "-c", "core.autocrlf=false", *args], check=True, capture_output=True)

        def put(name, data):
            with open(os.path.join(repo, name), "wb") as f:
                f.write(data)

        with open(os.path.join(secrets, "planted.env"), "w") as f:
            f.write(f"PLANTED={VALUE}\n")
        with open(words, "w") as f:
            f.write(WORD + "\n")
        subprocess.run(["git", "init", "-q", repo], check=True, capture_output=True)
        put("a.txt", b"hello\n")
        put(".gitattributes", b"*.lock -diff\n")
        git("add", "-A")
        git("commit", "-q", "-m", "start")
        git("tag", "start")
        put("a.txt", b"hello\na harmless line\n")
        put("b.bin", b"\0\x01 nothing here\n")
        put("c.zip", zipped("nothing here"))
        git("add", "-A")
        git("commit", "-q", "-m", "clean")
        git("tag", "clean")
        for name, (data, _) in PLANTED.items():
            put(name, data)
        git("add", "-A")
        git("commit", "-q", "-m", f"planted\n\n{KEY} {WORD}")
        git("rm", "-q", *PLANTED)      # gone again: only who reads every commit sees them
        git("commit", "-q", "-m", "gone")

        def scan(rng):
            env = {k: v for k, v in os.environ.items() if not k.startswith("WQ_")}
            env.update(WQ_SCAN_PLANTED="1", WQ_SCAN_REPO=repo, WQ_SCAN_RANGE=rng, WQ_SCAN_SECRETS=secrets, WQ_PRIVATE_WORDS=words)
            return subprocess.run(["bash", os.path.abspath(script)], capture_output=True, text=True, errors="replace", env=env, cwd=t)

        dirty, clean = scan("clean..HEAD"), scan("start..clean")
    missed = [says for says in (*(says for _, says in PLANTED.values()), *ALSO) if says not in dirty.stdout]
    wrong = [f"it does not see a planted mistake: {one.replace(WORD, '***')}" for one in missed]
    if dirty.returncode != 1:
        wrong.append(f"it ended with {dirty.returncode} over planted mistakes, not with 1")
    if clean.returncode != 0:
        wrong.append(f"it ended with {clean.returncode} over a range without any")
    for one in wrong:
        print(f"   {one}")
    for out in {(dirty.stderr if missed or dirty.returncode != 1 else "").strip()[-600:], (clean.stderr if clean.returncode else "").strip()[-600:]} - {""}:
        print(f"   it said: {out}")
    print(f"the scan tested itself first: {len(PLANTED) + len(ALSO) - len(missed)} of {len(PLANTED) + len(ALSO)} planted mistakes found, a clean range is {'clean' if clean.returncode == 0 else 'NOT clean'}")
    return 1 if wrong else 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    sys.exit(main(sys.argv[1]))
