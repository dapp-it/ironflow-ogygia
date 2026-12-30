# The words these texts use

**Deutsch:** [de/words.md](de/words.md)

What this page is: a short explanation of each special word in the texts of Ogygia, and why the word matters here. Read it
when a word in another page stops you. The words are in the order of the alphabet.

### Administrator, root, sudo

The administrator is the user of a computer who may change everything on it. On Linux this user is called root, and `sudo` is
a command that runs one line as root. Why it matters here: a mistake made as root can damage the whole computer, so nothing in
this repository calls `sudo`, and the box runs as an ordinary user.

### ARM, x86_64

Two kinds of processor. Most PCs and servers have x86_64; a Raspberry Pi and most phones have ARM. A program built for one does
not run on the other. Why it matters here: the box was tested on x86_64 only.

### Box

The closed place in which a program runs here. It is not a thing you can touch: it is made of rules that the kernel of your
computer holds for that one program. Why it matters here: it is what this repository is.

### bubblewrap

A small program by other people (`bwrap`) that starts another program with a view of its own: its own files, its own list of
processes, no network. Why it matters here: the box uses it to build that view, so it has to be installed.

### Control group (cgroup)

A way in which the Linux kernel counts and limits what a group of programs uses: memory, processors, the number of processes.
Why it matters here: the box puts each step into a control group of its own, and that is how the limits are held.

### Declaration

What you write down for a step before it runs: what it may read, where it may write, its limits and its wall. Why it matters
here: what is not in the declaration, the program does not get.

### Doctor

The program `box/doctor.mjs`. It looks at your computer and says, one line for each part, what the box needs and whether it is
there. Why it matters here: it tells you by name what is missing, before anything else fails.

### Evidence folder

A folder of yours in which steps leave what they made. Why it matters here: you name it once, and `{evidence}/` in a
declaration points into it.

### Filter (seccomp)

A list, loaded into the kernel, that says which system calls a program may make. seccomp is the kernel's name for it. Why it
matters here: the box refuses the calls no step needs, so fewer doors into the kernel are open.

### Floor

The amount of free disk that the box keeps for everybody else. While less is free, it ends every step. Why it matters here: a
full disk stops the whole computer, not only the box.

### gVisor

A kernel written by other people that runs as an ordinary program. A program behind gVisor asks gVisor for everything, and not
your computer's kernel. Why it matters here: it is the stronger of the two walls, and you fetch it yourself.

### Kernel

The core of an operating system. Every program has to ask the kernel for everything outside itself: a file, memory, the
network, the time. Why it matters here: the box is rules that the kernel holds, and a mistake in the kernel is a hole in the
box.

### Limit

The most a step may use of one thing: memory, processors, processes, disk, printed words, time. Why it matters here: a step
that goes over a limit is held back or ended.

### Link (symbolic link)

A file that is only a signpost to another file or folder. Whoever opens the link gets what it points to. Why it matters here: a
program can leave a link among its results that points to a file of yours, so the box names such links, and the reader
`box/result.mjs` follows none.

### Named pipe

A file through which two programs talk. Whoever opens it to read waits until somebody writes. Why it matters here: a program
can leave one among its results, and a reader that opens it would wait for ever.

### Namespace

A view of its own that the kernel gives a program: its own list of processes, its own network, its own files. Why it matters
here: this is how the box hides the rest of the computer from a step.

### Output

A file or folder that a step may write to. Everything else is read-only for it. Why it matters here: the outputs are the only
place where a step's results can be, and they are a stranger's files until you have looked at them.

### /proc

A folder that holds no real files: the kernel answers there with facts about the computer and its programs. Why it matters
here: some of those facts describe the whole computer, so the box covers most of them for a closed step.

### Read

A file or folder that a step may read and not change. Why it matters here: a step can read every file in it, so name only what
the program needs.

### Release, tag

A tag is a name that is fixed to one exact state of the code. A release is a tag with a packed copy of the code that people
can download. Why it matters here: the first release of Ogygia is 3.1.1, published on 2026-12-30; the versions before it
have no tag.

### Runtime

The system's own programs and libraries that a program needs to run at all, such as `/usr` and `/bin`. Why it matters here:
you name them, and the step may read them and nothing else of the system.

### Step

One run of one program in the box, with its declaration. Why it matters here: every rule and every limit is for one step.

### System call

A question that a program puts to the kernel: open this file, give me memory, start a program. Why it matters here: there are
several hundred of them, and each one a step may make is a way in which it can reach the kernel.

### Test, green and red

A test is a small program that tries one thing and says whether it went as it should. Green means every test passed, red means
at least one failed. Why it matters here: each test shows one thing, on the computer it runs on, and nothing more.

### Tier

A group of tests by what they need. Tier 1 needs Node.js only. Tier 2 needs a computer on which the box can run. Why it matters
here: on a computer that cannot build the box, only tier 1 runs, and that run did not test a wall.

### Virtual machine (VM)

A whole computer made of software that runs inside a real one, with a kernel of its own. Why it matters here: it would be a
stronger wall than the box, and it is not built here.

### Wall

What stands between a step and your computer. There are three names: `closed`, `gvisor` and `open`. Why it matters here: each
step names its wall, and where that wall cannot be built the step does not run.
