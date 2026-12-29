"""Starts Firecracker so that it can open the files of its own VM and no other file of the computer (Landlock). No root, no setuid program.

  python3 -I confine.py abi                                the version of Landlock this kernel speaks, or why it speaks none
  python3 -I confine.py start FIRECRACKER VM.JSON | cat    confines itself, then becomes Firecracker: firecracker --no-api --config-file VM.JSON
  python3 -I confine.py try FIRECRACKER VM.JSON PATH...    confines itself the same way, then tries to read each PATH and says what happened

The files are the ones VM.JSON names, and nothing is guessed: a key of VM.JSON that is not in FILES or PLAIN below stops the start. What cannot
be confined does not start (exit 2). It is the last program before Firecracker: a confined process may mount nothing, so unshare comes first.
Its two outputs go into a pipe (| cat) or a file, never straight to a terminal: what is open before stays open, and a terminal can be read from.
What it holds and what it does not: docs/tiny-vm.md of the repository ogygia. Python's own library only."""
import ctypes
import errno
import json
import os
import stat
import struct
import sys

CREATE_RULESET, ADD_RULE, RESTRICT_SELF = 444, 445, 446  # the same numbers on every processor
NO_NEW_PRIVS, RULE_PATH, ASK_VERSION = 38, 1, 1
EXECUTE, WRITE_FILE, READ_FILE, MAKE_SOCK, IOCTL_DEV = 1 << 0, 1 << 1, 1 << 2, 1 << 9, 1 << 15
# The rights on files a kernel of this version can refuse: 13 in version 1, moving between folders in 2, truncating in 3, a device's ioctl in 5.
RIGHTS = {1: (1 << 13) - 1, 2: (1 << 14) - 1, 3: (1 << 15) - 1, 5: (1 << 16) - 1}
# Below 3 a confined process could still empty every file its user may write.
LEAST = 3
KVM = '/dev/kvm'
READ, BOTH = READ_FILE, READ_FILE | WRITE_FILE
# Each part of VM.JSON: the keys that name a file, and the ones that name none.
FILES = {'boot-source': ('kernel_image_path', 'initrd_path'), 'drives': ('path_on_host',), 'logger': ('log_path',), 'metrics': ('metrics_path',),
         'vsock': ('uds_path',), 'machine-config': ()}
PLAIN = {'boot-source': ('boot_args',), 'drives': ('drive_id', 'partuuid', 'is_root_device', 'is_read_only', 'cache_type'),
         'logger': ('level', 'show_level', 'show_log_origin', 'module'), 'metrics': (), 'vsock': ('guest_cid', 'vsock_id'),
         'machine-config': ('vcpu_count', 'mem_size_mib', 'smt', 'track_dirty_pages')}
libc = ctypes.CDLL(None, use_errno=True)


class Refused(Exception):
    """Why the VM does not start."""


def call(number, *args):
    done = libc.syscall(ctypes.c_long(number), *args)
    if done < 0:
        raise OSError(ctypes.get_errno(), os.strerror(ctypes.get_errno()))
    return done


def version():
    try:
        return call(CREATE_RULESET, None, ctypes.c_size_t(0), ctypes.c_uint32(ASK_VERSION))
    except OSError as error:
        why = {errno.ENOSYS: 'this kernel was built without it', errno.EOPNOTSUPP: 'it is switched off on this computer (/sys/kernel/security/lsm)'}
        raise Refused(f'no Landlock: {why.get(error.errno, error.strerror)}') from error


def handled(abi):
    """What a kernel of this version is asked to refuse, as it reads it: files; TCP from 4 on; other programs' abstract sockets and signals from 6 on."""
    if abi < LEAST:
        raise Refused(f"this kernel's Landlock is version {abi}, and {LEAST} is needed: below it a file can be emptied all the same")
    files = RIGHTS[max(one for one in RIGHTS if one <= abi)]
    return struct.pack('=QQQ', files, 3, 3)[:8 if abi < 4 else 16 if abi < 6 else 24]


