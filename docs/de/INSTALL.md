# Die Box installieren und testen

**English:** [../../INSTALL.md](../../INSTALL.md)

## In einfachen Worten

**Was diese Seite ist.** Sie führt dich Schritt für Schritt von einem Linux-Computer zu einer Box, die dort läuft und dort
getestet ist.

**Wann du sie brauchst.** Einmal für jeden Computer, bevor du das erste Programm in der Box ausführst. Und wieder, wann immer
du wissen willst, ob die Box noch hält, zum Beispiel nach einer großen Aktualisierung deines Systems.

**Warum sie diese Schritte hat.**

- Die Box ist aus Teilen deines eigenen Linux gebaut. Darum schaut der erste Schritt nach, ob sie da sind, und ein Programm,
  das der Doktor heißt, sagt mit Namen, welches fehlt. Das ist besser als eine Box, die später ohne Grund versagt.
- Computer sind verschieden. Darum führst du die Tests selbst aus: Sie zeigen, ob die Wände auf deinem Computer halten, nicht
  nur auf unserem.
- Ein Fehler, den man als Administrator (root) des Computers macht, kann den ganzen Computer beschädigen. Darum läuft hier
  fast alles als gewöhnlicher Benutzer, und die wenigen Zeilen für den Administrator sind markiert.

Wörter wie Kontrollgruppe und Kernel werden in [words.md](words.md) erklärt.

Zwei Anleitungen: auf einem PC und auf einem Raspberry Pi 2. Die Box ist das, was in `box/` liegt; die kleine VM ist nicht
gebaut ([tiny-vm.md](tiny-vm.md) ist eine Anleitung, um eine von Hand auszuprobieren).

