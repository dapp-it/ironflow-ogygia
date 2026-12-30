# ironflow-ogygia

**English:** [../../README.md](../../README.md)

Die Ogygia Sandbox führt unter Linux ein Programm aus, dem du nicht vertraust, ohne ihm den Rest deines Computers zu geben:
ein Werkzeug aus dem Internet, ein Paket, Code, den ein Modell geschrieben hat. Das Programm bekommt die Dateien, die du
nennst, einen Ordner zum Schreiben, kein Netzwerk und Grenzen für Arbeitsspeicher, Prozessoren, Prozesse, Speicherplatz und
die Wörter, die es ausgibt.

## In einfachen Worten

### Was ist Ogygia?

Ogygia ist eine geschlossene Box für Programme. Du legst ein Programm in die Box und sagst drei Dinge:

- welche Dateien es lesen darf,
- in welchen einen Ordner es schreiben darf,
- wie viel vom Computer es benutzen darf: Arbeitsspeicher, Prozessoren, Speicherplatz und Zeit.

Das Programm läuft in der Box. Wenn es endet, holst du seine Ergebnisse aus diesem Ordner. Es hat kein Internet, es sieht
deine anderen Dateien nicht, und es wird beendet, wenn es mehr nimmt, als du erlaubt hast.

Denk an einen Gast, der in einem Raum deines Hauses arbeitet. Er bekommt die Papiere, die du auf den Tisch legst, und ein
Heft zum Schreiben. Die Tür zu den anderen Räumen ist abgeschlossen, der Raum hat kein Telefon, und wenn die vereinbarte
Zeit um ist, muss er gehen. Ogygia ist dieser Raum, für ein Programm.

### Wann brauchst du Ogygia?

Wenn du ein Programm ausführen willst, das du nicht geschrieben hast und nicht Zeile für Zeile prüfen kannst:

- ein Werkzeug, das du im Internet gefunden hast,
- ein Paket, das jemand veröffentlicht hat,
- Code, den ein KI-Modell für dich geschrieben hat,
- ein Programm, das dir ein Fremder geschickt hat.

Die meisten solchen Programme sind harmlos. Manche haben Fehler, und einige wenige sind gemacht, um Schaden anzurichten. Am
Namen kannst du nicht erkennen, welche es sind.

Für ein Programm, dem du vertraust, brauchst du Ogygia nicht. Ogygia ist auch das falsche Werkzeug für ein Programm, das das
Internet oder ein Fenster auf dem Bildschirm braucht: Die Box hat keins von beiden.

### Warum ist Ogygia so gebaut?

- **Ein Programm tut, was sein Code sagt, nicht, was sein Name verspricht.** Auf die übliche Art gestartet, darf es alles,
  was du darfst: deine Fotos, deine Passwörter und deine Schlüssel lesen und sie wegschicken. Deshalb gibt ihm die Box nur
  die Dateien, die du genannt hast, und kein Netzwerk.
- **Ein Programm kann einen Computer aufbrauchen.** Es kann den Arbeitsspeicher oder den Speicherplatz füllen, bis nichts
  anderes mehr geht. Deshalb setzt die Box Grenzen und beendet ein Programm, das über sie hinausgeht.
- **Eine Vermutung kann falsch sein.** Wo die Box nicht wissen kann, ob sie hält, startet sie das Programm nicht und sagt,
  warum. Ein Programm, das nicht gelaufen ist, hat keinen Schaden angerichtet.
- **Du sollst uns nicht glauben müssen.** Was die Box halten soll, steht neben dem Test, der es zeigt, und du kannst diese
  Tests auf deinem eigenen Computer ausführen. Die Texte sagen auch, was kein Test zeigt.