def once(pairs):
    keys = [key for key, _ in pairs]
    twice = next((key for key in keys if keys.count(key) > 1), None)
    if twice is not None:
        raise Refused(f'the configuration names {twice} twice')
    return dict(pairs)


def grants(firecracker, config):
    """({path: rights}, logs): every file this VM needs, read from its configuration, and which of them Firecracker writes its own words to."""
    try:
        with open(config, encoding='utf-8') as file:
            said = json.load(file, object_pairs_hook=once)
    except (OSError, ValueError) as error:
        raise Refused(f'{config} cannot be read: {error}') from error
    if not isinstance(said, dict):
        raise Refused(f'{config} is no JSON object')
    asked = [(firecracker, READ | EXECUTE), (config, READ), (KVM, BOTH | IOCTL_DEV)]
    decides = list(asked)
    for part, value in said.items():
        if part not in FILES:
            raise Refused(f'{config}: {part} is not known here, so nobody can say which files it opens')
        for one in value if part == 'drives' and isinstance(value, list) else [value]:
            if not isinstance(one, dict):
                raise Refused(f'{config}: {part} is not what Firecracker reads there')
            other = next((key for key in one if key not in FILES[part] + PLAIN[part]), None)
            if other is not None:
                raise Refused(f'{config}: {part}: {other} is not known here, so nobody can say which files it opens')
            for key in FILES[part]:
                if one.get(key) is not None:
                    if not isinstance(one[key], str):
                        raise Refused(f'{config}: {part}: {key} is no path')
                    asked.append(rule(part, one[key], one))
                    if part == 'boot-source':
                        decides.append(asked[-1])
    rights, logs = {}, [said[part][key] for part in ('logger', 'metrics') if part in said for key in FILES[part] if said[part].get(key) is not None]
    for path, right in asked:
        if not os.path.isabs(path) or os.path.normpath(path) != path or '\0' in path:
            raise Refused(f'{path!r} is no absolute path without . and ..')
        try:
            os.fsencode(path)
        except ValueError as error:
            raise Refused(f'{path!r} is no path this computer can name') from error
        rights[path] = rights.get(path, 0) | right
    # The program, its configuration, the kernel and an initrd decide the next start: the VM gets no more right on them than the ones
    # above, so it writes none of them, neither as a disk nor as a log.
    for path, right in decides:
        if rights[path] != right:
            raise Refused(f'{config} lets the VM write {path}, which decides its next start')
    return rights, logs


def rule(part, path, one):
    if part == 'vsock':
        return os.path.dirname(path), MAKE_SOCK  # Firecracker makes its socket there, and may do nothing else in that folder
    if part in ('logger', 'metrics'):
        return path, BOTH
    return path, READ if part == 'boot-source' or one.get('is_read_only') is True else BOTH


def confine(rights):
    """This process, and whatever it becomes or starts, opens these paths with these rights and nothing else, for good."""
    abi = version()
    attribute = handled(abi)
    ruleset = call(CREATE_RULESET, attribute, ctypes.c_size_t(len(attribute)), ctypes.c_uint32(0))
    known, = struct.unpack('=Q', attribute[:8])
    seen = {}
    for path, right in rights.items():
        try:
            fd = os.open(path, os.O_PATH | os.O_NOFOLLOW | os.O_CLOEXEC)
        except OSError as error:
            raise Refused(f'{path}: {error.strerror}') from error
        found, wanted = os.fstat(fd), (stat.S_ISDIR, 'folder') if right == MAKE_SOCK else (stat.S_ISCHR, 'device') if path == KVM else (stat.S_ISREG, 'file')
        if not wanted[0](found.st_mode):
            raise Refused(f'{path} is no {wanted[1]} (a link is refused too)')
        same = seen.setdefault((found.st_dev, found.st_ino), path)
        if same != path:  # two names of one file would add their rights up: the configuration could then be written as a disk
            raise Refused(f'{path} and {same} are one and the same file')
        call(ADD_RULE, ctypes.c_int(ruleset), ctypes.c_int(RULE_PATH), struct.pack('=Qi', right & known, fd), ctypes.c_uint32(0))
        os.close(fd)
    if libc.prctl(NO_NEW_PRIVS, *(ctypes.c_ulong(one) for one in (1, 0, 0, 0))) != 0:
        raise Refused('no_new_privs cannot be set')
    call(RESTRICT_SELF, ctypes.c_int(ruleset), ctypes.c_uint32(0))
    os.close(ruleset)
    # The wall is tried before anything runs behind it: Python has just read this very file.
    if reads(os.path.abspath(__file__)) != 'refused':
        raise Refused('the confinement does not hold: this program can still read its own file')


