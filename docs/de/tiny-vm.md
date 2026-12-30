# Eine kleine VM auf Debian, ohne root gestartet: eine Anleitung zum Selbst-Ausprobieren

**English:** [../tiny-vm.md](../tiny-vm.md)

## In einfachen Worten

**Was diese Seite ist.** Ein Plan für einen Versuch. Eine virtuelle Maschine (VM) ist ein ganzer Computer aus Software, der
in deinem Computer läuft, mit einem eigenen Betriebssystem. Diese Seite zeigt, wie du eine sehr kleine von Hand startest, ohne
dass du der Administrator (root) bist, während sie läuft.

**Wann du sie brauchst.** Nur wenn du das selbst ausprobieren und uns sagen willst, was passiert ist. Um Ogygia zu benutzen,
brauchst du sie nicht: Die Box in `box/` arbeitet ohne jede VM.

**Warum es sie gibt.** Ein Programm in der Box spricht immer noch mit dem eigenen Kernel deines Computers. In einer VM würde
es mit einem eigenen Kernel sprechen, und ein Fehler in diesem Kernel wäre kein Fehler in deinem. Das wäre eine stärkere Wand.
Bevor jemand das in Ogygia einbaut, muss jemand zeigen, dass sich die VM ohne root starten lässt. Diese Anleitung ist der Weg,
das herauszufinden. Sie wurde zweimal ausgeführt, auf einem Computer, und nicht ganz.

Wörter wie Kernel, Namensraum und root sind in [words.md](words.md) erklärt.

**Diese Anleitung wurde einmal ausgeführt, auf einem Computer, und nicht ganz.** Am 2026-12-29 haben wir die Teile A bis F und
Teil H in einem Container ausgeführt: x86_64, ein Prozessor AMD EPYC, Ubuntu 24.04, Linux 6.8, busybox 1.36.1. Der Computer
des Containers ist selbst eine VM, KVM war dort also verschachtelt. Root wurde dreimal benutzt: für Teil A (ohne seine zwei
udev-Zeilen, weil es dort kein udev gibt, und mit Passwörtern, die `chpasswd` gesetzt hat, nicht eingetippt), für die eine
Zeile von Wand 5 und für die letzten Zeilen von Teil H. Der Start ohne root, Teil E, ist der Sinn dieser Anleitung, und dort
hat er geklappt: vier Starts hintereinander, jeder mit einmal `TINYVM-READY`, mit `root=/dev/vda ro` in der Befehlszeile des
Kernels und mit `exit=0`. Teil W gab seine Zeile aus, und die Wände 1 bis 11 von Teil F hielten; von Wand 5 wurde nur die
erste Hälfte ausgeführt, das Recht auf `/dev/kvm` wurde also weggenommen und nicht zurückgegeben. Teil H ließ den Computer
ohne die zwei Benutzer, ihre Ordner und den Eintrag an `/dev/kvm` zurück. Nicht ausgeführt: die zweite Hälfte von Wand 5 und
Teil G (dieser Container hat kein systemd). Gar nicht ausprobiert: Debian 12 oder 13, für das diese Anleitung geschrieben ist,
ein Computer, der keine VM ist, ein Prozessor von Intel und ARM. Der Lauf fand drei Fehler der Anleitung, die hier repariert
sind: In Teil A fehlte `apt-get update`, Teil W versprach drei Prozesse, wo vier zu sehen waren, und das `ps` von Wand 1
schnitt den Namen des Benutzers ab. Vor diesem Lauf lief eine VM mit dieser Veröffentlichung (Release) und diesem Kernel
einmal, am 2026-12-21, mit einer anderen Root-Platte (der Platte mit dem System der VM) und mit dem `jailer` von Firecracker,
und der braucht root. Kein Code dieses Repositorys benutzt die VM: Was heute läuft, ist die Box in `box/`.

**Am selben Tag wurde sie ein zweites Mal ausgeführt, mit dem Starter aus Teil E vor Firecracker,** auf demselben Computer;
das Landlock seines Kernels hat die Version 4. Root wurde für Teil A und für die zwei Zeilen von Wand 5 benutzt. Die Teile A
bis F und Teil W wurden ausgeführt. Teil E wurde mehr als dreimal gestartet, und jeder Start gab einmal `TINYVM-READY`,
`root=/dev/vda ro` und `exit=0` aus. Die Wände 1 bis 12 hielten, Wand 5 diesmal mit beiden Hälften. Diesmal nicht ausgeführt:
die Teile G und H, die zwei Benutzer sind also noch auf diesem Computer. Nicht ausprobiert: eine VM hinter dem Starter auf
einem Kernel, dessen Landlock die Version 5 oder neuer hat, wie ihn Debian 13 hat. Auf so einem Kernel sind nur die eigenen
Tests des Starters gelaufen, auf GitHubs Runner mit der Version 8; sie haben bestanden, und sie starten keine VM.

**Später am selben Tag wurden noch zwei Dinge angesehen,** auf demselben Computer. Erstens, was übrig bleibt, wenn ein
Prozess des Starts beendet wird (kill): Eines blieb übrig, die Startzeile der Teile E und W hat dagegen eine Zeile mehr
bekommen, und Wand 13 in Teil F zeigt es. Zweitens, ob eine Grenze für die Zahl der Prozesse in den Namensräumen der VM
hält: Sie hält, Teil E nennt jetzt eine, und Wand 14 zeigt es.