- **Keine Box ist vollkommen.** Der Abschnitt [Wovor Ogygia nicht schützt](#wovor-ogygia-nicht-schützt) nennt, wo diese
  endet, damit du entscheiden kannst, ob sie für das reicht, was du tun willst.

Wörter wie Kernel, Systemaufruf und Kontrollgruppe sind in [words.md](words.md) erklärt.

## Die zwei Wände

Eine Wand ist das, was zwischen dem Programm und deinem Computer steht.

Zwei Wände sind gebaut. `closed` ist eine Box aus bubblewrap, Kontrollgruppen und einem eigenen Filter für Systemaufrufe.
`gvisor` ist dieselbe Box, in der [gVisor](https://gvisor.dev) läuft, sodass das Programm mit dem Kernel von gVisor spricht
statt mit deinem. gVisor ist die Arbeit anderer Leute und kein Teil dieses Repositorys: Du holst es selbst
([INSTALL.md](INSTALL.md#gvisor-die-stärkere-wand)). [walls.md](walls.md) sagt, was sie halten soll, wo sie endet, welcher
Test in diesem Repository es zeigt und was hier kein Test zeigt. Du kannst diese Tests selbst ausführen. Noch kein
unabhängiger Experte hat die Box getestet. Nichts
hier ist auf ARM gelaufen, also auch nicht auf einem Raspberry Pi.

Ein grüner Testlauf auf GitHub bedeutet nicht immer, dass eine Wand getestet wurde: Wo der Computer von GitHub die Box nicht
bauen kann, werden die Tests weggelassen, die sie brauchen. Die Zusammenfassung des Laufs sagt, welcher Fall es war. Dein
eigener Computer ist der Ort, um sie zu testen (unten).

## Wovor Ogygia nicht schützt

Warum diese Liste hier steht: Eine Box, die behauptet, alles aufzuhalten, würde nicht die Wahrheit sagen. Jeder Punkt nennt
eine Sache, die diese Box nicht aufhält, und was daraus für dich folgt.

- **Ein Loch im Linux-Kernel.** Hinter `closed` läuft das Programm auf deinem Kernel; der Filter lehnt Aufrufe ab, die es
  nicht braucht, und die übrigen bleiben offen. Hinter `gvisor` bräuchte es ein Loch in gVisor und dann eins in deinem
  Kernel. Eine kleine virtuelle Maschine ist nicht gebaut.
- **Eine Schwäche des Prozessors.** Keine der beiden Wände schließt das.
- **Was du ihm selbst gibst.** Es kann jede Datei in den Ordnern lesen, die du es lesen lässt. Wenn in einem davon ein
  Dienst an einem Socket lauscht, zum Beispiel der von Docker, kann das Programm mit diesem Dienst sprechen, ob mit Netzwerk
  oder ohne.
- **Was es schreibt.** Die Dateien, die es hinterlässt, sind Dateien eines Fremden: Sieh hin, bevor du eine ausführst oder
  öffnest. Eine davon kann ein Link auf irgendeine Datei deines Computers sein oder eine Pipe, die nie antwortet: `cat`
  darauf würde diese Datei auf den Bildschirm schreiben oder für immer warten. Die Box nennt diese im Ergebnis des Schritts
  und entfernt sie nicht; `box/result.mjs` liest ein Ergebnis ohne sie.
- **Ein Blick auf den Computer.** Es sieht den Pfad seines eigenen Ordners und auf welcher Art von Prozessor es läuft.
  Hinter `closed` liest es außerdem den Namen des Computers, die Version des Kernels, den Arbeitsspeicher und die Auslastung
  des Computers, wie lange er schon läuft, und eine Zahl, die gleich bleibt, bis der Computer neu startet. So lassen sich
  zwei Schritte als Schritte auf demselben Computer erkennen, und ein Schritt kann beobachten, wie beschäftigt der Computer
  ist. `/proc/stat` verrät außerdem, wann der Computer gestartet ist und wie viele Prozesse er seitdem gestartet hat, und die
  Einstellungen des Kernels unter `/proc/sys` bleiben als Ganzes lesbar, lassen sich aber nicht ändern. Was `/proc` sonst über den ganzen Computer
  verrät, ist abgedeckt.
- **Mehr als sein Speicherplatz, für einen Moment.** Keine Grenze des Kernels zählt hier einen Ordner, deshalb rechnet die
  Box von außen zusammen, was ein Schritt geschrieben hat. Bis sie es bemerkt und nachgesehen hat, kann der Schritt mehr
  halten als sein `diskMb`. Die Grenze für den Speicherplatz ist keine feste Grenze: Wenn du eine brauchst, gib den Ausgaben
  des Schritts eine eigene Platte oder ein eigenes Kontingent (Quota).
- **Eine Datei, die es entfernt hat und noch offen hält, oder eine, die nie einen Namen hatte.** Keine von beiden wird auf
  seine Grenze für den Speicherplatz angerechnet (`O_TMPFILE` legt eine Datei ohne Namen an).
- **Zwei Kopien der Box, die an denselben Ordnern arbeiten.** Die eine sieht nicht, was die andere ändert.

[walls.md](walls.md), Abschnitt 1, sagt mehr zu jedem Punkt.

## Ein Programm in der Box ausführen

Was folgt, ist das kleinste vollständige Beispiel: ein Programm, ein Ordner zum Lesen, ein Ordner zum Schreiben. Es ist eine
echte Datei dieses Repositorys, und ein Test führt sie aus, sodass diese Seite nichts zeigen kann, was der Code nicht tut.

Das ist `box/example.mjs`, vollständig:

```js
// node box/example.mjs FOLDER COMMAND... - one command in the closed box: of your files it reads FOLDER/in/ and writes FOLDER/out/ only.
import { existsSync } from "node:fs";
import { runEntry } from "./box.mjs";

const [folder, ...command] = process.argv.slice(2);
const wrong = !command.length ? "usage: node box/example.mjs FOLDER COMMAND..." : existsSync(folder) ? null : `${folder}: no such folder`;
if (wrong) { console.error(wrong); process.exit(1); }
const run = runEntry(null, ["PATH"], [], { home: folder, runtime: ["/usr", "/bin", "/sbin", "/lib", "/lib64"] });
const result = await run({
  run: command,
  reads: ["in/"],
  outputs: ["out/"],
  limits: { memoryMb: 256, cpus: 1, processes: 32, diskMb: 50, printKb: 64 },
  wall: { room: "closed", lighterBecause: "gVisor, the stronger wall, is not installed here" },
}, { timeoutMs: 10_000 });
console.dir(result, { depth: 3 });   // code, or why it did not run (refused) or was ended (over, timedOut); notPlain: links and pipes it left
process.exitCode = result.refused || result.over ? 1 : result.code ?? 1;
```

Auf einem Computer, der so eingerichtet ist, wie [INSTALL.md](INSTALL.md) es sagt, im Ordner dieses Repositorys, als
gewöhnlicher Benutzer:

```bash
# systemd hands your user a control group of its own, and the box makes each step's limits in it
run() { systemd-run --user --scope -p Delegate=yes --quiet -- node box/delegated.mjs "$@"; }
```

```bash
mkdir -p try/in && echo "one two three" > try/in/words
run node box/example.mjs try sh -c 'wc -w < in/words > out/count'
node box/result.mjs try/out count                # 3
run node box/example.mjs try cat /etc/passwd     # No such file or directory: the program does not see it
```

`reads`, `outputs` und `limits` sind die Angaben: Was nicht darin steht, bekommt das Programm nicht. Es liest außerdem die
eigenen Programme und Bibliotheken des Systems (`runtime`); `/etc` gehört nicht dazu, füge es also hinzu, wenn dein Programm
es braucht. Ein Test tippt diese Befehle und vergleicht diese Seite mit der Datei (`box/example.test.mjs`).

Ein mit nvm installiertes Node.js liegt in deinem Home-Ordner (`~/.nvm/versions/node/v…/bin/node`). Die Box zeigt einem Schritt
keinen Home-Ordner, also sieht ein Schritt, der `node` startet, es nicht: `execvp node: No such file or directory`. Damit ein
Schritt dieses node ausführen kann, nimm den Ordner dieser einen Version in `runtime` auf. Nimm nie deinen Home-Ordner oder den
ganzen Ordner `.nvm` auf.

```js
const ownNode = dirname(dirname(realpathSync(process.execPath)));   // ~/.nvm/versions/node/v26.1.0; node:path, node:fs
const run = runEntry(null, ["PATH"], [], { home: folder, runtime: ["/usr", "/bin", "/sbin", "/lib", "/lib64", ownNode] });
```

Der Schritt kann alles in diesem Ordner lesen, auch die Pakete, die du für diese Version mit `npm install -g` installiert hast.
Der Schritt kann dort nicht schreiben und sieht sonst nichts von deinem Home-Ordner.

Lies, was ein Schritt hinterlassen hat, mit `node box/result.mjs FOLDER NAME` oder mit `readResult` aus dieser Datei, und
nicht mit `cat`. Es nimmt nur eine einfache Datei, folgt in keinem Teil des Namens einem Link, wartet nie und liest
höchstens 1 MB, wenn du keine andere Größe nennst. Das Ergebnis des Schritts sagt unter `notPlain`, was er in seinen
Ausgaben hinterlassen hat, das weder eine einfache Datei noch ein Ordner ist: wie viele es sind (`count`) und bis zu 32
davon mit Namen, jedes mit seiner Art und, bei einem Link, wohin er zeigt. Die, die dieser Schritt hinzugefügt hat, kommen
zuerst; die, die schon vor ihm da waren, sind mit `old` markiert. `more` sagt, wie viele Namen weggelassen sind, und
`unfinished` steht da, wenn der Blick nicht bis zum Ende kam. Ein Link kann ein ehrlicher sein, wie in einem git-Repository,
deshalb wird der Schritt dafür nicht abgelehnt.

Das erste Argument von `runEntry` ist der Beleg-Ordner, und das Beispiel nennt keinen (`null`). Der Beleg-Ordner ist ein
Ordner von dir für das, was Schritte hinterlassen: Wo du einen nennst, zeigt `{evidence}/` in `reads` und `outputs` hinein,
und der Schritt findet seinen Pfad in der Variablen `OGYGIA_OUT`.

Das dritte Argument von `runEntry` (im Beispiel `[]`) ist eine Liste von Pfaden, die kein Schritt sehen darf, was immer er
angibt: zum Beispiel ein Schlüssel neben dem Code, den er liest. Jeder Pfad ist absolut. Ein Ordner wird mit einem leeren Ordner
abgedeckt, eine Datei mit einer leeren Datei, und zwar dort, wo sie wirklich liegen: Ein Pfad, den du über einen Link nennst,
wird dort abgedeckt, wohin der Link führt. Der Schritt kann das Abgedeckte weder lesen noch ändern noch wegbewegen. Ein Pfad,
den es beim Start des Schritts nicht gibt, wird nicht abgedeckt, und ein zweiter Name derselben Datei (ein Hardlink) auch nicht.

Ein Schritt nennt seine Wand. Einer, der keine nennt, verlangt die stärkste, `gvisor`. Wo gVisor nicht angegeben ist oder
eine seiner Dateien nicht die ist, die du angegeben hast, läuft dieser Schritt nicht und sagt, warum; keine leichtere Wand
tritt an ihre Stelle. Deshalb nennt das Beispiel `closed` und gibt einen Grund an. Ist gVisor angegeben, nimm die Zeile
`wall` heraus, und derselbe Schritt läuft hinter gVisor.

## Was die Box tut

Die Box tut vier Dinge, und jedes hat seinen Grund.

- **Sie schließt.** Warum: Was ein Programm nicht erreichen kann, kann es nicht lesen, ändern oder wegschicken. Kein
  Netzwerk außer einem leeren eigenen Loopback; seine eigene Sicht auf Prozesse, IPC, den Namen des Computers und
  Kontrollgruppen; kein Sonderrecht (capability), kein neuer Benutzer-Namensraum; ein nur lesbares Wurzelverzeichnis, das
  nur die Laufzeitumgebung und die angegebenen Lesepfade enthält; beschreibbar sind nur die angegebenen Ausgaben, ein
  eigener temporärer Ordner, der danach entfernt wird, und 64 MB gemeinsam genutzter Arbeitsspeicher (`/dev/shm`), die auf
  seine Grenze für den Arbeitsspeicher angerechnet werden und weg sind, wenn er endet. Sein `/dev` ist sein eigenes und nur
  lesbar. Von `/proc` hat es seine eigenen Prozesse und eine kurze Liste, die
  Programme brauchen; jeder andere Eintrag ist abgedeckt und gibt nichts her. Wenn der Schritt endet, sind seine Programme
  weg.
- **Sie begrenzt.** Warum: Damit ein Programm nicht den Computer für alle anderen aufbrauchen kann. Eine Kontrollgruppe für
  Arbeitsspeicher, Prozessoren und Prozesse; die Größe jeder Datei, vom Kernel durchgesetzt; die Wörter, die es ausgibt; und
  die Summe dessen, was es schreibt. Diese Summe wird von außen genommen, von einem Wächter in einem eigenen Thread des
  Schritts: Er liest alle 25 ms den freien Speicherplatz und rechnet viermal in der Sekunde die Dateien des Schritts
  zusammen, und sofort, wenn der freie Speicherplatz gefallen ist. Ein Schritt, der über seinem Speicherplatz liegt, wird
  beendet. Die Grenze für den Speicherplatz ist also keine feste Grenze: Ein Schritt hält sein `diskMb` plus das, was der
  Computer aufnimmt, bis ein Blick fertig ist, und eine schnellere Platte nimmt mehr auf ([walls.md](walls.md), Abschnitt
  1). Wenn ein Schritt wegen seines Speicherplatzes beendet wird oder weil der Speicherplatz des Computers knapp wurde,
  entfernt die Box von dem, was dieser Schritt hinzugefügt hat, so viel, bis weniger als die Hälfte seiner Grenze übrig ist:
  die größten Dateien zuerst, dann Ordner. Eine Datei, die vor dem Schritt da war, wird nie entfernt und nie gekürzt, welchen
  Namen sie jetzt auch hat: Die Box erkennt sie an der Datei selbst, nicht an ihrem Pfad. Eine neue Datei unter einem alten
  Namen gehört dem Schritt und zählt ganz. Was der Schritt einer Datei hinzugefügt hat, die vorher da war, bleibt, und das
  Ergebnis sagt, wie viel; es sagt auch, was nicht entfernt werden konnte.
- **Sie filtert Systemaufrufe.** Warum: Ein Programm bekommt alles vom Kernel, indem es danach fragt, und eine Frage, die
  abgelehnt wird, kann nicht missbraucht werden. Aufrufe, um ein anderes Programm zu steuern, die Sicht auf die Dateien zu
  ändern, an die Schlüssel, die Module und die Uhr des Kernels zu kommen, und große Türen wie `bpf` und `io_uring` werden
  mit "not permitted" (nicht erlaubt) abgelehnt, und der Schritt läuft weiter. Speicherplatz kann nicht genommen werden,
  ohne geschrieben zu werden: `fallocate` antwortet "not supported" (nicht unterstützt), wie auf einem Dateisystem, das es
  nicht kann. Ein Aufruf, der neuer ist als der neueste geprüfte (`REVIEWED` in `box/calls.mjs`), antwortet "not known"
  (nicht bekannt).
- **Sie lehnt lieber ab, als zu raten.** Warum: Ein Programm, das nicht gelaufen ist, hat keinen Schaden angerichtet. Ohne
  Grenzen, ohne Befehl oder ohne Zeitgrenze, mit einer Liste, die als Text geschrieben ist, mit einem Ordner, den es nicht
  gibt, mit einem Pfad, der woandershin führt, mit einem Lesepfad, der in einer seiner eigenen Ausgaben liegt, oder auf einem
  Computer, dem ein Teil fehlt, läuft der Schritt nicht, und die Box sagt, warum (`refused` im Ergebnis).

**Mit gVisor darin** tut die Box dasselbe, und die Aufrufe des Programms gehen an den Kernel von gVisor. gVisor bekommt
etwas mehr von deinem Kernel als ein geschlossener Schritt: sechs Aufrufe mehr und eigene Benutzer-Namensräume, jeder mit
seinem Grund in `box/calls.mjs` (`GVISOR_ASKS`). Es braucht keine Rechte des Administrators (root) und kein `/dev/kvm`. Es
kostet Zeit und Arbeitsspeicher: [walls.md](walls.md), Abschnitt 4, enthält, was wir auf einem Computer gemessen haben.

Im Code gibt es eine dritte Wand, `open`: der ganze Computer, nur lesbar, mit seinem Netzwerk. Sie hält ein Programm davon
ab, selbst Dateien zu schreiben, und von wenig anderem.

**Die kleine VM ist nicht gebaut.** Sie würde einem Schritt einen eigenen Kernel geben. Die Box benutzt keine. Was es hier
gibt, ist eine Anleitung, um eine von Hand auszuprobieren ([tiny-vm.md](tiny-vm.md)), und ein kleines Programm für diese
Anleitung ([vm/](vm/README.md)): ein Starter, der das eigene Programm der VM, Firecracker, die Dateien seiner VM öffnen lässt
und keine andere Datei des Computers. Die Anleitung ist zweimal ausgeführt worden, auf einem Computer, und nicht ganz. Die
kleine VM ist ein Experiment und keine Wand der Box.

## Teste Ogygia selbst

Warum du Ogygia selbst testen solltest: Computer sind verschieden, und was auf unserem gehalten hat, hält auf deinem vielleicht
nicht. Zuerst sieht der Doktor nach, was dein Computer der Box bietet. Dann probieren die Tests die Box darauf aus.

Du brauchst Linux mit cgroup v2, Node.js 18.15.0 oder neuer (GitHub führt die Tests auf 24 und auf 18.15.0 aus; ein Benutzer
ließ sie auf 26 laufen, siehe die bekannten Probleme von 3.0.0 in [CHANGELOG.md](CHANGELOG.md)), bubblewrap 0.8.0 oder neuer,
`prlimit` und `flock` (util-linux) und `python3`. Node.js 18 bekommt von seinen Herstellern keine Sicherheitskorrekturen mehr,
nimm also eines, das sie bekommt: 24, oder 22 für die 32-Bit-Programme eines Raspberry Pi, denn nodejs.org hat keine Fassung
von 24 für 32-Bit-arm. Die Box kennt x86_64 (getestet), arm64 und 32-Bit-arm (dort nie gelaufen). Sie benutzt kein Paket.
[INSTALL.md](INSTALL.md) geht Schritt für Schritt vor, auf einem PC und auf einem Raspberry Pi 2.

Kein Befehl, kein Skript und kein Test dieses Repositorys ruft `sudo` auf. Die Anleitungen haben ein paar Befehle für den
Administrator des Computers, um Pakete zu installieren und einem Benutzer ein Recht zu geben; sie sind markiert.

```bash
node box/doctor.mjs         # what this computer offers the box, one line per part; it asks for no right
run node box/doctor.mjs     # the same with the control group handed over; exit 0: the box can close a step here
run env OGYGIA_TIER=2 node --test box/*.test.mjs     # every test of the box; a part that is missing makes them red
```

Die Tests der Wand `gvisor` laufen dort, wo gVisor angegeben ist, und werden anderswo mit diesem Grund übersprungen.

Ohne gVisor brauchten die Tests hier etwa zehn Sekunden und bis zu 350 MB Arbeitsspeicher, soweit wir gesehen haben. Sie
arbeiten mit Dateien und Programmen, die sie selbst anlegen. Solange weniger als 5 GB Speicherplatz frei sind, beendet die
Box jeden Schritt; [INSTALL.md](INSTALL.md) sagt, wie du das änderst.

Die Programme, die die Box selbst startet (`bwrap`, `prlimit`, `sh`, `python3`, `flock`), kommen aus `/usr/bin`, `/bin`,
`/usr/sbin` und `/sbin`. Wo dein System sie woanders aufbewahrt, nenne die Ordner in `OGYGIA_PROGRAMS` (absolut, mit einem
Doppelpunkt dazwischen); kein Schritt darf dort schreiben können.

## Was GitHub ausführt

GitHub ist die Webseite, die diesen Code aufbewahrt. Es kann die Tests jedes Mal ausführen, wenn sich der Code ändert, damit
ein Fehler gesehen wird, bevor er dich erreicht.

Bei jedem Pull Request nach `main` und bei jedem Push nach `main` führt GitHub zwei Dinge aus: die Tests (`ci.yml`) und den
Code-Scan von CodeQL. Bei einem Push nach `dev` laufen nur die Tests. Die Tests laufen jedes Mal zweimal, als zwei Prüfungen
(Checks): `tests` auf Node.js 24 und `tests (Node.js 18.15.0)` auf genau dem ältesten Node.js, das die Box nimmt. Die Tests
beginnen mit `box/doctor.mjs`: Wo er
feststellt, dass die Box einen Schritt nicht schließen kann, laufen nur die Tests, die keine Box brauchen. Ein Lauf mit weniger
bestandenen Tests als die Untergrenze in `ci.yml` ist rot, und ebenso ein übersprungener Test, der nicht sagt, warum. Tests,
die nach zehn Minuten nicht enden, sind auch rot: Der Schritt zeigt dann, welche Programme noch liefen. Kein
Workflow holt gVisor, deshalb laufen die Tests dieser Wand nicht auf GitHub. Die Tests des Starters der kleinen VM (`vm/`)
laufen dort auch, mit einer eigenen Untergrenze: Sie brauchen Landlock im Kernel des Runners und starten keine VM. Zwei von
ihnen brauchen Firecracker selbst, das kein Workflow holt, also werden sie dort übersprungen. `release.yml` entwirft eine
Veröffentlichung (Release) aus einem signierten Tag `v*`, und ein Mensch veröffentlicht sie. Jede Action in diesen zwei
Dateien ist an genau einen Commit gebunden, und von ihren Jobs darf nur der Job für die Veröffentlichung schreiben.

Der Code-Scan ist GitHubs eigene Standardeinrichtung von CodeQL (default setup). Er liest das JavaScript dieses Repositorys und
seine Workflow-Dateien und sucht nach bekannten Arten von Fehlern. Keine Datei hier beschreibt ihn: Er ist in den Einstellungen
des Repositorys eingeschaltet, GitHub wählt seine Version, und er schreibt, was er findet, in das Code-Scanning des
Repositorys, das nur die Betreuer sehen.

## Vor einer Veröffentlichung

Ein grüner Lauf auf GitHub zeigt nicht, dass eine Wand der Box getestet wurde: Der Computer von GitHub kann die Box nicht
bauen. Deshalb werden die Wände vor jeder Veröffentlichung (Release) von Hand getestet, ab 3.1.2:

- **Wo:** auf einem Computer, der die Box bauen kann. Er hat bubblewrap und eine übergebene Kontrollgruppe, und
  `run node box/doctor.mjs` endet dort mit 0 („Teste Ogygia selbst“ oben).
- **Mit welchem Befehl:** `run env OGYGIA_TIER=2 node --test box/*.test.mjs`. Mit `OGYGIA_TIER=2` macht ein fehlender Teil
  die Tests rot; sie werden nicht ausgelassen. Wo gVisor angegeben ist (`OGYGIA_GVISOR`), laufen auch die Tests dieser Wand.
- **Wohin das Ergebnis kommt:** in den Eintrag dieser Version in [CHANGELOG.md](CHANGELOG.md), als eine Zeile: wie viele
  Tests bestanden haben, fehlgeschlagen sind und übersprungen wurden, auf welchem Computer und mit welcher Version von
  Node.js. Ein Test hier ist rot, wenn eine Version ihr Datum hat und diese Zeile nicht.

Zwischen zwei Veröffentlichungen führt niemand diese Tests als Regel aus: Eine Änderung, die eine Wand bricht, kann bis
dahin auf GitHub grün bleiben.

## Woher Ogygia kommt

Die Box war Teil eines größeren Projekts, Iron-Flow; du brauchst nichts von diesem Projekt, um sie zu benutzen.

## Lizenz

Apache License 2.0. Der volle Text steht in [LICENSE](../../LICENSE) und die Hinweise stehen in [NOTICE](../../NOTICE).

## Eine Schwachstelle melden

Bitte öffne für ein Sicherheitsproblem kein öffentliches Issue. Melde es privat, wie [SECURITY.md](SECURITY.md) es
beschreibt.

## Mitmachen

Öffne einen Pull Request gegen `main`. `.github/CODEOWNERS` nennt, wer um eine Durchsicht gebeten wird.