def reads(path):
    """What reading this path comes to: 'opened', 'refused', or the error in words, which proves nothing about the wall."""
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK | os.O_NOCTTY | os.O_CLOEXEC)
    except PermissionError:
        return 'refused'
    except OSError as error:
        return error.strerror
    os.close(fd)
    return 'opened'


def start(firecracker, config):
    # What was open before is not held by Landlock. Through a terminal that is its output, Firecracker could read what you type there.
    for fd, name in ((1, 'output'), (2, 'error output')):
        try:
            os.fstat(fd)
        except OSError as error:
            raise Refused(f'its {name} is closed') from error
        if os.isatty(fd):
            raise Refused(f'its {name} is a terminal, and what you type there could be read through it: send both outputs through a pipe, as the guide does (2>&1 | cat)')
    rights, logs = grants(firecracker, config)
    for path in logs:
        try:  # Firecracker would make its log itself; behind the confinement it can make no file, so an empty one stands there before
            os.close(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC, 0o600))
        except OSError as error:
            raise Refused(f'{path}: {error.strerror}') from error
    # Nothing of the caller's stays open but its two outputs, and it leaves the session of the caller's terminal.
    for fd in [int(one) for one in os.listdir('/proc/self/fd') if int(one) > 2]:
        try:
            os.set_inheritable(fd, False)
        except OSError as error:
            if error.errno != errno.EBADF:  # the folder's own, closed by now
                raise
    null = os.open('/dev/null', os.O_RDONLY | os.O_CLOEXEC)
    if null != 0:
        os.dup2(null, 0)
    os.set_inheritable(0, True)
    try:
        os.setsid()
    except PermissionError as error:
        raise Refused('it is the leader of its process group, so it cannot leave your terminal: start it through unshare --fork, as the guide does') from error
    confine(rights)
    try:
        os.execve(firecracker, [firecracker, '--no-api', '--config-file', config], {})
    except OSError as error:
        library = ' (does it need libraries? They are refused)' if error.errno == errno.EACCES else ''
        raise Refused(f'{firecracker} cannot be started behind the confinement: {error.strerror}{library}') from error


def attempt(firecracker, config, paths):
    """0 when every path could be read before and is refused after, and the VM's own configuration can still be read; else 1."""
    (rights, _), paths = grants(firecracker, config), [os.path.abspath(path) for path in paths]
    before = {path: reads(path) for path in paths}
    confine(rights)
    held = reads(config) == 'opened'
    print(f"{'ok ' if held else 'NO '} {config}: {'still opened, as it must be' if held else 'the VM cannot read its own configuration'}")
    for path in paths:
        after = reads(path)
        good = before[path] == 'opened' and after == 'refused'
        held = held and good
        print(f"{'ok ' if good else 'NO '} {path}: before {before[path]}, behind the confinement {after}{'' if before[path] == 'opened' else ' (proves nothing: it could not be read before)'}")
    return 0 if held else 1


def main(args):
    try:
        if args == ['abi']:
            print(version())
            return 0
        if len(args) == 3 and args[0] == 'start':
            return start(*args[1:])
        if len(args) > 3 and args[0] == 'try':
            return attempt(args[1], args[2], args[3:])
        print(__doc__, file=sys.stderr)
    except (Refused, OSError) as error:
        print(f'the tiny VM does not start: {error}', file=sys.stderr)
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