**Was davon ausprobiert wurde.** Der Doktor, die Tests und das Beispiel liefen auf x86_64 (Ubuntu 24.04, Linux 6.8, Node.js
24, bubblewrap 0.9.0, 2026-12-25), in einem Container, dessen Benutzer schon eine Kontrollgruppe hatte. Die Zeile mit
`systemd-run` weiter unten, die dir eine verschafft, haben wir also **nicht** ausgeführt, und auch keine Zeile auf einem
Raspberry Pi. Der Teil über gVisor wurde am 2026-12-28 ganz ausgeführt, auch in einem solchen Container (x86_64, Ubuntu 24.04,
Linux 6.8, ext4, Node.js 24.22.2): das Herunterladen von `release-20261214.0`, die Prüfung mit `sha512sum -c`, die Liste
seiner Dateien, die gVisor-Zeile des Doktors und die Tests von `box/gvisor.test.mjs`: 18 von 18 haben für den Commit eef3cc6
bestanden, keiner übersprungen. Der Teil für Ubuntu 22.04 wurde nicht ganz auf einem installierten Ubuntu 22.04 ausgeführt.
Ein Benutzer hat dort die zwei NO-Zeilen des Doktors gesehen, dass meson libcap findet, und dass `box/delegated.mjs` mit
„the group offers no cpu“ stehen bleibt; die Einstellung von systemd in seinem Schritt 6 ist dort also nötig. Dieser Benutzer
hat danach dort die Tests der Box zweimal laufen lassen, für den Commit 9a0e018, mit einem selbst gebauten bubblewrap 0.13.1 und
einem Node.js 26 von nvm. Die Box schließt dort Schritte ein. Fünf Tests schlugen beide Male fehl und sind in 3.0.0 repariert.
Drei weitere waren nur im ersten Lauf rot, und ihre Ursache ist nicht bekannt: Jener Teil nennt die Zahlen, und Issue #32
sammelt, was Leute sehen. Am 2026-12-29 haben wir seinen Bau in einem Container mit Ubuntu 22.04 ausgeführt, und den Doktor
und alle Tests der Box, für den Commit cc25656, mit dem dort gebauten bubblewrap 0.13.1 unter Ubuntu 24.04: Von 172 Tests
haben 171 bestanden, und einer wurde übersprungen. Auf einem installierten Ubuntu 22.04 nicht bestätigt: das `exit=0` des
Doktors und ein Lauf der Tests mit den Reparaturen. Am 2026-12-29 liefen der Doktor und alle Tests auch einmal auf dem
ältesten Node.js, das die Box nimmt, 18.15.0 (die fertige Fassung von nodejs.org, gegen die Datei `SHASUMS256.txt` dieser
Ausgabe geprüft; x86_64, Ubuntu 24.04, Linux 6.8, bubblewrap 0.9.0, gVisor angegeben, `OGYGIA_TIER=2`), mit der Reparatur von
#14 in 3.0.1: Der Doktor endete mit 0, und von 181 Tests haben 179 bestanden, keiner schlug fehl, und 2 wurden übersprungen
(der Test des Beispiels für node, weil dieses node in einem Home-Ordner lag, und der Test, der die Header-Datei von
32-Bit-arm braucht). Vor 3.0.1 war dort ein Test rot, und drei sahen weniger an als auf einem neueren Node.js (#14). GitHub
führt die Tests auf Node.js 24 aus und, als eigene Prüfung (Check), auf genau 18.15.0; sein Runner hat kein bubblewrap, dort
laufen also nur die Tests, die keine Box brauchen. Wenn eine Zeile nicht tut, was sie sagt, eröffne bitte ein Issue (eine
Meldung auf GitHub).

**Zu root.** Kein Befehl, kein Skript, kein Test und kein Workflow dieses Repositorys ruft `sudo` auf. Pakete zu installieren
braucht den Administrator des Computers; diese Zeilen sind mit „als root“ markiert. Führe alles andere als gewöhnlicher
Benutzer aus, nie als root.

## Auf einem PC (x86_64)

### Was du brauchst

Diese sechs Zeilen schauen nur; sie ändern nichts. Jede gibt aus, was dein Computer hat, und der Kommentar sagt, was die Box
braucht.

```bash
uname -m                                      # x86_64
stat -fc %T /sys/fs/cgroup                    # cgroup2fs
node --version                                # v18.15.0 or newer; the tests ran on 18.15.0, 24 and 26
bwrap --version                               # 0.8.0 or newer
git --version
df -h "${TMPDIR:-/tmp}"                       # more than 5 GB free: with less the box ends every step
```

Weniger Speicherplatz auf der Platte oder ein kleines `/tmp` im Arbeitsspeicher: Teil 3 der Anleitung für den Raspberry Pi
sagt, wie du einen anderen Ordner (`TMPDIR`) und eine andere Untergrenze (`OGYGIA_LEAVE_FREE`) angibst.

Was fehlt, auf Debian oder Ubuntu, als root: `apt install bubblewrap util-linux python3 git nodejs`. Ist dieses Node.js älter
als 18.15.0, dann nimm eine fertige Fassung von nodejs.org und prüfe sie gegen die Datei `SHASUMS256.txt` dieser
Veröffentlichung (Release). Node.js 18 bekommt von seinen Herstellern keine Sicherheitskorrekturen mehr: Seine Unterstützung
endete am 2025-04-30. Die Box läuft auf 18.15.0, und ihre Tests bestehen dort, aber wir empfehlen eine Version, die noch
Korrekturen bekommt. Nimm 24, auf dem GitHub die Tests ausführt; seine Hersteller nennen 2028-04-30 als sein Ende
([ihre Liste der Veröffentlichungen](https://nodejs.org/en/about/previous-releases)). Unter Ubuntu 22.04 ist dieses bubblewrap zu alt
(0.6.1) und dieses Node.js auch (12): [Unter Ubuntu 22.04 (jammy)](#unter-ubuntu-2204-jammy) sagt, wie du zu einem neueren
bubblewrap kommst.

**Ubuntu kann dich hier aufhalten.** `cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns` gibt `1` aus, wo das System
Benutzer-Namensräume, die bubblewrap braucht, auf Programme beschränkt, deren AppArmor-Profil sie erlaubt. Wenn kein Profil
das für `bwrap` tut, sagt die Zeile `a closed step` des Doktors NO (nein), und die Box läuft nicht, bis dein Administrator ihm
eines gibt. Das lockert einen Schutz des ganzen Computers, und wir haben es nicht ausprobiert; darum gibt diese Anleitung kein
Rezept dafür. Auf dem Computer, auf dem wir getestet haben, ist diese Beschränkung aus.

### Der Code, der Doktor, das Beispiel

Jetzt holst du den Code und fragst den Doktor. Der Doktor kommt zuerst, weil er ein fehlendes Teil in einer Sekunde findet,
mit seinem Namen.

```bash
git clone https://github.com/dapp-it/ironflow-ogygia.git && cd ironflow-ogygia
node box/doctor.mjs; echo "exit=$?"
```

Der Doktor verlangt kein Recht und schließt einen harmlosen Schritt. Hier endet er meist mit `exit=1`, weil seine Zeile
`the box's group` NO sagt: Dein Benutzer hat keine Kontrollgruppe, in der er Grenzen anlegen kann. systemd gibt dir eine, für
jeweils einen Befehl:

```bash
run() { systemd-run --user --scope -p Delegate=yes --quiet -- node box/delegated.mjs "$@"; }
run node box/doctor.mjs; echo "exit=$?"
```

Das braucht eine echte Anmeldung deines Benutzers (eine Arbeitsoberfläche, eine Konsole oder ssh, nicht `su`). Mach weiter,
wenn die letzte Zeile `the box can close a step here` (die Box kann hier einen Schritt schließen) und `exit=0` lautet. Eine
Zeile mit `NO` nennt, was fehlt. Eine Zeile mit `--` ist nur eine Auskunft.

Probiere dann das Beispiel aus der [README](README.md#ein-programm-in-der-box-ausführen) aus, im selben Terminal.

### Die Tests

Die Tests prüfen die Wände eine nach der anderen: Jeder tut etwas, das ein Programm in der Box nicht können darf, und prüft,
dass es scheitert. Sie zeigen es für deinen Computer.

Sie brauchten hier etwa zehn Sekunden und bis zu 350 MB Arbeitsspeicher, soweit wir gesehen haben; die von gVisor, wo du es
angibst, etwa 15 Sekunden mehr.

```bash
run env OGYGIA_TIER=2 node --test box/*.test.mjs; echo "exit=$?"
```

**Gut:** `exit=0` und `fail 0`. Einige Tests können übersprungen werden, jeder mit seinem Grund (eine Header-Datei des
Kernels, die nicht installiert ist, oder gVisor, das nicht angegeben ist).
`docs/walls.md`, Abschnitt 3, sagt, welcher Test was zeigt.

### gVisor, die stärkere Wand

Dieser Teil ist deine Wahl. Mach ihn, wenn dir die geschlossene Box allein nicht reicht: Mit gVisor spricht das Programm nicht
mehr direkt mit deinem Kernel. Das kostet Zeit und Arbeitsspeicher, und du musst das Programm eines anderen Projekts holen und
ihm vertrauen.

Ohne diesen Teil hat die Box die Wand `closed`, und ein Schritt, der `gvisor` verlangt, läuft nicht. gVisor wird von anderen
Leuten gemacht, unter der Apache License 2.0. Nichts hier lädt es für dich herunter: Es zu holen und seinen Machern zu
vertrauen, ist deine eigene Handlung.

1. Seine Macher nennen ihre Veröffentlichungen (Releases) und die Prüfsumme neben jeder auf
   [ihrer Installationsseite](https://gvisor.dev/docs/user_guide/install/), für x86_64 und für die 64-Bit-Prozessoren von ARM.
   Lade eine Veröffentlichung für deinen Prozessor herunter und prüfe sie mit `sha512sum -c`, bevor du sie entpackst. Wir
   haben `release-20261214.0` für x86_64 (`gvisor.tar.zstd`) ausgeführt und keine andere Veröffentlichung. Eine ältere legt
   ihre Dateien vielleicht anders ab, und das hat hier niemand ausprobiert.
2. Entpacke sie in einen eigenen Ordner, in den kein Schritt schreiben darf und den niemand sonst ändern kann. Du brauchst das
   Programm `runsc` und den Ordner `gvisor-bin` daneben. Führe `runsc install` nicht aus, und gib ihm kein root: Die Box
   startet es als dein Benutzer.
3. Schreibe auf, welche Dateien es sind, mit Prüfsumme und vollem Pfad, und nenne diese Liste:

```bash
cd /path/to/your/gvisor                                       # the folder that holds runsc
sha256sum "$(pwd -P)"/runsc "$(pwd -P)"/gvisor-bin/* > gvisor.sha256
export OGYGIA_GVISOR="$(pwd -P)/gvisor.sha256"
```

Zurück im Ordner dieses Repositorys:

```bash
run node box/doctor.mjs                                       # its gVisor line: ok
run env OGYGIA_TIER=2 node --test box/gvisor.test.mjs         # the tests of this wall; none skipped
```

Die Box prüft jede Datei gegen deine Liste, vor jedem Teil eines Schritts. Eine Datei, die fehlt, eine andere ist oder über
einen Link erreicht wird, hält den Schritt an, und ebenso ein Programm in `gvisor-bin`, das nicht auf der Liste steht.
Schreibe die Liste nach einer Aktualisierung von gVisor neu. Die Liste sagt, dass die Dateien die sind, die du geprüft hast,
nicht, dass sie gut sind.

Wenn die gVisor-Zeile des Doktors NO sagt, steht ihr Grund daneben. gVisor hängt sich mit `ptrace` an seine eigenen Prozesse:
Ein System, das das allen verbietet (`kernel.yama.ptrace_scope` auf 3 gesetzt), sollte es anhalten; wir haben keines
ausprobiert.

Ein Schritt hinter gVisor braucht mehr Platz als ein geschlossener: Seine Grenze für den Arbeitsspeicher umfasst auch gVisor,
hier etwa 16 MB.

### Unter Ubuntu 22.04 (jammy)

Unter Ubuntu 22.04 bleibt der Doktor an seiner Zeile `bubblewrap` stehen:

```
NO  bubblewrap       0.6.1 at /usr/bin/bwrap; the box needs 0.8.0 or newer (--disable-userns)
```

Dieser Teil bringt dich über diese Zeile hinweg. bubblewrap wird von anderen Leuten gemacht, unter seiner eigenen Lizenz.
Nichts hier lädt es für dich herunter: Es zu holen und seinen Machern zu vertrauen, ist deine eigene Handlung.

**Was von diesem Teil ausprobiert wurde.** Auf einem installierten Ubuntu 22.04 hat ein Benutzer drei Dinge gesehen: diese
NO-Zeile; dass meson libcap findet (Schritt 4); und dass `box/delegated.mjs` ohne die Einstellung von Schritt 6 mit der Meldung
stehen bleibt, die Schritt 6 zitiert, und mit `exit=1`. Schritt 6 ist dort also nötig. Dieser Benutzer hat danach dort die
Tests der Box zweimal laufen lassen (Linux 5.15, ext4), für den Commit 9a0e018, mit einem selbst gebauten bubblewrap 0.13.1,
das in `OGYGIA_PROGRAMS` genannt war, und einem Node.js 26 von nvm: jedes Mal 174 Tests. Erster Lauf: 142 bestanden, 8
fehlgeschlagen, 24 übersprungen. Zweiter Lauf: 145 bestanden, 5 fehlgeschlagen, 24 übersprungen. Die Tests, die die Box
brauchen, liefen; die Box schließt dort also Schritte ein. Die fünf, die beide Male fehlschlugen, sind in 3.0.0 repariert, und
keiner der fünf war rot, weil eine Wand versagt hätte: eine Zahl von Systemaufrufen, die die Header von Linux 5.15 nicht
erreichen, `OGYGIA_PROGRAMS`, das auf dem Weg zu einem Kindprozess verloren ging, zweimal ein `node` im Home-Ordner, den kein
Schritt sieht, und ein Link, der innerhalb eines Ticks der Uhr neu angelegt wurde und `old` hieß. Drei Tests waren nur im
ersten Lauf rot: „the example's program cannot change what it reads“, „a link the example's program leaves as its result“ und
„a step that reserves many files, each just under its limit“. Sie haben im zweiten Lauf bestanden und in fünf weiteren Läufen
von `box/example.test.mjs` und `box/room.test.mjs`. Die Ausgabe des ersten Laufs wurde nicht aufbewahrt, also ist die Ursache
nicht bekannt. Wenn du einen von ihnen rot siehst, trage bitte seine Ausgabe, deinen Kernel und dein Dateisystem in Issue #32
ein. Dort noch nicht bestätigt: das `exit=0` des Doktors und ein Lauf der Tests mit den Reparaturen. Am 2026-12-29 haben wir
die Schritte 2 und 3 in einem Container mit Ubuntu 22.04 ausgeführt, und sie ergaben `bubblewrap 0.13.1`. Mit diesem Programm
haben wir den Doktor und alle Tests der Box unter Ubuntu 24.04 (x86_64, Linux 6.8) laufen lassen: Der Doktor endete mit
`exit=0`, und von 172 Tests haben 171 bestanden, und einer wurde übersprungen. Ein Container ist kein installiertes System: Er
hat kein systemd und keine Anmeldung eines Benutzers, also liefen die Schritte 6 und 7 dort nicht. Wenn eine Zeile nicht tut,
was sie sagt, eröffne bitte ein Issue.

1. **Warum.** Das Paket `bubblewrap` von Ubuntu 22.04 hat die Version 0.6.1, und ein Update ändert das nicht: Auch seine
   Updates sind 0.6.1. Die Box braucht 0.8.0 oder neuer. Lass das bubblewrap des Systems in Ruhe: Andere Programme benutzen es
   vielleicht. Baue ein neueres in einen eigenen Ordner.

2. **Als root, einmal:** die Werkzeuge zum Bauen. Führe das in einer root-Shell aus, dann mit `exit` zurück.

```bash
apt install meson ninja-build gcc pkg-config libcap-dev xz-utils curl
```

3. **Als gewöhnlicher Benutzer:** Hole die Veröffentlichung (Release) und prüfe sie.

```bash
mkdir -p ~/src && cd ~/src
curl -fLO https://github.com/containers/bubblewrap/releases/download/v0.13.1/bubblewrap-0.13.1.tar.xz
echo "0e85c8702248b8dd64144f594147553650cdd0e4c951690345faace79c217c4d  bubblewrap-0.13.1.tar.xz" | sha256sum -c
```

Mach nur weiter, wenn die letzte Zeile `bubblewrap-0.13.1.tar.xz: OK` sagt. Die Prüfsumme ist die, die GitHub auf der Seite der
Veröffentlichung neben dieser Datei zeigt (gelesen am 2026-12-29). Baue dann das Programm in den Ordner `~/bubblewrap`:

```bash
tar xf bubblewrap-0.13.1.tar.xz && cd bubblewrap-0.13.1
meson setup _build --prefix="$HOME/bubblewrap" && meson compile -C _build && meson install -C _build
"$HOME/bubblewrap/bin/bwrap" --version        # bubblewrap 0.13.1
```

4. **Was meson ausgibt.** Auf die Zeile `Run-time dependency libcap found: YES` kommt es an. `Did not find CMake 'cmake'` und
   `Found CMake: NO` sind harmlos: CMake ist nur ein anderer Weg, nach Bibliotheken zu suchen. Im Container sagte meson auch
   `NO` zu libselinux, xsltproc und bash-completion; bubblewrap wurde ohne sie gebaut.

5. **Sag der Box, wo das neue liegt,** in jedem neuen Terminal:

```bash
export OGYGIA_PROGRAMS="$HOME/bubblewrap/bin:/usr/bin:/bin:/usr/sbin:/sbin"
```

Die Box startet ihre eigenen Programme aus diesen Ordnern und nimmt jedes aus dem ersten Ordner, der es hat. Kein Schritt darf
in einen davon schreiben können, wie die README sagt: Nenne `~/bubblewrap` oder einen Ordner, der es enthält, nie als Ausgabe
eines Schritts. Diese Kopie bekommt keine Updates von `apt`. Achte also selbst auf neue Veröffentlichungen von bubblewrap, und
baue neu, wenn eine kommt, mit ihrem eigenen Namen und ihrer Prüfsumme in Schritt 3.

6. **Als root, einmal:** Lass systemd deinem Benutzer auch die Grenzen für den Prozessor weitergeben. systemd 249, das
   Ubuntu 22.04 mitbringt, gibt den eigenen Diensten eines Benutzers nur memory und pids weiter (`Delegate=pids memory` in
   seiner `user@.service`). Die Grenzen der Box brauchen auch cpu. Ohne diesen Schritt bleibt `box/delegated.mjs` mit `exit=1`
   stehen, und seine Meldung beginnt so:

```
the group offers no cpu (cgroup.controllers: memory pids)
```

Führe das in einer root-Shell aus, dann mit `exit` zurück:

```bash
mkdir -p /etc/systemd/system/user@.service.d
printf '[Service]\nDelegate=cpu memory pids\n' > /etc/systemd/system/user@.service.d/delegate.conf
systemctl daemon-reload
```

Starte dann den Computer neu. Das ist eine Einstellung für den ganzen Computer: Jeder Benutzer darauf kann dann CPU-Grenzen
für seine eigenen Programme setzen. Um es rückgängig zu machen, als root: Lösche diese Datei, führe `systemctl daemon-reload`
aus und starte den Computer neu.

7. **Frag den Doktor,** wie die Anleitung es oben sagt: `run node box/doctor.mjs; echo "exit=$?"`. Seine Zeile `bubblewrap`
   nennt jetzt 0.13.1 in deinem Ordner.

**Wenn dein Node.js von nvm kommt.** Das Node.js von Ubuntu 22.04 ist zu alt, also hast du vielleicht ein neueres mit nvm
installiert. Es liegt in deinem Home-Ordner (`~/.nvm/versions/node/v…`). Der Doktor und die Box laufen damit wie mit jedem
anderen. Aber die Box zeigt einem Schritt keinen Home-Ordner, also sieht ein Schritt von dir, der `node` startet, es nicht. Nimm
den Ordner dieser einen Version in `runtime` auf, wie es die [README](README.md#ein-programm-in-der-box-ausführen) unter ihrem
Beispiel zeigt. Nimm nie deinen Home-Ordner oder den ganzen Ordner `.nvm` auf. Der Test der Box, der `node` in einem Schritt
startet, tut dasselbe für seinen eigenen Schritt. Ein Test wird dort ausgelassen: der, der `node` durch `box/example.mjs`
ausführt, das so bleibt, wie die README es zeigt. Sein Grund ist „no node lies in the folders box/example.mjs shows a step“.

Um dein bubblewrap wieder zu entfernen, lösche `~/bubblewrap` und das, was Schritt 3 in `~/src` hinterlassen hat, und setze
`OGYGIA_PROGRAMS` nicht mehr.

### Wieder entfernen

Die Box installiert selbst nichts. Sie zu entfernen heißt also, bis zu drei Ordner zu löschen.

Lösche den Ordner von gVisor, wenn du es geholt hast, den Ordner des Repositorys und `~/.local/state/ogygia/`, wo die Box
notiert, wie viel Speicherplatz ihre laufenden Schritte beanspruchen.
Als root: `apt remove bubblewrap`, wenn nichts anderes es benutzt.

## Auf einem Raspberry Pi 2: ein Entwurf, den noch niemand ausprobiert hat

Ein Raspberry Pi ist ein kleiner, billiger Computer mit einer anderen Art von Prozessor (ARM). Dieser Teil ist für alle, die
die Box als Erste auf einem ausprobieren wollen. Er ist ein Plan, kein erprobter Weg: Lies jede Zeile, bevor du sie tippst.

Diese sechs Teile wurden nach Dokumenten und nach dem Lauf auf x86_64 geschrieben. Der erste Lauf auf einem Pi wird der erste
auf irgendeinem ARM-Computer sein.

### 1. Welcher Pi 2, welches System

```bash
cat /proc/device-tree/model; echo     # Raspberry Pi 2 Model B Rev 1.1, or Rev 1.2
uname -m                              # armv7l: a 32-bit kernel; aarch64: a 64-bit kernel
dpkg --print-architecture             # armhf: 32-bit programs; arm64: 64-bit programs
```

| Pi 2 | Chip | Raspberry Pi OS | Was die Box verwendet |
|---|---|---|---|
| v1.1 | BCM2836, Cortex-A7, nur 32-Bit | 32-Bit (armhf) | ihre Liste der Aufrufe für 32-Bit-arm (EABI) |
| v1.2 | BCM2837, Cortex-A53, kann 64-Bit ausführen | 32-Bit (armhf) oder 64-Bit (arm64) | 32-Bit-Programme: die arm-Liste, auch auf einem 64-Bit-Kernel; 64-Bit-Programme: die arm64-Liste |

Ob Raspberry Pi OS 64-Bit den Pi 2 v1.2 unterstützt, wurde hier nicht geprüft; die Tabelle sagt, was die Box auf jedem tut.
Der Doktor (Teil 4) nennt den Prozessor, den er findet, und die Liste, die er nimmt. Die Box kennt drei Prozessoren: x86_64,
arm64 und 32-Bit-arm. Auf jedem anderen lehnt sie jeden geschlossenen Schritt ab, und der Doktor sagt das.

### 2. Die Schritte als root (einmal, von Hand)

Führe diese in einer root-Shell aus, dann mit `exit` zurück.

```bash
apt update
apt install bubblewrap util-linux python3     # bwrap, prlimit, flock; python3 is usually there already
bwrap --version                               # 0.8.0 or newer: the box needs --disable-userns
adduser sandboxworker                         # the one user that runs the box; in no extra group
```

Das Änderungsprotokoll von Debian zu bubblewrap lädt 0.8.0-2 für „the Debian 12 release lifetime“ (die Lebenszeit der
Veröffentlichung Debian 12) hoch, mit seinem neuen `--disable-userns`; welche Version Raspberry Pi OS mitbringt, wurde hier
nicht geprüft. Eine ältere kann keinen Schritt schließen, und der Doktor sagt das.

**Nur wenn die Zeile `cgroup v2` des Doktors sagt, dass der Baum keinen Arbeitsspeicher anbietet** (sie sagt auch, wenn die
Befehlszeile des Kernels den Arbeitsspeicher mit `cgroup_disable=memory` abschaltet; ob deine das tut, wurde hier nicht
geprüft): Hänge ` cgroup_enable=memory` an das Ende der einen Zeile von `/boot/firmware/cmdline.txt` (ältere Systeme:
`/boot/cmdline.txt`), lass es eine Zeile bleiben und starte neu. Wenn die Zeile nach dem Neustart immer noch keinen
Arbeitsspeicher meldet, eröffne ein Issue mit der Ausgabe des Doktors und mit `cat /proc/cmdline`. Diese Anleitung ändert
sonst nichts: kein sysctl, kein AppArmor-Profil, keine Gruppe.

**Nur wenn die Zeile `swap` des Doktors NO sagt.** Die Box gibt jedem Schritt keinen Swap (Auslagerungsspeicher), über
`memory.swap.max` seiner Gruppe. Ein Kernel ohne Swap-Zählung hat keine solche Datei; dort hält `memory.max` allein einen
Schritt nur, solange kein Swap aktiv ist. Bei aktivem Swap lehnt die Box darum jeden Schritt ab, und die Zeile sagt, warum.
Einer von zwei Auswegen:

- Schalte Swap ab. `swapoff -a` schaltet jeden Swap ab, den `/proc/swaps` auflistet, bis zum nächsten Start (`swapon(8)` von
  util-linux); `swapon --show` listet dann keinen auf. Raspberry Pi OS legt seine Swap-Datei mit dem Dienst `dphys-swapfile`
  an, der sie beim Start wieder einschaltet: `dphys-swapfile swapoff` und `systemctl disable dphys-swapfile` sollten sie
  ausgeschaltet halten (hier nicht geprüft: Weder der Dienst noch seine Befehle wurden auf einem Pi ausgeführt).
- Starte einen Kernel mit Swap-Zählung: Dann hat die Gruppe jedes Schritts `memory.swap.max`, und die Zeile des Doktors sagt
  `the kernel bounds a step's swap`. Ob der Kernel des Raspberry Pi Swap zählt und wie man es einschaltet, wenn er es nicht
  tut, wurde hier nicht geprüft.

Ohne aktiven Swap und ohne `memory.swap.max` sagt die Zeile `ok` und `memory.max alone holds a step`.

Um alles rückgängig zu machen: `deluser --remove-home sandboxworker`, nimm `cgroup_enable=memory` wieder aus `cmdline.txt`
heraus, und `apt remove bubblewrap`, wenn nichts anderes es benutzt; `systemctl enable dphys-swapfile` und
`dphys-swapfile swapon`, wenn du Swap abgeschaltet hast.

### 3. Node.js und der Code (als `sandboxworker`)

Melde dich als `sandboxworker` über ssh oder an der Konsole an. Nicht mit `su`: `su` startet kein systemd des Benutzers, und
Teil 4 braucht es, um der Box eine eigene Kontrollgruppe (cgroup) zu geben.

**Node.js 18.15.0 oder neuer.** Das ist das älteste node, auf dem der Code der Box laufen kann (`fs.statfsSync`, die neueste
der eigenen Funktionen von node, die er aufruft); GitHub führt unsere Tests auf node 24 und auf 18.15.0 aus, und ein Benutzer
ließ sie auf 26 laufen (der Teil für Ubuntu 22.04 sagt, mit welchem Ergebnis). Node.js 18 bekommt von seinen Herstellern keine
Sicherheitskorrekturen mehr (seit 2025-04-30), wir empfehlen also eine Version, die sie bekommt. Welche, hängt von deinen
Programmen ab (`dpkg --print-architecture` weiter oben sagt, welche du hast):

- 32-Bit-Programme (armhf, die Fassung `linux-armv7l`): Nimm 22. nodejs.org hat keine Fassung `linux-armv7l` von 24 und keine
  von 26. Sein neuestes 22 hat eine, und Node.js 22 bekommt Korrekturen bis 2027-04-30.
- 64-Bit-Programme (arm64, die Fassung `linux-arm64`): Nimm 24. Es bekommt Korrekturen bis 2028-04-30.

Wir haben am 2026-12-29 auf nodejs.org nachgesehen; die neuesten Veröffentlichungen waren da 22.24.0, 24.24.0 und 26.15.1. Auf
Node.js 22 liefen unsere Tests einmal, auf x86_64 und nicht auf einem Raspberry Pi: am 2026-12-29, für den Commit 061bc77, mit
22.24.0 (die fertige Fassung von nodejs.org, gegen die Datei `SHASUMS256.txt` dieser Veröffentlichung geprüft), mit
`OGYGIA_TIER=2` und mit angegebenem gVisor. Der Doktor endete mit 0, und von 188 Tests haben 186 bestanden, keiner schlug
fehl, und 2 wurden übersprungen (der Test des Beispiels für node, weil dieses node in einem Ordner lag, den das Beispiel
keinem Schritt zeigt, und der Test, der die Header-Datei von 32-Bit-arm braucht). GitHub führt die Tests nicht auf 22 aus.

`node --version` sagt, welches du hast. Zwei Wege, eines zu bekommen, beide werden geprüft, bevor sie laufen; leite nie ein
heruntergeladenes Skript in eine Shell:

- Das eigene Paket von Raspberry Pi OS, von seinem Archiv signiert: als root `apt install nodejs`. Welche Version es
  mitbringt, wurde hier nicht geprüft: Wenn `node --version` weniger als 18.15.0 sagt, nimm den zweiten Weg.
- Die eigene fertige Fassung von Node.js für deinen Prozessor (`linux-armv7l` für 32-Bit-Programme, `linux-arm64` für
  64-Bit-Programme) von nodejs.org, mit der Datei `SHASUMS256.txt` dieser Veröffentlichung:
  `sha256sum -c --ignore-missing SHASUMS256.txt` muss `OK` sagen, bevor du sie in deinen persönlichen Ordner entpackst und
  ihr `bin/` an die erste Stelle deines `PATH` setzt. Für 32-Bit-arm ist das eine Veröffentlichung von 22: Am 2026-12-29
  hatte keine Veröffentlichung von 24 oder 26 eine Fassung `linux-armv7l`, und jede von 22 hatte eine. Der Ordner zum
  Herunterladen einer Veröffentlichung listet die Fassungen auf, die sie hat.

**Der Code:** ein Klon, `git clone https://github.com/dapp-it/ironflow-ogygia.git` (als root `apt install git`, wenn es
fehlt). Noch ist keine Veröffentlichung (Release) erschienen. Sobald es eine gibt, tun es auch ihr
`ironflow-ogygia-<version>.tar.gz` und `SHA256SUMS` von der Seite „Releases“ des Repositorys:

```bash
sha256sum -c SHA256SUMS                       # ironflow-ogygia-<version>.tar.gz: OK
tar -tzf ironflow-ogygia-*.tar.gz | head      # ironflow-ogygia-<version>/... only
tar -xzf ironflow-ogygia-*.tar.gz && cd ironflow-ogygia-*/
```

Jeder Befehl weiter unten wird im Ordner des Codes getippt (nach einem Klon: `cd ironflow-ogygia`).

**Der Speicherplatz.** Die Box beendet jeden Schritt, solange dort, wo sie ihre temporären Ordner anlegt, weniger als ihre
Untergrenze frei ist (`box/room.mjs`). Die Untergrenze ist 5 GB, wenn du keine andere in `OGYGIA_LEAVE_FREE` angibst, in
Bytes, mindestens 1073741824 (1 GiB; ein Schritt kann seinen ganzen eigenen Speicherplatz vollschreiben, und für einen
Augenblick mehr, bevor die Box nachgesehen hat: walls.md, Abschnitt 1, sagt, warum). Bei einem Wert, der keine solche Zahl
ist, wird jeder Schritt abgelehnt, mit Namen; ein Schritt, dessen eigener Speicherplatz mehr als die Hälfte der Untergrenze
ist, wird auch abgelehnt, und ebenso einer, dessen Speicherplatz zusammen mit dem Speicherplatz der Schritte, die jede Box
dieses Benutzers auf diesem Computer in diesem Augenblick ausführt (zwei Arbeiter auf einem Pi zählen den des anderen mit),
mehr als die Hälfte der kleinsten ihrer Untergrenzen ist, da jeder von ihnen seinen ganzen eigenen auf einmal vollschreiben
kann. Die Boxen halten diese Ansprüche in `~/.local/state/ogygia/` (oder `$XDG_STATE_HOME/ogygia/`) fest, einem Ordner, den
nur dieser Benutzer öffnen darf, unter einer Sperre von `flock`; eine Box, die beendet ist, lässt dort nichts zurück, das
zählt. Die Zeile `disk` aus Teil 4 gibt den freien Speicherplatz im Vergleich zur Untergrenze aus.

Auf einer kleinen SD-Karte gibst du an, was dein System behalten soll, für die ganze Sitzung; das Mindeste, das die Box
annimmt:

```bash
export OGYGIA_LEAVE_FREE=1073741824           # bytes; 1 GiB is the least, your system may need more
```

Wie groß die Untergrenze für deine Schritte sein muss: Zähle das `diskMb` aller Schritte zusammen, die gleichzeitig laufen, in
jeder Box dieses Benutzers auf diesem Computer. Diese Summe darf höchstens die Hälfte der Untergrenze sein. Die Untergrenze
ist also mindestens das Doppelte dieser Summe, in Bytes (1 MB sind 1048576 Bytes):

- 1073741824 (1 GiB): Schritte mit zusammen 512 MB, zum Beispiel einer mit 500 MB oder zwei mit 256 MB. Ein zweiter Schritt
  mit 500 MB neben dem ersten wird abgelehnt.
- 2147483648 (2 GiB): Schritte mit zusammen 1024 MB, zum Beispiel zwei mit 500 MB.

Das Beispiel der README (`diskMb: 50`) passt unter 1 GiB. Ein Schritt, der nicht passt, wird abgelehnt, bevor er startet, und
die Ablehnung nennt die Untergrenze und die Summe. Mit der Untergrenze von 1 GiB bestehen die Tests der Box auf unserem
x86_64-Computer.

Wenn `/tmp` ein kleines tmpfs ist (die Zeile `disk` sagt es), gib auch einen Ordner auf der SD-Karte an; ein Pfad über einen
Link ist in Ordnung, die Box legt ihre Ordner dort an, wo sie wirklich liegen: `mkdir -p ~/tmp && export TMPDIR=~/tmp`.

### 4. Der Doktor

```bash
node box/doctor.mjs; echo "exit=$?"
```

So ausgeführt, beurteilt er `/sys/fs/cgroup`, in das ein gewöhnlicher Benutzer nicht schreiben darf: Seine Zeile
`the box's group` sagt NO und nennt den Ausweg, und der ist dieser. systemd gibt dem Scope eine eigene Gruppe, und
`box/delegated.mjs` zieht in ein Blatt davon, gibt memory, pids und cpu an die Kinder der Gruppe weiter und nennt der Box die
Gruppe (`OGYGIA_CGROUP`):

```bash
run() { systemd-run --user --scope -p Delegate=yes --quiet -- node box/delegated.mjs "$@"; }
run node box/doctor.mjs; echo "exit=$?"
```

**Grün:** Jede Zeile beginnt mit `ok` oder `--`; die letzte Zeile ist `the box can close a step here`; `exit=0`. Eine Zeile
mit `--` wird nur gesagt und entscheidet nichts (AppArmor, Landlock, `/dev/kvm`, der Arbeitsspeicher). Eine Zeile mit `NO`
nennt, was fehlt und woher es kommt; die Box kann keinen Schritt schließen, bis es da ist.

### 5. Die Tests

Auf unserem x86_64-Computer brauchten sie bis zu 350 MB Arbeitsspeicher, soweit wir gesehen haben; ein Pi 2 hat 1 GB, und
niemand hat es dort ausprobiert. Schließe, was sonst läuft, und nimm einen Pi, auf dem nichts ist, das du brauchst: Wenn der
Arbeitsspeicher ausgeht, beendet das System ein Programm.

In derselben Sitzung (das `run` aus Teil 4, und `TMPDIR` und `OGYGIA_LEAVE_FREE`, wenn du sie gesetzt hast). `OGYGIA_TIER=2`
führt jeden Test der eigentlichen Box aus: Ein Teil, das fehlt, macht sie hier rot, nie übersprungen.

```bash
run env OGYGIA_TIER=2 node --test --test-reporter=tap box/*.test.mjs > tests.tap; echo "exit=$?"
grep -E '^# (tests|pass|fail|skipped) ' tests.tap
grep -hoE '# SKIP .*' tests.tap | sort | uniq -c
```

**Gut:** `exit=0`, `# fail 0`, und jeder übersprungene Test nennt seinen Grund. Übersprungene Tests, mit denen auf einem Pi
zu rechnen ist: `gVisor: no runtime of it is declared here`, `x86_64's doors; this processor is arm` (oder `arm64`), und die
Tests der Aufrufe, deren Header-Datei des Kernels nicht installiert ist (`no source of ...`, `the header of 32-bit arm ...`;
als root sollte `apt install linux-libc-dev` die Header-Datei für den eigenen Prozessor deines Systems einrichten, und der
Test dagegen läuft dann; auf einem Pi nicht geprüft).

### 6. Was du zurückschicken sollst

```bash
{ cat /proc/device-tree/model; echo; uname -mr; dpkg --print-architecture; grep -E '^(PRETTY_NAME|VERSION_CODENAME)=' /etc/os-release
  node --version; bwrap --version; free -m | head -2; df -h "${TMPDIR:-/tmp}" | tail -1; cat /proc/swaps
  echo "OGYGIA_LEAVE_FREE=${OGYGIA_LEAVE_FREE-unset}"; } > pi.txt
run node box/doctor.mjs >> pi.txt; echo "doctor exit=$?" >> pi.txt
grep -E '^# (tests|pass|fail|skipped) ' tests.tap >> pi.txt
grep -hoE '# SKIP .*' tests.tap | sort | uniq -c >> pi.txt
grep -h -A 30 '^not ok' tests.tap >> pi.txt     # nothing when no test failed
```

Lies `pi.txt` und eröffne dann damit ein Issue in diesem Repository. Ein Issue ist öffentlich. Die Datei enthält Modell,
Kernel, System, Versionen, Arbeitsspeicher, Swap und Speicherplatz des Pi, die Untergrenze, die du angegeben hast, die Zeilen
des Doktors, die Zahlen und jeden fehlgeschlagenen Test, der Ordner des Pi nennen kann. Wenn du einen Weg aus der Box gefunden
hast, eröffne kein Issue: Melde ihn so, wie [SECURITY.md](SECURITY.md) es sagt.

### Was nur der Lauf auf dem Pi beweisen kann

- ob die Liste der Aufrufe jedes Prozessors auf einem echten ARM-Kernel hält: Die Zahlen wurden aus lokalen Quellen genommen
  (den Tabellen von Go und Header-Dateien des Kernels) und mit einem Filter-Interpreter auf x86_64 geprüft, nie von einem
  ARM-Kernel;
- ob seccomp auf dem Kernel des Raspberry Pi `kill_process`, `errno` und `allow` anbietet, und ob bubblewrap dort den Filter
  lädt;
- ob der Controller für den Arbeitsspeicher `cgroup_enable=memory` braucht, und ob dieser Kernel `memory.swap.max` hat, das
  die Box für jeden Schritt auf 0 setzt (die Zeile `swap` des Doktors sagt, welcher ihrer drei Fälle gilt);
- ob die Benutzer-Instanz von systemd dort memory, pids und cpu an `systemd-run --user --scope -p Delegate=yes` weitergibt;
- ob die Tests, mehrere Dateien davon zugleich, in 1 GB passen;
- welche Versionen von Node.js und bubblewrap Raspberry Pi OS mitbringt.