Zum Testen auf einem eigenen Computer, auf dem Debian 13 (x86_64) installiert ist, oder Debian 12 mit einem Kernel 6.2 oder
neuer: Der Starter aus Teil E braucht Landlock in der Version 3, und der eigene Kernel 6.1 von Debian 12 ist dafür zu alt. Es
ist Firecracker ohne seinen jailer: Sobald Teil A erledigt ist, benutzt hier kein Befehl root oder sudo, außer für Wand 5
von Teil F und für das
Aufräumen, die das eine Recht wieder wegnehmen. Dieses Recht ist ein ACL-Eintrag für einen Benutzer auf einem Pfad. Auf
welchen Computern die kleine VM überhaupt laufen könnte: [unten](#auf-welchen-computern-die-kleine-vm-laufen-könnte). Was jede Wand
hält und warum Firecracker: `docs/walls.md`. Auf einem Raspberry Pi 2 teste stattdessen die Box: `INSTALL.md`.

**Zwei Benutzer:**

| Benutzer | Sein eines Recht | Was er ausführt |
|---|---|---|
| `sandboxvm` | Lesen und Schreiben auf `/dev/kvm`, durch einen ACL-Eintrag | die microVM von Firecracker (Teile C, D, E) |
| `sandboxworker` | keines | einen Befehl in eigenen Namensräumen und Grenzen, ohne VM (Teil W) |

Keiner der beiden Benutzer ist in sudo, in der Gruppe `kvm` oder in einer Gruppe des anderen; keiner kann den Home-Ordner des
anderen lesen. Dein eigener Benutzer hat keines der beiden Rechte: Er wechselt nur mit `su - sandboxvm` oder
`su - sandboxworker` in sie hinein (jeder mit seinem eigenen Passwort).

**Was du bekommst, wenn es klappt:** eine microVM von Firecracker mit eigenem Kernel, ohne Netzwerkgerät und mit einer
Root-Platte, die nur gelesen werden kann, gestartet von `sandboxvm` in eigenen Namensräumen für Benutzer, Mounts, Netzwerk und
Prozesse, mit einer Grenze für Dateien, Core-Dumps, CPU-Sekunden und die Zeit auf der Uhr. Firecracker selbst kann die
Dateien seiner eigenen VM öffnen und keine andere Datei des Computers. Und ein Befehl in denselben
Namensräumen ohne VM, ausgeführt von `sandboxworker`. Beide geben je eine Zeile aus und halten dann an. Was die kleine VM noch
nicht tut, steht am Ende.

**Der eine Schritt als root** ist Teil A: die Vorbereitung des Computers, einmal gemacht vom Administrator (root) des
Computers. Alles ab Teil B läuft als `sandboxvm` oder `sandboxworker`. Wo ein späterer Teil wieder root braucht, steht es
dort.

Jeder Teil ab C setzt zuerst seine eigenen Pfade. So klappt er auch in einer neuen Shell (nach `su -` oder nach einem Schritt
als root in F).

## Auf welchen Computern die kleine VM laufen könnte

| Computer | Die kleine VM | Warum |
|---|---|---|
| x86_64-Linux, dessen Benutzer `/dev/kvm` lesen und schreiben darf, mit einem Kernel 6.2 oder neuer | lief ohne root, auf AMD und verschachtelt in einer VM (2026-12-29), auch hinter dem Starter; nicht ausprobiert auf Intel oder auf einem Computer, der keine VM ist | diese Anleitung lädt die x86_64-Fassung von Firecracker herunter und prüft sie; der Starter braucht Landlock in der Version 3 |
| aarch64-Linux mit KVM für den Benutzer | nicht ausprobiert | die API-Beschreibung von Firecracker v1.19.0 nennt x86_64 und aarch64; wir haben seine aarch64-Fassung weder heruntergeladen noch ausgeführt |
| Raspberry Pi 2 v1.1 (BCM2836, 32-Bit Cortex-A7) | nein | ein 32-Bit-Prozessor; Firecracker nennt kein 32-Bit-arm |
| Raspberry Pi 2 v1.2 (BCM2837, Cortex-A53) mit einem 64-Bit-System | nicht ausprobiert | ob sein Kernel `/dev/kvm` anbietet, wurde nicht geprüft; `node box/doctor.mjs` sagt es auf dem Pi |
| jeder Computer ohne `/dev/kvm` für den Benutzer oder mit einem anderen Prozessor | nein | Firecracker lässt einen Gast nur über KVM laufen |

## A. Den Computer vorbereiten (einmal, als root: `su -`)

```bash
apt-get update                                   # the list of packages: a fresh system finds neither acl nor busybox-static without it
apt-get install -y acl e2fsprogs curl python3 busybox-static iproute2 util-linux procps
useradd --create-home --shell /bin/bash --user-group sandboxvm
useradd --create-home --shell /bin/bash --user-group sandboxworker
chmod 0700 /home/sandboxvm /home/sandboxworker   # neither reads the other's files
passwd sandboxvm; passwd sandboxworker           # so your own user can `su -` into each
setfacl -m u:sandboxvm:rw /dev/kvm               # one entry, one user, one path: not the kvm group, not sandboxworker
getfacl -p /dev/kvm                              # shows user:sandboxvm:rw- and no line for sandboxworker
```

Nach einem Neustart ist der Eintrag weg (udev legt `/dev/kvm` neu an). Um ihn zu behalten, als root:

```bash
echo 'KERNEL=="kvm", RUN+="/usr/bin/setfacl -m u:sandboxvm:rw /dev/kvm"' > /etc/udev/rules.d/70-sandboxvm-kvm.rules
udevadm control --reload && udevadm trigger --name-match=kvm
```

Dann mit `exit` zurück zu deinem eigenen Benutzer.

## B. Den Computer prüfen (jeder Benutzer)

Als `sandboxvm` (`su - sandboxvm`):

```bash
uname -m                                         # x86_64 (the downloads below are for it)
grep -c -wE 'vmx|svm' /proc/cpuinfo              # > 0; inside a VM, nested virtualisation must be on
ls -l /dev/kvm; getfacl -p /dev/kvm              # user:sandboxvm:rw- through the ACL
test -r /dev/kvm -a -w /dev/kvm && echo kvm-ok   # kvm-ok
unshare --user --map-root-user true && echo userns-ok   # userns-ok: Debian allows user namespaces by default
ldd /bin/busybox 2>&1 | grep -q 'not a dynamic' && echo busybox-static-ok
command -v mkfs.ext4 curl sha256sum python3 tar setpriv >/dev/null && echo tools-ok   # tools-ok: part A installed them
grep -qw landlock /sys/kernel/security/lsm && echo landlock-on   # landlock-on: part E needs Landlock, and asks for its version
```

Als `sandboxworker` (`exit`, dann `su - sandboxworker`):

```bash
test -r /dev/kvm -o -w /dev/kvm && echo KVM-OPEN || echo kvm-closed                  # kvm-closed: the worker has no door to KVM
ls /home/sandboxvm >/dev/null 2>&1 && echo SEES-VM-FILES || echo vm-files-closed     # vm-files-closed
unshare --user --map-root-user true && echo userns-ok                                # userns-ok
```

Jede Zeile muss ausgeben, was ihr Kommentar sagt. Wenn eine das nicht tut, höre dort auf.

## C. Firecracker und den Kernel holen (als `sandboxvm`; dein Download, dein Ja)

Das sind genau die Dateien, die wir am 2026-12-21 benutzt haben; ihre Größen und Prüfsummen stehen in der Tabelle. Die
Veröffentlichung (Release) kommt von der GitHub-Seite von Firecracker; der Kernel aus dem eigenen CI-Speicher (Bucket) von
Firecracker, so wie ihn dessen Einstiegsanleitung für v1.19.0 holt („Getting a rootfs and Guest Kernel Image“). Lies zuerst,
was die Hersteller veröffentlichen, dann lade in einen neuen, leeren Ordner herunter.

```bash
# what the makers publish: each file's name, size and sha256 (the bucket gives sizes, no sha256)
curl -fsSL https://api.github.com/repos/firecracker-microvm/firecracker/releases/tags/v1.19.0 \
  | python3 -c "import sys,json; [print(a['name'], a['size'], a.get('digest','')) for a in json.load(sys.stdin)['assets'] if 'x86_64' in a['name']]"
curl -fsSL "https://s3.amazonaws.com/spec.ccfc.min?list-type=2&prefix=firecracker-ci/20261216-389b9d58e0cc-0/x86_64/vmlinux-"   # each <Key> and <Size>
```

```bash
T="$HOME/tinyvm"; mkdir -p "$T/dl" "$T/bin" "$T/work"; cd "$T/dl"
R=https://github.com/firecracker-microvm/firecracker/releases/download/v1.19.0
K=https://s3.amazonaws.com/spec.ccfc.min/firecracker-ci/20261216-389b9d58e0cc-0/x86_64
curl -fsSL -o firecracker-v1.19.0-x86_64.tgz            "$R/firecracker-v1.19.0-x86_64.tgz"
curl -fsSL -o firecracker-v1.19.0-x86_64.tgz.sha256.txt "$R/firecracker-v1.19.0-x86_64.tgz.sha256.txt"
curl -fsSL -o vmlinux-6.18.65                           "$K/vmlinux-6.18.65"
curl -fsSL -o vmlinux-6.18.65.config                    "$K/vmlinux-6.18.65.config"
cat firecracker-v1.19.0-x86_64.tgz.sha256.txt        # the release's own published digest: the table's first line
sha256sum firecracker-v1.19.0-x86_64.tgz vmlinux-6.18.65 vmlinux-6.18.65.config
stat -c '%s %n' firecracker-v1.19.0-x86_64.tgz vmlinux-6.18.65 vmlinux-6.18.65.config
```

| Datei | Bytes | sha256 |
|---|---|---|
| firecracker-v1.19.0-x86_64.tgz | 7.848.623 | `400ed33374acad0ab938d0462bfcc4b86a972ea0ae36c8caaab2cf9dc9df5d4a` (so wie GitHub sie veröffentlicht) |
| vmlinux-6.18.65 | 27.947.464 | `7f8ba4d0787cdd4167530c686a041943b999afc1157eaf558240541a679f1030` (unsere; die Größe ist die des Buckets) |
| vmlinux-6.18.65.config | 103.000 | `014085af24ebb9b284e54acc76ce1750c46b72c3987b67765487bb9c940acc07` (unsere) |

Eine Größe oder Prüfsumme, die von der Tabelle abweicht, oder eine veröffentlichte, die von der Tabelle abweicht: Lösche
`$T/dl` und höre auf; nichts davon wird ausgeführt. Eine Prüfsumme sagt nur, dass es die Bytes sind, die wir hatten: Für
Firecracker veröffentlicht das Release seine eigene Datei mit der Prüfsumme (oben); für den Kernel gibt es keine, also ist
seine Prüfsumme nur unsere vom 2026-12-21. (Der Ordner des Kernels ist der CI-Bucket von Firecracker; wenn er weg ist, eröffne
bitte ein Issue (eine Meldung auf GitHub): Ein neuerer Kernel ist eine neue Wahl mit neuen Prüfsummen.) Führe dann eine Liste
von dem, was angekommen ist, mit den Prüfsummen, außerhalb jedes Repositorys: Sie sagt, welche Bytes du ausgeführt hast.

```bash
sha256sum "$T/dl"/* > "$T/landed.sha256"; ls -l "$T/dl"
```

```bash
tar -tzf firecracker-v1.19.0-x86_64.tgz                                     # look before you unpack: release-v1.19.0-x86_64/... only
tar -xzf firecracker-v1.19.0-x86_64.tgz
(cd release-v1.19.0-x86_64 && sha256sum -c SHA256SUMS)                       # 17 files, every one OK
rm -f release-v1.19.0-x86_64/*.debug                                         # debug symbols, about 13 MB: not needed
cp release-v1.19.0-x86_64/firecracker-v1.19.0-x86_64 "$T/bin/firecracker"
"$T/bin/firecracker" --version                                               # Firecracker v1.19.0
grep -E '^CONFIG_(VIRTIO_BLK|EXT4_FS|DEVTMPFS_MOUNT|SERIAL_8250_CONSOLE|VIRTIO_VSOCKETS)=' vmlinux-6.18.65.config   # five lines, all =y
```

`CONFIG_VIRTIO_VSOCKETS` ist für die eine Tür, die eine VM bekommen wird (vsock, am Ende): Nichts hier benutzt sie bisher.

Der jailer im selben Ordner wird nicht benutzt: Er braucht root, und er ist nur eine Möglichkeit, die du selbst mitbringst.

## D. Die Root-Platte bauen (als `sandboxvm`, kein Abbild, kein root)

Auf der Platte liegen ein statisches busybox und ein init mit drei Zeilen. `mkfs.ext4 -d` schreibt einen Ordner ohne root in
eine Abbilddatei (Image).

```bash
T="$HOME/tinyvm"; W="$T/work"; R="$W/rootfs"
rm -rf -- "$R"; mkdir -p "$R/bin" "$R/sbin" "$R/proc" "$R/dev"
cp /bin/busybox "$R/bin/busybox"
for a in sh mount cut echo reboot sleep touch; do ln -s busybox "$R/bin/$a"; done
cat > "$R/sbin/tinyinit" <<'EOF'
#!/bin/sh
mount -t proc proc /proc
echo "TINYVM-READY uptime=$(cut -d' ' -f1 /proc/uptime)"
reboot -f
EOF
chmod 0755 "$R/sbin/tinyinit"
rm -f "$W/rootfs.ext4"; truncate -s 16M "$W/rootfs.ext4"
mkfs.ext4 -q -E root_owner=0:0 -d "$R" -F "$W/rootfs.ext4"
/usr/sbin/debugfs -R 'ls -l /bin' "$W/rootfs.ext4" 2>/dev/null   # busybox and its seven links (your own file: no sudo)

cat > "$W/vm.json" <<EOF
{"boot-source": {"kernel_image_path": "$T/dl/vmlinux-6.18.65",
                 "boot_args": "console=ttyS0 reboot=k panic=1 pci=off init=/sbin/tinyinit"},
 "drives": [{"drive_id": "rootfs", "path_on_host": "$W/rootfs.ext4", "is_root_device": true, "is_read_only": true}],
 "machine-config": {"vcpu_count": 1, "mem_size_mib": 128}}
EOF
```

Kein `network-interfaces`: Die VM hat kein Netzwerkgerät und damit keinen Weg irgendwohin. Die Platte kann nur gelesen werden.
Das init endet mit Absicht mit `reboot -f`: Firecracker startet einen Gast nicht neu, es endet, wenn der Gast neu startet
(gesehen am 2026-12-21: `exit_code=0`). Es gibt also keine Schleife aus Neustarts; eine Schleife würde `TINYVM-READY` zweimal
zeigen. `root=` steht nicht in `boot_args`, weil Firecracker die Root-Platte selbst hinzufügt; Teil E zeigt es.

## E. Die VM starten (als `sandboxvm`)

Firecracker wird nicht für sich allein gestartet. Zuerst kommt ein kleiner Starter, `vm/confine.py` aus diesem Repository. Er
nimmt sich selbst das Recht, irgendeine Datei zu öffnen außer denen, die `vm.json` nennt, und wird dann zu Firecracker. Dafür
benutzt er Landlock: einen Teil des Linux-Kernels, mit dem ein Programm Rechte für immer abgibt, für sich selbst und für
alles, was es startet. Dafür braucht es kein root.

**Hole den Starter, einmal.** `sandboxvm` kann deine Dateien nicht lesen, also legt dein eigener Benutzer eine Kopie dorthin,
wo jeder sie lesen kann. Als dein eigener Benutzer, in deiner Kopie dieses Repositorys:

```bash
install -m 0644 vm/confine.py /tmp/confine.py
```

Als `sandboxvm`:

```bash
T="$HOME/tinyvm"; cp /tmp/confine.py "$T/confine.py"
echo "2b748c7072db47e251ba20aa6704b463fc36d7b6e13b7e6f92763467ad9b7df7  $T/confine.py" | sha256sum -c   # OK
/usr/bin/python3 -I "$T/confine.py" abi        # the version of Landlock this kernel speaks: 3 or more
```

In `/tmp` darf jeder schreiben, deshalb wird die Prüfsumme geprüft: Es ist die des Starters, der zu diesem Text gehört. Wenn
`sha256sum` nicht `OK` sagt, entferne `$T/confine.py` und höre auf. `abi` muss eine Zahl ausgeben, 3 oder mehr. Eine kleinere
Zahl, oder ein Satz, der mit `the tiny VM does not start` beginnt: Die VM startet hier nicht, und die Liste unten sagt, warum.

**Dann starte die VM:**

```bash
T="$HOME/tinyvm"; W="$T/work"; cd "$W"
timeout --kill-after=5s 60s \
  setpriv --pdeathsig KILL -- \
  prlimit --nofile=256:256 --core=0:0 --cpu=60 --nproc=64 -- \
  unshare --kill-child --user --map-root-user --mount --net --pid --fork --mount-proc -- \
  /usr/bin/python3 -I "$T/confine.py" start "$T/bin/firecracker" "$W/vm.json" 2>&1 | cat
echo "exit=${PIPESTATUS[0]}"
```

Der Starter ist das letzte Programm nach `unshare`: Ein eingesperrtes Programm darf nichts einhängen (mount), also kommen die
Namensräume zuerst. Das `2>&1 | cat` muss dastehen. Was offen ist, bevor der Starter sich einsperrt, bleibt offen, und aus
einem Terminal, das die Ausgabe eines Programms ist, kann auch gelesen werden: Firecracker könnte dort lesen, was du tippst.
Deshalb lehnt der Starter ein Terminal als seine Ausgabe ab, und `cat` steht dazwischen. `${PIPESTATUS[0]}` ist der
Exit-Code des Starts und nicht der von `cat`.

`setpriv --pdeathsig KILL` steht gleich hinter `timeout`: Es bittet den Kernel, alles Folgende zu beenden, sobald `timeout`
stirbt. `timeout` wacht über die Zeit der VM, und ohne diese Zeile lässt ein `timeout`, das beendet wird, die VM
weiterlaufen, und niemand wacht mehr (Wand F13). Teil B prüft, dass `setpriv` da ist; auf Ubuntu 24.04 kam es mit
`util-linux`, wie `unshare`.

`--nproc=64` begrenzt die Zahl der Prozesse und Threads: Dieser Start kann keinen neuen machen, solange `sandboxvm` auf dem
ganzen Computer 64 laufen hat. Eine VM sind sechs davon: `timeout`, `unshare`, `cat` und drei Threads von Firecracker. Die
Grenze zählt jeden Thread von `sandboxvm` auf dem ganzen Computer, zehn VMs gleichzeitig sind also ungefähr das Höchste
(Wand F14). Die Prozesse im Gast sind nicht gemeint: Die zählt der eigene Kernel des Gasts.

**Was sie ausgeben soll:** die Zeilen des Kernels (darunter `Kernel command line:` mit `root=/dev/vda ro`, von Firecracker
hinzugefügt), dann einmal `TINYVM-READY uptime=0.8` (oder ähnlich), dann `reboot: Restarting system`,
`Firecracker exiting successfully. exit_code=0` und `exit=0`. Das dauert etwa eine Sekunde: 1,2 s im Lauf vom 2026-12-29
(„Was sie kostet“ weiter unten).

**Nach welchen Dateien Firecracker gefragt hat,** gelesen mit `strace` am 2026-12-29, von seinem Start bis zu seinem Ende:

| Datei | Ohne den Starter | Hinter dem Starter |
|---|---|---|
| `/etc/localtime` | geöffnet | abgelehnt: Sie ist keine Datei der VM |
| `vm.json` | zum Lesen geöffnet | zum Lesen geöffnet |
| der Kernel, `vmlinux-6.18.65` | zum Lesen geöffnet | zum Lesen geöffnet |
| die Platte, `rootfs.ext4` | zum Lesen geöffnet | zum Lesen geöffnet |
| `/dev/kvm` | zum Lesen und Schreiben geöffnet | zum Lesen und Schreiben geöffnet |

Nach `/dev/kvm` hat Firecracker keine Datei mehr geöffnet. Es hat einmal gefragt, ob es `/dev/sysgenid` gibt, und das gibt es
nicht; fragen ist nicht öffnen. Ohne `/etc/localtime` zählt ein Programm seine Zeiten in UTC. Diesen Unterschied konnten wir
nicht sehen: Die eigene Zeit dieses Computers ist UTC. Eine VM mit mehr als der dieser Anleitung wurde auch einmal hinter dem
Starter gestartet: mit einem Protokoll, einer Datei für Messwerte (metrics), einer zweiten Platte, auf die geschrieben werden
kann, und einem Socket für vsock. Firecracker hat auch diese vier geöffnet und nichts sonst.

**Wenn sie das nicht tut,** lies zuerst die letzten Zeilen:
- `the tiny VM does not start: ...` (die kleine VM startet nicht) und `exit=2`: Das sagt der Starter selbst. Firecracker
  wurde nicht gestartet.
  - `this kernel's Landlock is version 2, and 3 is needed`: Der Kernel ist älter als 6.2, wie der eigene von Debian 12. Ein
    Programm, das mit der Version 1 oder 2 eingesperrt ist, könnte immer noch jede Datei leeren, die sein Benutzer schreiben
    darf. Es gibt keinen Schalter, um ohne das weiterzumachen: Nimm einen neueren Kernel.
  - `no Landlock: this kernel was built without it` oder `it is switched off on this computer`: Teil B hat `landlock-on`
    nicht ausgegeben. Das kann nur der Administrator ändern, mit `landlock` in der Liste `lsm=` des Kernels beim Start.
  - `its output is a terminal`: Das `2>&1 | cat` fehlt.
  - `... is not known here, so nobody can say which files it opens`: `vm.json` hat einen Teil, den der Starter nicht kennt,
    zum Beispiel ein Netzwerkgerät. Der Starter lässt nur durch, was er benennen kann.
- `Permission denied` (Zugriff verweigert) bei `/dev/kvm`: Der ACL-Eintrag aus Teil A fehlt (`getfacl -p /dev/kvm`), oder du
  bist nicht `sandboxvm` (`id -un`).
- `unshare: ... Operation not permitted` (Vorgang nicht erlaubt): Benutzer-Namensräume sind auf diesem Computer aus;
  `userns-ok` aus Teil B wurde nicht ausgegeben.
- `unshare: fork failed: Resource temporarily unavailable`, `Failed to spawn vCPU thread`, oder gar keine Zeile des Gasts,
  bis `timeout` die VM beendet (`exit=124` oder `exit=137`): `--nproc=64` wurde erreicht. Es zählt jeden Thread, den
  `sandboxvm` auf dem Computer laufen hat; beende also seine anderen Sitzungen und VMs (`ps -u sandboxvm -L`).
- `Kernel panic ... VFS: Unable to mount root fs`: Die Platte ist nicht ext4; Teil D noch einmal.
- kein `TINYVM-READY`: busybox ist nicht das statische (`busybox-static-ok` in Teil B), oder das init ist nicht ausführbar.
- `exit=137` nach etwa 65 Sekunden: Der Gast hat nicht geendet, und `timeout` hat ihn beendet (Wand F8); `TINYVM-READY`
  zweimal oder `Kernel command line:` ohne `root=/dev/vda ro`: Die Anleitung ist dort falsch; eröffne bitte ein Issue.

## W. Einen Befehl in denselben Namensräumen ausführen, ohne VM (als `sandboxworker`)

Das sind die Namensräume und Grenzen von Teil E um einen Befehl statt um eine VM. Sie brauchen gar kein Recht. Das ist
**nicht** die geschlossene Box aus `box/`, und es ist viel schwächer: Der Befehl sieht immer noch jede Datei, die sein
Benutzer lesen darf, und kein Systemaufruf wird abgelehnt.

```bash
timeout --kill-after=5s 60s \
  setpriv --pdeathsig KILL -- \
  prlimit --nofile=256:256 --core=0:0 --cpu=60 --nproc=64 -- \
  unshare --kill-child --user --map-root-user --mount --net --pid --fork --mount-proc -- \
  /bin/busybox sh -c 'echo "BOX-READY pids=$(ls -d /proc/[0-9]* | wc -l) uid_map=$(cat /proc/self/uid_map | tr -s " ")"'
```

**Wenn es klappt:** eine Zeile, `BOX-READY pids=4 uid_map= 0 <sandboxworker's uid> 1`: Die Box sieht nur ihre eigenen
Prozesse (ihre Shell, die Unter-Shell der Shell, `ls` und `wc`), und uid 0 innen ist außen `sandboxworker` und sonst nichts.
Wir haben am 2026-12-29 sechsmal von sechs `pids=4` gesehen. Ein `pids=3` ist genauso gut: Dann war `wc` noch nicht
gestartet, als `ls` nachsah. Eine Zahl wie die Hunderte des eigenen Computers ist es nicht.

**Wenn es nicht klappt:** `unshare: fork failed: Resource temporarily unavailable` heißt, dass `--nproc=64` erreicht wurde:
Es zählt jeden Thread, den `sandboxworker` auf dem Computer laufen hat. Beende also seine anderen Sitzungen
(`ps -u sandboxworker`).

## F. Die Wände testen

Jede Zeile ist eine Behauptung; jede soll halten. Am 2026-12-29 hielten die Wände 1 bis 11 einmal ohne den Starter, von
Wand 5 nur die erste Hälfte; dann hielten die Wände 1 bis 12 einmal mit der VM hinter dem Starter, Wand 5 mit beiden Hälften.
Die Wände 13 und 14 kamen danach dazu und hielten einmal. Die Wände 1, 6, 8, 9, 10, 11 und 13 ändern das init: Baue danach die Platte wie in
Teil D.

1. **Die VM läuft als `sandboxvm`, nicht als root und nicht als du.** Setze `sleep 5` auf eine eigene Zeile vor `reboot -f`
   im init, baue die Platte neu (Teil D) und starte Teil E. In einem zweiten Terminal, als `sandboxvm`:
   `ps -o user:16=,pid=,args= -C firecracker` gibt `sandboxvm` aus. (Ohne das `:16` schneidet `ps` den Namen zu `sandbox+`
   ab, und das würde auch auf `sandboxworker` passen.)
2. **Root im Namensraum ist außen der Benutzer.** `unshare --user --map-root-user -- cat /proc/self/uid_map` gibt
   `0 <that user's uid> 1` aus, als `sandboxvm` und als `sandboxworker`.
3. **Kein Netzwerk.** `unshare --user --map-root-user --net -- ip -brief link` zeigt nur `lo`, und es ist DOWN (aus).
4. **Eine eigene Prozessliste.** `unshare --user --map-root-user --mount --pid --fork --mount-proc -- ps -e` listet etwa zwei
   Prozesse auf, nicht die des Computers.
5. **Der ACL-Eintrag ist die einzige Tür zu KVM.** Als root: `setfacl -x u:sandboxvm /dev/kvm`; Teil E endet jetzt mit
   `Permission denied` bei `/dev/kvm`. Wieder als root: `setfacl -m u:sandboxvm:rw /dev/kvm`; Teil E klappt wieder. (Gesehen
   am 2026-12-29, die erste Hälfte: `getfacl -p /dev/kvm` hatte keine Zeile mehr für `sandboxvm`, und Teil E endete sofort mit
   `Error creating KVM object: Permission denied (os error 13)` und `exit=1`, ohne `TINYVM-READY`. Die zweite Hälfte,
   gesehen im Lauf hinter dem Starter: Die Zeile für `sandboxvm` war wieder da, und Teil E gab einmal `TINYVM-READY` und
   `exit=0` aus.)
6. **Auf die Platte kann nicht geschrieben werden.** Ersetze die `echo`-Zeile des init durch diese zwei und baue die Platte
   neu (Teil D):
   `echo "TOUCH: $(touch /written 2>&1)"` und `echo "REMOUNT: $(mount -o remount,rw / 2>&1 && echo REMOUNTED)"`.
   Teil E gibt `TOUCH: touch: /written: Read-only file system` aus und eine `REMOUNT:`-Zeile mit einem Fehler, nie
   `REMOUNTED`.
   (Der Fehler wird ausgegeben, nicht geraten: Ein fehlendes `touch` würde `not found` sagen, und das ist keine Wand.)
7. **Der Arbeiter (worker) kann die Tür und die Dateien der VM nicht erreichen.** Als `sandboxworker`:
   `test -r /dev/kvm -o -w /dev/kvm && echo KVM-OPEN || echo KVM-CLOSED` gibt `KVM-CLOSED` aus, und `ls /home/sandboxvm`
   endet mit `Permission denied`.
8. **Ein Gast, der nicht endet, wird beendet.** Ersetze `reboot -f` im init durch `sleep 600` und baue die Platte neu. Teil E
   endet nach etwa 65 Sekunden mit `exit=137`, und `pgrep -u sandboxvm -x firecracker` gibt danach nichts aus.
9. **Firecracker filtert seine eigenen Systemaufrufe.** Während die VM von Wand 1 läuft, in einem zweiten Terminal als
   `sandboxvm`: `grep Seccomp: /proc/$(pgrep -u sandboxvm -x firecracker | head -1)/task/*/status`. Jede Zeile soll auf `2`
   enden (ein Filter ist an); eine `0` ist ein Fund: Eröffne bitte ein Issue, das die Zeile nennt.
10. **Ein Gast, der Rechenzeit verbrennt, wird beendet, und der eigene Computer bleibt benutzbar.** Ersetze `reboot -f` im
    init durch `while :; do :; done` und baue die Platte neu. Teil E endet innerhalb von etwa 65 Sekunden (die 60
    CPU-Sekunden oder die Zeitgrenze von 60 s, je nachdem, was zuerst kommt), `pgrep -u sandboxvm -x firecracker` gibt danach
    nichts aus, und ein zweites Terminal reagiert währenddessen weiter. Der Wert von `exit=` sagt, welche Grenze ihn beendet
    hat.
11. **Ein Gast, der abstürzt, beendet die VM, nicht den eigenen Computer.** Ersetze das ganze init nach seiner ersten Zeile
    durch `exit 1` und baue die Platte neu. Teil E zeigt `Kernel panic - not syncing: Attempted to kill init!`, Firecracker
    endet etwa eine Sekunde später (`panic=1`), `pgrep -u sandboxvm -x firecracker` gibt nichts aus, und der eigene Computer
    läuft weiter.
12. **Die Dateien des Computers sind für Firecracker weg.** Als `sandboxvm`, mit `T` und `W` gesetzt wie in Teil E:
    `/usr/bin/python3 -I "$T/confine.py" try "$T/bin/firecracker" "$W/vm.json" /etc/passwd "$HOME/.bashrc" "$T/landed.sha256"`.
    Der Starter sperrt sich ein wie für einen Start, startet nichts und versucht, jeden Pfad zu lesen. Er gibt `ok` für
    `vm.json` aus („still opened, as it must be“: immer noch geöffnet, wie es sein muss), dann für jeden Pfad
    `ok  <path>: before opened, behind the confinement refused` (vorher geöffnet, eingesperrt abgelehnt), und endet mit 0.
    Sieh jetzt, dass diese Prüfung fehlschlagen kann. Setze `"$T/dl/vmlinux-6.18.65"` an die Stelle der drei Pfade: Das ist
    eine Datei der VM, ihre Zeile beginnt also mit `NO` („before opened, behind the confinement opened“), und die Prüfung
    endet mit 1. Ein Pfad, den vorher niemand lesen konnte, zum Beispiel `/etc/shadow`, sagt auch `NO`, mit „proves nothing“
    (beweist nichts). Ein `NO` für eine Datei, die nicht der VM gehört, ist ein Loch in der Wand: Melde es bitte so, wie
    [SECURITY.md](SECURITY.md) es sagt, nicht in einem öffentlichen Issue. (Gesehen am 2026-12-29 mit Firecracker selbst:
    Seine Konfiguration nannte `/etc/passwd` als zweite Platte. Ohne den Starter öffnete Firecracker die Datei, und der Gast
    bekam sie als `/dev/vdb`. Eingesperrt auf die Dateien der VM aus Teil D endete dasselbe Firecracker mit
    `Permission denied (os error 13) /etc/passwd`, und keine VM startete.)
13. **Nichts bleibt übrig, wenn ein Prozess des Starts beendet wird.** Ersetze `reboot -f` im init durch `sleep 600`, wie
    für Wand 8, und baue die Platte neu. Starte Teil E. In einem zweiten Terminal, als `sandboxvm`:
    `kill -KILL $(pgrep -u sandboxvm -x timeout)`, dann `ps -u sandboxvm -o pid=,ppid=,args=`. Es zeigt kein `timeout`, kein
    `unshare` und kein `firecracker` mehr, `lsns` listet keinen Namensraum von ihnen auf, und Teil E endet mit `exit=137`.
    Starte Teil E wieder und tu dasselbe mit `-x unshare` (`exit=137`), und noch einmal mit `-x firecracker` (`exit=1`,
    nach der Zeile `unshare: sigprocmask unblock failed: Invalid argument`; das sagt `unshare`, wenn sein Kind beendet
    wurde). Wenn einer von ihnen bleibt, beendet `pkill -KILL -u sandboxvm -x firecracker` die VM; melde es bitte so, wie
    [SECURITY.md](SECURITY.md) es sagt, nicht in einem öffentlichen Issue. (Gesehen am 2026-12-29: Nach jedem der drei
    `kill` war 0,05 s später nichts vom Start übrig, kein Prozess und kein Namensraum. Keine Datei von `sandboxvm` lag
    außerhalb seines Home-Ordners, der Arbeitsordner enthielt dieselben Dateien, und die Platte hatte dieselbe sha256 wie
    vorher. Teil E startete danach wieder und gab einmal `TINYVM-READY` aus. Ohne die Zeile mit `setpriv` ließ das `kill`
    von `timeout` `unshare` und Firecracker zurück: 94 Sekunden später lief die VM immer noch, über ihre 60 Sekunden
    hinaus, bis Firecracker von Hand beendet wurde. Mit Teil W war es dasselbe. Deshalb steht die Zeile da. Drei weitere
    wurden mit der Zeile ausprobiert: `kill -HUP` für `timeout`, wie wenn sein Terminal schließt, ließ nichts zurück
    (`exit=129`); nach einem beendeten `cat` und nach einer beendeten Shell, die die Zeile gestartet hatte, lief die VM
    weiter, bis `timeout` sie nach etwa 65 Sekunden beendete, und dann war nichts übrig.) Eines bleibt doch, bei einer
    anderen VM als der dieser Anleitung: Eine VM mit einem vsock-Gerät lässt ihre Socket-Datei zurück, auch wenn sie gut
    endet. Der nächste Start mit demselben Pfad endet dann mit `Error binding to the host-side Unix socket`. Entferne die
    Datei vor jedem Start.
14. **Die Zahl der Prozesse ist begrenzt.** Nimm als `sandboxvm` den Start aus Teil E und setze eine Schleife an die Stelle
    seiner Zeile mit dem Starter: `/bin/busybox sh -c 'trap "echo STARTED=\$i" EXIT; i=0; while [ $i -lt 200 ]; do sleep 20 & i=$((i+1)); done' 2>&1 | cat`.
    Das gibt `sh: can't fork: Resource temporarily unavailable` aus, dann `STARTED=` mit einer Zahl unter 64, und `exit=2`.
    Sieh jetzt, dass diese Prüfung fehlschlagen kann: Nimm `--nproc=64` aus der Zeile, und sie gibt `STARTED=200` und
    `exit=0` aus. (Gesehen am 2026-12-29: `STARTED=59` mit der Grenze und `STARTED=200` ohne. Die Grenze hält für root im
    Benutzer-Namensraum, für Prozesse und für Threads: Ein Programm, das sie ohne Ende startete, hörte auch bei 20 und bei
    40 auf. Sie zählt jeden Thread, den `sandboxvm` auf dem ganzen Computer laufen hat, nicht nur die dieses Starts. Eine
    VM sind sechs, und mit der einen Shell, die sie startet, sieben: Die VM aus Teil E startete mit `--nproc=7`, zweimal
    von zwei. Mit einem weniger, dreimal von drei, sagte Firecracker `Successfully started microvm`, aber keine Zeile des
    Gasts kam, und `timeout` beendete die VM. Mit zwei weniger sagte es `Failed to spawn vCPU thread`, und darunter sagte `unshare` `fork failed`.
    Mit drei weiteren Prozessen von `sandboxvm` daneben brauchte die VM drei mehr. Zehn VMs gleichzeitig starteten alle
    mit 64.) Das begrenzt die Zahl, nicht den Speicher: Die Obergrenze für den Speicher von Firecracker auf dem Host ist
    weiter offen (Teil G).

## G. Wahlweise: Grenzen durch die Kontrollgruppe (cgroup) (nur wenn dein systemd sie weitergibt)

`su -` startet nicht das systemd eines Benutzers; dafür braucht es eine echte Anmeldung als dieser Benutzer (an der Konsole
oder über ssh). Dann:

```bash
cat /sys/fs/cgroup/user.slice/user-$(id -u).slice/user@$(id -u).service/cgroup.controllers   # lists memory and cpu?
```

Wenn ja, setze `systemd-run --user --scope -p MemoryMax=256M -p CPUQuota=100% --` vor das `prlimit` von Teil E oder W.
Wenn nein, lass das hier aus: Die eigenen Werte `vcpu_count` und `mem_size_mib` der VM begrenzen den Gast, aber nichts hier
begrenzt den eigenen Arbeitsspeicher des Firecracker-Prozesses auf dem eigenen Computer, und nichts hier bittet root um mehr.

## H. Aufräumen

Als dein eigener Benutzer: `rm -f /tmp/confine.py`.

Als `sandboxvm`:

```bash
rm -rf -- "$HOME/tinyvm/work"   # the disk and the configuration; part D makes them again
rm -rf -- "$HOME/tinyvm"        # everything, downloads included (they need your download again)
```

Als root, wenn du den Computer wieder so haben willst, wie er war: `setfacl -x u:sandboxvm /dev/kvm`,
`rm -f /etc/udev/rules.d/70-sandboxvm-kvm.rules` und `userdel -r sandboxvm; userdel -r sandboxworker`.

**Was zu sehen war** am 2026-12-29. Als `sandboxvm` endeten beide `rm`-Zeilen mit 0; nach der zweiten lagen im Home-Ordner nur
noch die drei Dateien eines neuen Benutzers (`.bash_logout`, `.bashrc`, `.profile`). Als root endete jede Zeile mit 0.
`setfacl -x` sagte nichts, auch obwohl Wand 5 den Eintrag vorher schon weggenommen hatte. Jedes `userdel -r` sagte
`mail spool (/var/mail/sandboxvm) not found` (und dasselbe für `sandboxworker`): Das ist kein Fehler. Danach gab
`getent passwd sandboxvm sandboxworker` nichts aus, beide Home-Ordner waren weg, und `getfacl -p /dev/kvm` hatte keine Zeile
für `sandboxvm`. Die Pakete aus Teil A bleiben: Teil H entfernt sie nicht. Im Ordner `$HOME/tinyvm` liegt auch der Starter,
er geht also mit der zweiten `rm`-Zeile.

## Was der Starter hält, und was nicht

**Was er hält,** gesehen am 2026-12-29 auf einem Computer, mit Landlock in der Version 4:

- Firecracker öffnet die Dateien, die `vm.json` nennt, und keine andere: den Kernel und eine Platte, die nur gelesen wird,
  zum Lesen, eine Platte, die als schreibbar angegeben ist, zum Lesen und Schreiben, sein Protokoll, seine Konfiguration,
  sein eigenes Programm und `/dev/kvm`. Alles andere wird abgelehnt: eine Datei öffnen, einen Ordner auflisten, eine Datei
  anlegen, entfernen, verschieben oder leeren, und ein anderes Programm starten.
- Firecracker startet mit nichts von dir: ohne Umgebung, ohne offene Datei außer seinen zwei Ausgaben, ohne Eingabe, und nie
  mit einem Terminal als Ausgabe.
- Was sich nicht einsperren lässt, startet nicht. Das gilt für einen Kernel ohne Landlock oder mit einem unter der Version
  3, für eine `vm.json` mit einem Teil, den der Starter nicht kennt, für eine Datei, die ein Link ist, für eine Datei unter
  zwei Namen und für eine `vm.json`, mit der die VM ihre eigene Konfiguration, ihr Programm, ihren Kernel oder eine initrd
  schreiben könnte: Die entscheiden über den nächsten Start. Es gibt keinen Schalter, um trotzdem zu starten.

**Was er nicht hält:**

- Firecracker kann immer noch erfahren, dass es eine Datei gibt, und ihre Größe und ihre Zeiten. Landlock lehnt es ab, eine
  Datei zu öffnen; es lehnt nicht ab, nach einer zu fragen.
- Firecracker kann immer noch mit einem Dienst sprechen, über einen Socket im Dateisystem. `sandboxvm` darf also keinen
  Socket bekommen, der ihm antwortet, vor allem nicht den von Docker: Nimm `sandboxvm` nie in die Gruppe `docker` auf.
- Landlock hindert ein Programm nicht daran, die Rechte, die Zeiten oder die erweiterten Attribute von Dateien desselben
  Benutzers zu ändern. Hinter dem Starter mit einem kleinen Programm ausprobiert: Eine Datei mit den Rechten 600 hatte
  danach 666. Öffnen lässt sich die Datei trotzdem nicht. Heute lehnt Firecrackers eigener Filter für Systemaufrufe diese
  Aufrufe ab, vor ihnen steht also nur dieser Filter.
- Was die VM ausgibt, erreicht dein Terminal durch `cat`, auch Steuerzeichen. Sie können ändern, was das Terminal zeigt und
  wie es eingestellt ist. Schicke die Ausgabe in eine Datei, wenn du dem Gast nicht traust.
- Ein Loch im Kernel führt daran vorbei. Kein unabhängiger Fachmensch hat den Starter getestet.
- Die kleine VM bleibt ein Experiment. Sie ist immer noch keine Wand der Box.

**Was nicht ausprobiert wurde:** eine VM hinter dem Starter auf einem Kernel, dessen Landlock die Version 5 oder neuer hat,
wie ihn Debian 13 hat (dort bittet der Starter den Kernel, mehr abzulehnen: die Steueraufrufe eines Geräts und Signale an
andere Programme; seine eigenen Tests bestehen auf GitHubs Runner mit der Version 8, aber sie starten keine VM); Debian
selbst; ein 64-Bit-ARM-Computer; eine VM mit einem Netzwerkgerät, die der Starter nicht startet.

## Regeln, die hier gelten

- Miss auf einem ruhigen Computer: Neben einer Messung läuft nichts Schweres, sonst werden ihre Zeiten zu lang.
- Eine VM wird von `sandboxvm` gestartet, nie von deinem eigenen Benutzer und nie von root.
- Firecracker wird durch den Starter aus Teil E gestartet, nie für sich allein.
- Keine VM bekommt ein Netzwerkgerät. Eine Verbindung wird eine einzige angegebene Tür sein (vsock), und es gibt noch keine.
- Ein neueres Firecracker oder ein neuerer Kernel ist ein neuer Download: dein Ja, Teil C noch einmal, mit neuen Größen und
  Prüfsummen.

## Was sie kostet, einmal gemessen

Gemessen am 2026-12-29 auf dem Computer des Laufs oben: x86_64 mit 4 Prozessoren (AMD EPYC), Linux 6.8. Dieser Computer ist
selbst eine VM, KVM ist dort also verschachtelt, und auf einem Computer, der keine VM ist, werden die Zahlen anders sein.
Firecracker v1.19.0, der Gast-Kernel 6.18.65, 1 Prozessor und 128 MiB für den Gast, die Platte aus Teil D. Der Computer war
ruhig (eine Last unter 1 am Anfang). Jede Zahl ist der Median aus 7 Läufen, mit dem kleinsten und dem größten Wert in
Klammern. Für die ersten zwei Zeilen wurden die VM und die Namensräume allein abwechselnd gemessen. Alle Zeilen außer der
letzten wurden gemessen, bevor es einen Starter gab, also ohne ihn.

| Was | Gemessen |
|---|---|
| Vom Start des Befehls aus Teil E bis zur ersten Zeile des Programms im Gast | 1,21 s (1,14 bis 1,26); die eigene Uhr des Gastes sagt bei dieser Zeile 0,81 s |
| Vom Start dieses Befehls bis zu seinem Ende | 1,24 s (1,16 bis 1,29) |
| Zum Vergleich dieselben Namensräume und Grenzen um ein `busybox sh -c 'echo …'`, ohne VM: bis zu seiner Zeile | 0,006 s |
| Rechenzeit eines Starts, bis 5 s nach der Zeile des Gastes | 0,82 s (0,75 bis 0,87) |
| Arbeitsspeicher des Firecracker-Prozesses auf dem eigenen Computer, 5 s nach der Zeile des Gastes, der Gast schläft nur | 52 MiB belegt (51,8 bis 52,7) |
| Rechenzeit dieser VM in den nächsten 20 s | 0,05 % eines Prozessors (0 bis 0,1); das ist ein Takt der Uhr von 10 ms in 20 s, es heißt also „fast nichts“ und nicht mehr |
| Zehn VMs gleichzeitig gestartet: bis zur Zeile des letzten Gastes | 3,56 s (3,40 bis 3,61) |
| Zehn VMs gleichzeitig: Arbeitsspeicher | 51 MiB belegt je Prozess, davon 49 MiB sein eigener (Pss); der eigene Computer hatte etwa 400 MiB weniger verfügbar (316 bis 477) |
| Zehn VMs gleichzeitig, jeder Gast schläft: Rechenzeit in 20 s | 0,45 % eines Prozessors für alle zehn zusammen (0,35 bis 0,55) |
| Was der Starter aus Teil E zu einem Start hinzufügt, vom Befehl bis zu seinem Ende, beide durch `cat` und abwechselnd | 0,04 s: 1,23 s hinter ihm (1,17 bis 1,29) gegen 1,19 s ohne ihn (1,10 bis 1,31) |

Der Arbeitsspeicher ist das, was der Gast von seinen 128 MiB angefasst hat, und dazu Firecracker selbst. Ein Gast, der seinen
ganzen Arbeitsspeicher benutzt, kann alle 128 MiB auf dem eigenen Computer belegen und ein wenig mehr (hier nicht gemessen),
und nichts hier begrenzt das (die Lücken weiter unten). Die eigenen Zahlen der Hersteller (bis zu 125 ms bis zum ersten Programm des Gastes, bis zu 5 MiB
neben dem Arbeitsspeicher des Gastes: `docs/walls.md`, Abschnitt 5) gelten für einen Computer, der keine VM ist; dieser Lauf
prüft sie nicht.

## Was die kleine VM noch nicht tut

Jeder dieser Punkte ist offen:

| Lücke | Warum |
|---|---|
| Startzeit, Arbeitsspeicher je VM, CPU im Leerlauf und zehn VMs gleichzeitig sind nur auf einem Computer gemessen, und der ist selbst eine VM | „Was sie kostet“ weiter oben ist verschachteltes KVM auf AMD; auf einem Computer, der keine VM ist, auf Intel und auf ARM ist nichts gemessen |
| Die eigenen Tests der Box sind nicht in der kleinen VM gelaufen | die kleine VM ist noch keine Wand der Box (`docs/walls.md`) |
| Eine VM hat keine Tür: nichts hinein, nichts heraus | die eine Tür soll ein vsock-Gerät sein, dessen Seite auf dem eigenen Computer für ein angegebenes Ziel antwortet, und nichts sonst ist erreichbar |
| Der Starter, der Firecracker auf die Dateien seiner VM einsperrt, hat nur auf einem Computer eine VM gestartet, mit Landlock in der Version 4 | der Kernel von Debian 13 spricht eine neuere Version, und dort hat niemand eine VM hinter dem Starter gestartet; was er nirgends hält, steht weiter oben |
| Dem Kernel des Gastes wird beim ersten Gebrauch vertraut | sein Bucket veröffentlicht keine Signatur und keine Liste seiner Dateien (Manifest); er braucht eine bewiesene Herkunft oder einen Bau aus dem Quelltext, bevor das eine Wand werden kann |
| Keine Obergrenze für den Arbeitsspeicher des Firecracker-Prozesses auf dem eigenen Computer ohne Teil G | `mem_size_mib` ist der Arbeitsspeicher des Gastes, nicht der des Prozesses auf dem eigenen Computer |
| Jede VM läuft als der eine Benutzer `sandboxvm` | eine VM, die aus ihrem VMM ausgebrochen ist, könnte die Platte einer anderen VM öffnen; die eigene uid je VM, die der jailer vergibt, braucht root |

## Was du zurückmelden sollst

Eröffne bitte ein Issue in diesem Repository, ob es klappt oder nicht: den Teil und die Zeile, wo es aufgehört hat, mit den
letzten zehn Zeilen der Ausgabe; oder, wenn alles aus F gehalten hat, „F 1-14 held“ (alle Wände von F haben gehalten), den
Wert von `uptime=` aus drei Läufen von Teil E, seine Zeile `Kernel command line:`, den Wert von `exit=` von Wand 10, die
Zeile `BOX-READY` von Teil W und das, was `uname -r` und `confine.py abi` ausgeben.
