# Die Wände: wohinter ein Schritt steht und was die geschlossene Box halten soll

**English:** [../walls.md](../walls.md)

## In einfachen Worten

**Was diese Seite ist.** Die genaue Auskunft über die Box: was jede Wand aufhalten soll, wo sie endet und welcher Test jeden
Punkt zeigt. Es ist die Seite, die du liest, wenn du entscheiden musst, ob die Box für dein Vorhaben reicht.

**Wann du sie brauchst.** Bevor du dich bei etwas Wichtigem auf die Box verlässt. Auch wenn ein Schritt abgelehnt oder beendet
wurde und du wissen willst, welche Regel das war, und wenn du einen Satz der README selbst prüfen willst.

**Warum sie so genau ist.** Bei einem Schloss ist „es hält“ keine Antwort. Die Antworten sind: wogegen, wie gezeigt, und was
ausgelassen wurde. Darum gibt diese Seite zu jedem Punkt alle drei, und wo kein Test etwas zeigt, sagt sie „hier kein Test“.
Ein Schritt ist ein Lauf eines Programms in der Box; eine Wand ist das, was zwischen diesem Programm und deinem Computer
steht. Diese und andere Wörter sind in [words.md](words.md) erklärt.

Ein Schritt, der Code ausführt, den wir nicht geschrieben haben, läuft hinter einer Wand. Diese Seite sagt, welche Wände es
gibt, an welche Regeln die Angaben eines Schritts gebunden sind, was die geschlossene Box halten soll und welcher Test das
zeigt, was gVisor in ihr dazugibt und was nicht, und was eine geplante kleine VM brauchen würde. Was sie über den Code dieses
Repositorys sagt, ist aus `box/walls.mjs`, `box/box.mjs`, `box/gvisor.mjs` und den Tests daneben gelesen; was sie über ein
anderes Projekt sagt, ist das eigene Wort dieses Projekts, mit dem Link daneben.

## 1. Die Wände

Dieser Abschnitt sagt, welche Wände es gibt und was jede davon schließt, und er nennt die Liste dessen, was die geschlossene
Box nicht schließt.

Zwei Wände sind gebaut und getestet: `closed`, und `gvisor` dort, wo du gVisor angegeben hast (INSTALL.md). `open` ist kaum
eine Wand.

`box/walls.mjs` nennt drei Räume, den stärksten zuerst: `gvisor`, `closed`, `open` (`ROOMS`). Ein Schritt, der keine Wand
nennt, steht hinter der stärksten (`roomOf`). Eine Wand, die hier nicht zu haben ist, wird nie durch eine leichtere ersetzt:
Der Schritt läuft nicht und sagt, warum (`wallMissing`, und `runEntry` in `box/box.mjs`).

| Raum | Was er ist | Gemacht aus (`MADE_OF`) | Gebaut |
|---|---|---|---|
| `gvisor` | die geschlossene Box, in der gVisor läuft, und der Schritt hinter gVisor: ein eigener Kernel (Abschnitt 4) | `bwrap`, `prlimit` und gVisors eigene Dateien, die du angibst | ja, und getestet auf x86_64 (Abschnitt 4); ohne gVisors Dateien läuft ein Schritt nicht, der es verlangt |
| `closed` | die Box (`CLOSED` und `sandboxed` in `box/box.mjs`): kein Netzwerk außer einem eigenen leeren Loopback; eigene Prozesse, eigenes IPC, eigener Computername und eigene Sicht auf die Kontrollgruppe (cgroup); kein Sonderrecht (capability) und kein verschachtelter Benutzer-Namensraum; eine eigene Sitzung; kein Speicherabbild (core dump); ein nur lesbares Wurzelverzeichnis, das nur die Laufzeitumgebung und die angegebenen Lesepfade des Schritts enthält, mit eigenem `/dev`, nur lesbar; beschreibbar sind nur die angegebenen Ausgaben des Schritts, ein eigener Ordner und 64 MB gemeinsam genutzter Arbeitsspeicher (`/dev/shm`), die im Arbeitsspeicher liegen und auf seine Grenze für den Arbeitsspeicher angerechnet werden; sein Arbeitsspeicher, seine Prozessoren, seine Prozesse, was er schreibt und was er ausgibt, sind an die angegebenen Grenzen seiner Aufgabe gebunden (`box/limits.mjs`, `box/room.mjs`); die Systemaufrufe, die kein Schritt braucht, sind abgelehnt (`box/calls.mjs`); nichts von ihm überlebt den Prozess, der ihn gestartet hat | `bwrap`, `prlimit` | ja, und getestet (Abschnitt 3) |
| `open` | der ganze Computer nur lesbar, mit seinen Geräten, seinem Netzwerk und seinen Prozessen (`sandboxed` ohne angegebene Lesepfade) | `bwrap` | ja; hier zeigt kein Test, was er hält |

Was die geschlossene Box nicht schließt, in den eigenen Worten von `box/box.mjs`: "a hole in what is left of the host kernel"
(ein Loch in dem, was vom Kernel des Computers übrig ist). gVisor steht vor diesem Loch, und die kleine VM ist dafür geplant.
Der Schritt läuft außerdem auf deinem Prozessor: Eine Schwäche des Prozessors selbst wird von keiner von ihnen geschlossen.

Was sie sonst nicht schließt, damit jeder es weiß, der die Angaben für einen Schritt macht:

- **Ein Socket in einem Lesepfad oder in einer Ausgabe.** Nur lesbar gilt für Dateien, nicht für einen Unix-Socket: Ein
  Programm dieses Computers, das an einem Socket in einem Ordner lauscht, den ein Schritt liest oder schreibt, antwortet dem
  Schritt, ob mit Netzwerk oder ohne. Ein Lesepfad, der selbst ein Socket, eine Pipe oder ein Gerät ist, wird abgelehnt; die
  Box durchsucht keinen Ordner danach. Gib also keinen Ordner an, in dem der Socket eines Dienstes liegt, vor allem nicht
  `/run`, `/var/run` und den von Docker.
- **Ein Link oder eine Pipe in dem, was ein Schritt hinterlässt.** In der Box führt ein Link einen Schritt an keinen Ort, der
  ihm nicht gegeben wurde. Aber der Schritt kann in seiner Ausgabe einen Link hinterlassen, der auf irgendeine Datei des
  Computers zeigt, und ein Programm außerhalb der Box, das ihn öffnet, liest diese Datei. Er kann eine benannte Pipe
  hinterlassen, und wer sie öffnet, wartet. Die Box entfernt sie nicht, denn es gibt ehrliche Links. Nach einem Schritt sieht
  sie die Ausgaben des Schritts durch, folgt keinem Link und nennt im Ergebnis jeden Eintrag, der weder eine einfache Datei
  noch ein Ordner ist (`notPlain` in `box/room.mjs`). Das Ergebnis sagt immer, wie viele es sind (`count`). Höchstens 32
  werden genannt, jeder Name mit höchstens 160 Zeichen und mit ausgeschriebenen Steuerzeichen, und `more` sagt, wie viele
  Namen ausgelassen sind. Die, die dieser Schritt dazugetan hat, kommen zuerst, und die, die schon vor ihm da waren, sind mit
  `old` markiert. So ist ein eigener Link dieses Schritts nicht hinter vielen versteckt, die schon da waren. Nicht jeder wird
  genannt, wenn es mehr als 32 sind: Wenn `more` nicht 0 ist, sieh die Ausgaben selbst durch, bevor du etwas darin öffnest.
  Ein Link, der entfernt und unter demselben Namen neu gemacht wurde, ist ein neuer. Wenn der Blick in 30 s nicht durchkommt,
  sagt das Ergebnis das (`unfinished`). Bei 100.000 Dateien in den Ausgaben dauerte der Blick auf unserem Computer etwa
  700 ms, und das Festhalten dessen, was vor dem Schritt da ist, etwa 800 ms: Ein Schritt, der nichts tut, brauchte dort von
  Anfang bis Ende 2.4 s, und vor 2.2.2 waren es 1.6 s. Alles davon läuft im Thread des Wächters. `readResult` in
  `box/result.mjs` liest ein Ergebnis durch keinen Link, nimmt nur eine einfache Datei, wartet nie und liest höchstens 1 MB.
  Alles andere, was die Ausgaben liest, eine Kopie, ein Archiv, ein Webserver, muss selbst dieselbe Vorsicht walten lassen.
- **Mehr als sein Speicherplatz, für einen Moment.** Keine Grenze des Kernels zählt hier einen Ordner. Darum wird die Summe
  dessen, was ein Schritt schreibt, von außen ermittelt (`watched` in `box/room.mjs`): Alle 25 ms wird der freie Speicherplatz
  gelesen. Viermal pro Sekunde, und sofort, wenn der freie Speicherplatz um die Hälfte dessen gefallen ist, was der Schritt
  noch dazutun darf, wird jede Datei des Schritts zusammengezählt. Ein Schritt, der darüber liegt, wird beendet. Bis dahin
  hält er sein `diskMb` und dazu das, was der Computer aufnimmt, während die Box es bemerkt und nachsieht. `diskMb` ist also
  keine feste Grenze, und wie weit ein Schritt darüber hinauskommt, hängt vom Computer ab: Eine schnellere Platte nimmt mehr
  auf. Die Box verspricht keine Zahl. Wenn du eine feste Grenze brauchst, gib den Ausgaben des Schritts eine eigene Platte
  oder ein Kontingent (quota), das du selbst einrichtest; die Box macht keines.

  Vor 2.2.2 konnte ein Schritt Speicherplatz nehmen, ohne ihn zu beschreiben, und das kostete ihn keine Zeit. Jetzt antworten
  `fallocate` und seine drei Zwillinge über `ioctl` mit "not supported" (nicht unterstützt) (`RESERVES` in `box/calls.mjs`),
  außer bei einem gestanzten Loch, das Speicherplatz zurückgibt. Ein Programm, das über die C-Bibliothek reserviert, schreibt
  die Blöcke dann selbst; eines, das den Kernel direkt fragt und keinen anderen Weg kennt, scheitert. Das wurde nur auf ext4
  ausprobiert. Auf einem anderen Dateisystem miss nach, bevor du dich darauf verlässt.
- **Die Untergrenze des freien Speicherplatzes, bei mehreren Schritten zugleich.** Unter der Untergrenze (`OGYGIA_LEAVE_FREE`)
  wird jeder Schritt beendet. Der freie Speicherplatz wird alle 25 ms und während eines langen Blicks gelesen, also wartet die
  Untergrenze nicht auf das Ende eines Blicks. Aber Schritte schreiben weiter, bis sie beendet sind, und so kann der freie
  Speicherplatz für einen Moment unter die Untergrenze fallen: Auch die Untergrenze ist keine feste Grenze. Die Box lässt die
  Schritte, die zugleich laufen, höchstens die halbe Untergrenze angeben; die andere Hälfte ist für das, was sie über ihren
  Speicherplatz hinaus halten, und für alle anderen. Auf dem einen Computer, auf dem wir gemessen haben, blieb der freie
  Speicherplatz innerhalb dieser anderen Hälfte der kleinsten Untergrenze; bei einem Computer mit einer schnelleren Platte
  oder mit mehr Schritten zugleich muss das nicht so sein. Wenn andere Programme ihren Speicherplatz auf jeden Fall brauchen,
  gib der Box eine eigene Platte.
- **Eine Datei, die entfernt wurde, während sie noch offen ist, oder eine ohne Namen.** Die Summe dessen, was ein Schritt
  schreibt, wird in seinen Ordnern gemessen. Eine Datei, die der Schritt entfernt hat und noch offen hält, liegt in keinem
  davon und wird nicht gezählt, und ebenso wenig eine Datei, die nie einen Namen hatte (`O_TMPFILE`). Sie verschwinden, wenn
  der Schritt endet; bis dahin halten sie die Größe einer einzelnen Datei, die Zeitgrenze des Schritts und die Untergrenze des
  freien Speicherplatzes (`OGYGIA_LEAVE_FREE`). Alles andere wird gezählt, und was nicht gemessen werden kann, beendet den
  Schritt.
- **Was vor einem Schritt da war, wenn die Box aufräumt.** Wenn der Wächter einen Schritt beendet hat, entfernt die Box von
  dem, was der Schritt hinzugefügt hat, so viel, bis weniger als die Hälfte seines `diskMb` übrig ist. Was vorher da war,
  erkennt sie an der Datei selbst und nicht an ihrem Pfad: an ihrem Gerät, ihrer Nummer dort und der Zeit, zu der sie angelegt
  wurde (`watched` in `box/room.mjs`). Eine Datei, die vorher da war, wird also nie entfernt und nie gekürzt, welchen Namen sie
  jetzt auch hat, und weitere Namen von ihr (harte Links) sind diese Datei. Eine neue Datei unter einem alten Namen gehört dem
  Schritt: Sie zählt ganz, auch wenn sie an die Stelle einer alten Datei derselben Größe getreten ist, und sie kann entfernt
  werden. Was ein Schritt einer Datei hinzugefügt hat, die vorher da war, zählt zu seinem Speicherplatz und kann ihn beenden;
  es bleibt, und das Ergebnis sagt, etwa wie viele MB (`noted`). Wo das Dateisystem keine Zeit des Anlegens nennt, sagt die
  Nummer allein, welche Datei es ist, und die Box wählt die Seite, die nie entfernt: Wo sie es nicht unterscheiden kann, gilt
  eine Datei als eine, die vorher da war, und sie bleibt. Was nicht gemessen werden kann, wird nur dann ganz entfernt, wenn
  jede Datei und jeder Ordner, die von vorher bekannt sind, an anderer Stelle gefunden wurden; sonst bleibt es, und das
  Ergebnis sagt es. Ein Schritt selbst darf entfernen oder ändern, was in seinen Ausgaben liegt: Hier geht es darum, was die
  Box entfernt.
- **Der Name und die Art des Computers.** Ein Schritt hat einen eigenen Computernamen und kann deinen nicht ändern, aber er
  beginnt mit deinem und kann ihn lesen. Er kann die Version des Kernels lesen, den Prozessor und die Namen der Ordner, die zu
  seinen eigenen führen, und jede Datei, die dein Benutzer in der Laufzeitumgebung lesen darf, die der Schritt bekommt
  (`/usr`, und `/etc`, wo der Aufrufer es nennt).
- **Der Computer unter `/proc`.** Ein geschlossener Schritt hat ein eigenes `/proc` und sieht dort nur seine eigenen
  Programme. Die Dateien von `/proc`, die den ganzen Computer beschreiben, gehören dem Computer, also deckt die Box sie ab:
  jeden Eintrag, den sie dort findet, wenn der Schritt startet, mit einer leeren Datei oder einem leeren Ordner, nur lesbar
  (`procCovered` in `box/box.mjs`). Sie richtet sich nach dem, was sie findet, nicht nach einer Liste von Namen. So ist auch
  ein Eintrag abgedeckt, den ein neuerer Kernel hinzufügt. Die Befehlszeile des Kernels, seine Module, die Platten, die
  Unterbrechungen (interrupts) und Ähnliches geben nichts her. Was bleibt, ist eine kurze Liste, die Programme brauchen, jeder
  Eintrag mit seinem Grund im Code (`PROC_KEPT`): `meminfo`, `stat`, `uptime`, `cpuinfo`, `loadavg`, `version`, `filesystems`,
  `cgroups` und `sys/`, neben den eigenen Prozessen des Schritts und den Links, die in sie führen (`self`, `thread-self`,
  `mounts`, `net`). `/proc/sys` bleibt als Ganzes lesbar, lässt sich aber nicht ändern: Die Box wählt unter den Einstellungen des Kernels nicht
  aus. `/proc/stat` verrät außerdem, wann der Computer gestartet ist und wie viele Prozesse er seitdem gestartet hat. So liest
  ein geschlossener Schritt immer noch den Arbeitsspeicher des Computers (nicht die Grenze des
  Schritts), seine Last, wie lange er schon läuft, und in `/proc/sys/kernel/random/boot_id` eine Zahl, die für jeden Schritt
  dieselbe ist, bis der Computer neu startet: Man kann erkennen, dass zwei Schritte auf demselben Computer laufen, und der
  Kernel verrät die Startzeit auch über seine Uhren. In `/proc/self/mountinfo` liest ein Schritt die Platte und den Ordner des
  Computers hinter jedem Pfad, der ihm gegeben wurde, und er sieht die Nummer des Benutzers, der die Box laufen lässt
  (`id -u`). Auch `vmstat` ist abgedeckt, also funktioniert das Programm `vmstat` in der Box nicht. Von etwa dreißig
  gewöhnlichen Programmen, die wir mit den Abdeckungen ausprobiert haben, node, python3, sh, git, gcc, make, Java, Go und
  andere, war es das einzige, das scheiterte. Die Abdeckungen kosten einen geschlossenen Schritt auf unserem Computer etwa
  12 ms bei seinem Start (49 Abdeckungen). Hinter `gvisor` ändert sich nichts: Der Schritt liest gVisors eigenes `/proc`, und
  was dieses zeigt, wurde hier nicht angesehen. Die Wand `open` ist nicht abgedeckt.
- **Zwei Box-Prozesse auf einem Ordner.** Die Pfade eines Schritts werden vor jedem seiner Teile angesehen und abgelehnt, wenn
  ein Link zu ihnen führt, der nicht der eigene des Systems ist. Ein Schritt wartet, solange ein anderer Schritt desselben
  Prozesses noch einen Ordner ändern kann, in dem einer seiner Pfade liegt. Ein Schritt eines anderen Prozesses wird nicht
  gesehen: Lass nicht zwei zugleich laufen, wo einer unterhalb dessen liest oder schreibt, was der andere schreibt.
- **Das Programm, das die Box laufen lässt, beendet oder hart beendet.** Wenn Strg-C, `SIGTERM` oder ein geschlossenes
  Terminal es beendet, beendet die Box zuerst ihre Schritte, entfernt deren Kontrollgruppen und ihre Ordner und beendet dann
  das Programm mit demselben Signal. Ein Programm, das selbst auf eines dieser Signale hört, behält es: Die Box tut dann
  nichts und räumt auf, wenn dieses Programm endet. Wenn das Programm sofort und hart beendet wird (`SIGKILL`), endet ein
  Schritt mit ihm, ob gemessen oder nicht, auch hinter gVisor, und nichts wird aufgeräumt: Seine Kontrollgruppe und sein Ordner
  bleiben zurück, und nichts läuft darin. Das nächste Programm, das die Box benutzt, entfernt solche Gruppen, wenn sie leer
  sind, und beendet nichts; `cleared` in `box/limits.mjs` beendet auch, was eine solche Gruppe noch enthält. Beide fassen nur
  Gruppen ihres eigenen PID-Namensraums an, den eine Gruppe neben der Nummer ihres Arbeiters im Namen trägt. Von einem anderen
  Container aus gesehen, der sich den Baum der Kontrollgruppen teilt, sagt die Nummer eines Arbeiters nichts, und eine Gruppe,
  die er gerade angelegt und noch nicht gefüllt hat, sieht zurückgelassen aus. Die Gruppen eines Containers, den es nicht mehr
  gibt, entfernt also niemand: Tu das selbst (`rmdir`). Die Ordner
  (`box-steps-…` im temporären Ordner) entfernt niemand: Tu das selbst, solange keine Box läuft.
- **Deine eigene Shell.** Die Box startet ihre eigenen Programme (`bwrap`, `prlimit`, `sh`, `python3`, `flock`) aus den
  Ordnern des Systems, `/usr/bin`, `/bin`, `/usr/sbin` und `/sbin`, mit einer eigenen Umgebung, nie mit der eines Schritts;
  die Umgebung eines Schritts wird innerhalb der Wand gesetzt und steht auf keiner Befehlszeile. `OGYGIA_PROGRAMS` nennt
  andere Ordner (absolut, mit einem Doppelpunkt dazwischen), in die kein Schritt schreiben darf. Was du selbst eintippst, wird
  über deinen eigenen `PATH` gefunden: Halte einen Ordner, in den ein Schritt schreibt, aus ihm heraus.

Die Ausgabe eines Schritts wird abgelehnt, wenn sie etwas enthält oder in etwas liegt, woraus die Box gemacht ist: die Ordner
des Systems, die eigenen Dateien der Box, der Ordner von `node`, ihre Ansprüche auf Speicherplatz und ihre Kontrollgruppen.
Die Ausgabe `/` ist das Wurzelverzeichnis des Computers, nie dein eigener Baum, und wird mit ihnen abgelehnt. Ein Lesepfad
oder eine Ausgabe mit einem Teil `..` wird abgelehnt. Ein Lesepfad, der in einer Ausgabe desselben Schritts liegt oder diese
Ausgabe ist, wird mit Namen abgelehnt (`readsWritten` in `box/box.mjs`): Der beschreibbare Ordner läge über dem Lesepfad, und
der Schritt könnte ändern, was er nur lesen sollte.

## 2. Die Regeln, an die die Angaben gebunden sind

Die Angaben sind das, was du für einen Schritt aufschreibst: seine Wand, seine Dateien, seine Grenzen. Die Box prüft sie,
bevor irgendetwas läuft, denn ein Fehler, der vor dem Start gefunden wird, kostet nichts.

Ein Schritt gibt seine Wand als `wall: {room, lighterBecause}` an. `wallFaults` lehnt ab, mit Worten:

- eine Wand, die nicht `{room, lighterBecause}` ist, einen Schlüssel, den es nicht kennt, oder einen Raum, der keiner der drei
  ist;
- einen Raum, der leichter ist als `gvisor`, ohne `lighterBecause`, "so nobody can challenge it" (so kann es niemand
  anfechten);
- `lighterBecause` neben der stärksten Wand: "one of the two is wrong" (eines von beiden ist falsch);
- den Raum `open` für einen Schritt, der seine Lesepfade angibt, "where it would reach everything else too" (wo er auch alles
  andere erreichen würde), und den Raum `gvisor` oder `closed` für einen Schritt, der keine angibt: Die Wand
  "cannot stand around it" (kann nicht um ihn herum stehen).

`wallMissing` nennt eine Wand, die dieser Computer nicht hat: jede von ihnen, wenn eines ihrer Programme nicht in den Ordnern
liegt, aus denen die Box ihre Programme startet, und `gvisor`, wenn gVisor nicht angegeben ist oder wenn eine seiner Dateien
fehlt, über einen Link erreicht wird, nicht die ist, die ihre Prüfsumme nennt, oder zwischen seinen Programmen liegt und nicht
angegeben ist. `box/walls.test.mjs` und `box/gvisor.test.mjs` halten jede Regel fest.

## 3. Was die geschlossene Box halten soll, und der Test, der es zeigt

Diese Tabelle ist da, damit du uns prüfen kannst: Jedes Versprechen steht neben dem Test, der es ausprobiert, und neben dem,
was dieser Test nicht zeigt.

Jede Zeile nennt einen Test dieses Repositorys mit dem Anfang seines Namens; die Dateien liegen in `box/`. Ein Test zeigt, was
er ausprobiert, auf dem Computer, auf dem er läuft, und nichts darüber hinaus. „Hier kein Test“ bedeutet genau das.

| Soll halten | Der Test | Was der Test offen lässt |
|---|---|---|
| eine Datei, die der Schritt nicht bekommen hat, ist nicht da | `example.test.mjs`: "the README's commands: the program reads in/" und "the example's program cannot change what it reads" | die Laufzeitumgebung, die du ihm gibst, kann gelesen werden, und zwar ganz |
| ein Link führt einen Schritt zu nichts, was er nicht angegeben hat | `box.test.mjs`: "a read reached through a link an earlier step left" und "a step cannot carry a hidden path" | |
| was der Aufrufer vor jedem Schritt versteckt, bleibt versteckt, ein Ordner und eine Datei, in einem Lesepfad und in einer Ausgabe, wie auch immer sein Pfad geschrieben ist, auch über einen Link: Der Schritt kann es nicht lesen, nicht ändern und nicht wegbewegen; der Ordner für die Schritte des Runners ist auf dieselbe Weise versteckt | `box.test.mjs`: "a hidden path that is a file is covered by an empty file", "the wall's words cover a hidden folder", "a step cannot carry a hidden path", "what the caller hides stays hidden however its path is written", "the hidden paths are covered where they really lie" und "the folder of a runner's steps is hidden where it really lies" | ein Pfad, den es beim Start des Schritts nicht gibt, wird nicht abgedeckt, und ein zweiter Name derselben Datei (ein Hardlink) auch nicht: von Hand ausprobiert, der Schritt hat die Datei unter ihrem zweiten Namen gelesen |
| eine Liste, die als Text geschrieben ist oder etwas enthält, das kein Text ist, wird abgelehnt, und der Schritt läuft nicht: `reads`, `outputs`, `env` und beim Runner `runtime`, `passEnv` und `hide` | `box.test.mjs`: "a list a caller gives that is written as a text", "what else a runner is given is looked at for every step", "a step whose reads are written as a text" und "what a caller's enter() gives is looked at too" | eine Liste, die richtig geschrieben ist und zu viel nennt, fällt nicht auf: `reads: ["/"]` gibt dem Schritt den ganzen Computer zu lesen |
| nichts wird außerhalb der Ausgaben, des eigenen temporären Ordners des Schritts und seines gemeinsam genutzten Arbeitsspeichers geschrieben (`/dev/shm`, 64 MB, von der Grenze für den Arbeitsspeicher gehalten); `/dev` ist nur lesbar, und seine Geräte funktionieren weiter | `example.test.mjs`: "the example's program cannot change what it reads"; `box.test.mjs`: "an output that holds, or lies in, what the box is made of" und "a closed step writes its outputs, its own folder and its shared memory" | der Test probiert das Wurzelverzeichnis, `/dev`, `/proc`, `/usr`, `/etc` und den Beleg-Ordner, nicht jeden Ordner |
| ein Link oder eine Pipe, die ein Schritt in seinen Ausgaben hinterlässt, wird genannt, und der Leser der Ergebnisse liest keines von beiden | `box.test.mjs`: "a link and a pipe a step leaves in its outputs"; `room.test.mjs`: "what lies in a step's outputs and is neither a plain file nor a folder"; `result.test.mjs` | nur die ersten 32 werden genannt; ein Programm von dir, das die Ausgaben auf andere Weise liest, wird nicht gehalten |
| ein Lesepfad, der in einer Ausgabe desselben Schritts liegt, wird abgelehnt | `box.test.mjs`: "a read that lies in an output of the same step" und "the output / is the computer's root" | hinter gVisor: `gvisor.test.mjs`: "behind gVisor a read that lies in an output"; er ist für den Commit eef3cc6 auf einem Computer gelaufen (unter dieser Tabelle) |
| von `/proc` liest ein geschlossener Schritt seine eigenen Prozesse und die kurze Liste; jeder andere Eintrag gibt nichts her, auch einer, den keine Liste kennt, und der Schritt kann keine Abdeckung wegnehmen | `example.test.mjs`: "of /proc a closed step reads its own processes and a short list", "python3 and sh run in the closed box" und "node runs in the closed box"; `box.test.mjs`: "what a closed step is not to read of /proc is covered by what is found there" | was die kurze Liste selbst verrät (Abschnitt 1); die Abdeckungen werden einmal gemacht, aus dem, was `/proc` enthält, wenn der Schritt vorbereitet wird |
| ein Programm, das der Schritt hinterlässt, wird nie von der Box gestartet | `box.test.mjs`: "a program a step leaves on its own PATH" | was du selbst startest |
| eigenes Netzwerk, eigene Prozesse, eigenes IPC, eigener Computername und eigene Sicht auf die Kontrollgruppe, und kein Sonderrecht | `example.test.mjs`: "a closed step has its own processes, network, IPC" | er zeigt, dass jede Sicht die eigene des Schritts ist; hier ruft kein Test einen Dienst des Computers auf, beendet eines seiner Programme oder startet eines, das mit der Macht des Administrators (root) läuft |
| kein neuer Benutzer-Namensraum, und die Aufrufe, die kein Schritt braucht, sind abgelehnt, darunter der Schlüsselspeicher des Kernels | `calls.test.mjs`: "a boxed step runs under the filter" und "every refused call is caught by its number" | ein Loch hinter einem Aufruf, der offen bleibt |
| die Umgebung des Schritts bleibt innen | `box.test.mjs`: "a step's environment holds inside its wall only" | |
| Arbeitsspeicher | `limits.test.mjs`: "a step that takes more memory than its task declares" | |
| Prozesse | `limits.test.mjs`: "a step cannot start more processes" | |
| Prozessoren | `limits.test.mjs`: "a step gets no more of the processors" | |
| Speicherplatz | `room.test.mjs`: "one file without end, many files" und "what a step writes is counted wherever it lies" | der Schritt hält seinen Speicherplatz und dazu das, was der Computer aufnimmt, bis ein Blick fertig ist (Abschnitt 1) |
| Speicherplatz wird nicht genommen, ohne beschrieben zu werden, und ein Schritt, der viele Dateien reserviert, hält nicht mehr als das 32-Fache seines Speicherplatzes | `calls.test.mjs`: "disk is not taken without being written" und "a step cannot take disk without writing it"; `room.test.mjs`: "a step that reserves many files" | die 32 ist der eigene Spielraum des Tests für einen langsameren oder stärker beschäftigten Computer, keine Grenze, die die Box verspricht; nur ext4 wurde ausprobiert (Abschnitt 1) |
| der Wächter blickt in einem eigenen Thread, beendet den Schritt selbst, und kein Blick hält die Zeitgrenze eines anderen Schritts auf | `room.test.mjs`: "a step's watcher looks in a thread of its own", "a watcher's thread that fails ends the step" und "the looks at one step do not hold up the time limit of another" | |
| was ein Schritt dazugetan hat, wird entfernt, wenn er wegen seines Speicherplatzes oder wegen des Speicherplatzes des Computers beendet wurde, auch Ordner, und was vorher da war, bleibt | `room.test.mjs`: "a step that is ended because the computer's disk ran low" und "folders a step made are removed with its files" | es wird entfernt, bis weniger als die Hälfte der Grenze des Schritts übrig ist, nicht alles; ein Schritt, der innerhalb seiner Grenze endete, behält alles, was er geschrieben hat |
| eine Datei, die vor einem Schritt da war, wird vom Aufräumen nie entfernt oder gekürzt, unter keinem Namen; eine neue Datei unter einem alten Namen zählt ganz | `room.test.mjs`: "a file that was there before a step is never removed", "a file that was there before and that a step made larger", "a new file at the name of one that was there before", "further names of a file that was there before" und "what cannot be measured goes whole only" | auf ext4 ausprobiert, das die Zeit nennt, zu der eine Datei angelegt wurde; ein Dateisystem, das keine nennt, wurde nicht ausprobiert, nur die Regel der Box dafür |
| das Aufräumen folgt keinem Link aus dem Ordner hinaus, den es leert | `room.test.mjs`: "a folder that is swapped for a link while it is emptied" | der Test macht bei jedem Aufräumen einen Tausch, der Reihe nach vor jedem seiner Dateiaufrufe; andere Änderungen während eines Aufräumens sind nicht ausprobiert |
| das Aufräumen endet, obwohl jemand weiterschreibt, und das Ergebnis sagt, was bleibt | `room.test.mjs`: "a clean-up ends although somebody keeps writing", "a clean-up that cannot finish in its time is said in the step's result" und "a step does not keep what it wrote too much of by shutting its folder" | es endet nach 30 s, also kann auch ein Ordner mit sehr vielen Dateien bleiben; dann sagt das Ergebnis das |
| ausgegebene Wörter | `room.test.mjs`: "a step prints up to its limit" | |
| das Protokoll (log), in das er seine Wörter ausgibt | `room.test.mjs`: "a step holds neither the worker's input nor its log" | |
| zwei Schritte zugleich sehen die Ordner des anderen nicht | `calls.test.mjs`: "every step has a filter file of its own" | gemeinsam genutzter Arbeitsspeicher: hier kein Test |
| der Schritt endet an seiner Zeitgrenze, und nichts von ihm läuft weiter | `room.test.mjs`: "the looks at one step do not hold up the time limit of another" zeigt drei Schritte, die an ihren Grenzen beendet wurden; dass nichts weiterläuft: hier kein Test, der Code ist `runCommand` und `CLOSED` in `box/box.mjs` | |

Am 2026-12-25 waren diese Tests auf einem Computer grün: x86_64 mit Linux 6.8 und Node.js 24.22.2. Auf ARM sind sie nicht
gelaufen. Am 2026-12-28 waren die Tests, wie sie in 2.2.2 stehen, auf einem Computer grün, x86_64 mit 2 Prozessoren, Linux 6.8
und Node.js 24.22.2; dort war kein gVisor angegeben, also liefen die Tests hinter gVisor dort nicht. Sie sind für den Commit
eef3cc6 von 2.2.3 am 2026-12-28 zusammen mit allen anderen Tests der Box auf einem anderen Computer gelaufen (x86_64 mit
4 Prozessoren, Linux 6.8, ext4, Node.js 24.22.2, gVisor `release-20261214.0`): 18 von 18 haben bestanden. Von allen 171 Tests
haben dort 170 bestanden, und einer wurde ausgelassen, weil der Header von 32-Bit-ARM auf diesem Computer nicht vorhanden ist.
Am 2026-12-29 sind sie dort für den Commit 462d68b von 3.0.0 wieder gelaufen: 18 von 18 haben bestanden, und von allen 180
Tests haben 179 bestanden, und derselbe eine wurde ausgelassen. Eine Änderung nach diesem Commit braucht einen neuen Lauf: Bis
dahin sind sie für sie nicht gelaufen.

Hier zeigt kein Test, was diese halten: `open` und die kleine VM (Abschnitt 5). Die Tests in `vm/` halten den Starter des
Programms der kleinen VM an dessen Dateien fest; keiner von ihnen startet eine VM.

## 4. Hinter gVisor

gVisor ist ein zweiter Kernel, von anderen Leuten geschrieben, der als gewöhnliches Programm läuft. Dieser Abschnitt sagt, was
es der Box dazugibt, was es nicht dazugibt und was es kostet.

**Was es dazugibt.** Ein Programm hinter gVisor spricht mit gVisors eigenem Kernel und nicht mit dem des Computers
([gVisors Sicherheitsmodell](https://github.com/google/gvisor/blob/master/g3doc/architecture_guide/security.md)). Um deinen zu
erreichen, müsste es zuerst gVisor brechen, und dann stünde es in unserer Box, umgeben vom Netzwerk der geschlossenen Box
(keinem), von ihren Dateien, ihrer Kontrollgruppe und fast ihrem ganzen Filter für Aufrufe. Der Schritt sieht außerdem die
Version deines Kernels nicht mehr, sein Computername ist nicht der deines Computers, und ein Socket in einem Ordner, den er
liest, antwortet ihm nicht.

**Was es nicht dazugibt.**

- Es ist kein Schutz gegen Schwächen des Prozessors selbst, nach dem eigenen Wort seiner Hersteller (dieselbe Seite).
- Ein Loch in gVisor und ein zweites in deinem Kernel, zusammen benutzt, führen hinaus.
- gVisors Programme dürfen deinen Kernel um mehr bitten als ein geschlossener Schritt: `ptrace`, `mount`, `mount_setattr`,
  `umount2`, `pivot_root`, `chroot` und `clone` mit neuen Namensräumen. Sie haben kein Sonderrecht außerhalb der
  Benutzer-Namensräume, die sie machen. Jeder der sieben wird gebraucht: Fehlt einer von ihnen, startet gVisor nicht, und ein
  Test probiert jeden aus. Wer also gVisor gebrochen hat, findet diese Türen deines Kernels offen, die ein geschlossener
  Schritt verschlossen findet.
- Die größte Größe einer Datei und die genaue Zahl der Prozesse hält gVisors Kernel. Dahinter stehen unser Wächter, der
  zusammenzählt, was geschrieben wird (Abschnitt 1), und die Kontrollgruppe, die gVisor das Doppelte der angegebenen Prozesse
  und 64 mehr erlaubt, weil gVisor so viele Programme und Threads braucht, um sie laufen zu lassen.
- Seit 2.2.2 antworten `fallocate` und seine Zwillinge auch gVisors eigenen Programmen mit "not supported", außer bei einem
  gestanzten Loch: Was ein Schritt hinter gVisor von gVisors Kernel reservieren lässt, würden diese Programme von deinem
  Kernel verlangen. Die Tests hinter gVisor sind damit für den Commit eef3cc6 am 2026-12-28 auf einem x86_64-Computer
  gelaufen und haben bestanden (Abschnitt 3). Eine spätere Änderung braucht einen neuen Lauf: Lass `box/gvisor.test.mjs` dort
  laufen, wo gVisor angegeben ist, bevor du dich auf diese Wand verlässt.
- Das `/proc` des Schritts ist gVisors eigenes. Die Abdeckungen aus Abschnitt 1 sind nur für die geschlossene Wand; hinter
  gVisor hat sich nichts geändert.

**Wie es gestartet wird.** Als dein Benutzer, ohne Administrator (root), ohne ein setuid-Programm und ohne `/dev/kvm`, auf
gVisors Plattform `systrap`, die seine Hersteller innerhalb einer VM empfehlen
([gVisors Plattformen](https://github.com/google/gvisor/blob/master/g3doc/architecture_guide/platforms.md)). Seine Dateien
werden über die Pfade gefunden, die du angegeben hast, und über nichts sonst, und nur diese sind in der Box. Die Umgebung
deines Schritts erreicht es über einen Deskriptor und liegt in keiner Datei außerhalb der Box. gVisors Einstellung `directfs`
ist aus: Wäre sie an, könnte ein Schritt einen Ordner verschieben, der einen versteckten Pfad enthält, und der nächste Schritt
fände, was versteckt war.

| Soll halten | Der Test in `box/gvisor.test.mjs` |
|---|---|
| kein Schritt ohne gVisors Dateien oder mit anderen | "without its runtime, or with one that is not what was declared", "a runtime with a file that is missing", "gVisor's files are looked at again" |
| der Schritt sieht gVisors Kernel, nicht deinen | "a step behind gVisor sees gVisor's kernel" |
| keine Datei, die er nicht bekommen hat, kein Dienst, kein Socket, nichts außerhalb seiner Ausgaben, seines eigenen Ordners und seines gemeinsam genutzten Arbeitsspeichers geschrieben; `/dev` ist nur lesbar | "behind gVisor a step finds only what it declared" und "behind gVisor a step writes its outputs, its own folder and its shared memory" |
| ein versteckter Pfad bleibt versteckt, ein Ordner und eine Datei, wie auch immer sein Pfad geschrieben ist | "behind gVisor a step cannot carry a hidden path", "behind gVisor a hidden path that is a file" und "behind gVisor what the caller hides stays hidden however its path is written" |
| eine Liste, die als Text geschrieben ist, wird abgelehnt, und der Schritt läuft nicht | "behind gVisor a list that is written as a text is refused" |
| die Umgebung bleibt innen | "the environment of a step behind gVisor" |
| Arbeitsspeicher, Prozesse, Prozessoren, Speicherplatz, Wörter | "a step behind gVisor is held to" und "the group of a step behind gVisor" |
| sein Ende an der Zeitgrenze, und mit dem Programm, das ihn gestartet hat, ob gemessen oder nicht (Abschnitt 1) | "a step behind gVisor ends at its time limit" |
| nicht mehr von deinem Kernel, als es braucht | "what gVisor may ask of the kernel"; `calls.test.mjs`: "the room gvisor lets gVisor ask" |

**Was für den Schritt anders ist.** Er sieht sich als Administrator (root) von gVisors Kernel, ohne jedes Sonderrecht. Wo nichts
von dem, was der Schritt bekommen hat, unter `/tmp` liegt, gibt gVisor ihm ein eigenes `/tmp` im Arbeitsspeicher: Dort kann er
schreiben, und das wird auf seine Grenze für den Arbeitsspeicher angerechnet. Wo der eigene temporäre Ordner der Box unter
`/tmp` liegt, und das tut er, solange `TMPDIR` keinen anderen Ort nennt, ist das `/tmp` des Schritts nur lesbar. Das wurde
von Hand ausprobiert; hier hält es kein Test. gVisor hat nicht jeden Aufruf von Linux, also kann ein Programm in `closed` laufen und
hier scheitern.

**Was es kostet.** Gemessen am 2026-12-27 auf einem Computer (x86_64, 16 Prozessoren, Linux 6.8, selbst eine virtuelle
Maschine; gVisor `release-20261214.0`), der Median von 7 Läufen, die beiden Wände abwechselnd:

| | `closed` | `gvisor` |
|---|---|---|
| ein Programm, das nichts tut, von Anfang bis Ende | 21 ms | 70 ms |
| Python schreibt und liest 2000 kleine Dateien in seiner Ausgabe | 321 ms | 1579 ms |
| Python rechnet, keine Dateien | 814 ms | 859 ms |
| Arbeitsspeicher der Gruppe des Schritts, während das Programm schläft | 0.6 MB | 16.4 MB |

Der erste Schritt eines Prozesses liest außerdem gVisors Dateien, um sie zu prüfen, hier etwa 150 ms für 167 MB; spätere sehen
nur nach, ob sich die Dateien geändert haben.

Diese Zahlen sind älter als 2.2.2. Seitdem ist das `/proc` eines geschlossenen Schritts abgedeckt, und sein Wächter läuft in
einem Thread, der zwischen den Schritten ruht. Auf einem anderen Computer (x86_64, 2 Prozessoren, Linux 6.8) brauchte ein
geschlossener Schritt, der nichts tut, vorher 16 ms und nachher 30 ms, der Median von 30 Läufen; etwa 12 ms davon sind die
Abdeckungen. Der erste Schritt eines Prozesses wartet etwa 40 ms länger auf seinen Thread, außer wenn der Thread Zeit hatte zu
starten. Die Spalte `gvisor` wurde nicht noch einmal gemessen.

**Was `cost` hier bedeutet.** Der messende Elternprozess der Box sieht nur die Programme, auf die sein eigenes Kind gewartet
hat, und gVisor lässt den Schritt woanders laufen: Bei einem Programm, das 150 MB hielt, sah er 36 MB, und in einem von drei
Läufen einer Rechnung zählte er 117 ms von 905. Darum kommen `cost.cpuMs` und `cost.peakRssKb` hinter gVisor aus der
Kontrollgruppe des Schritts. Sie enthalten gVisors eigenen Anteil, und der Höchstwert ist der Arbeitsspeicher von allem in der
Gruppe zugleich, mit den Dateien, die sie im Arbeitsspeicher behielt; bei einem geschlossenen Schritt ist es das größte
einzelne Programm. Vergleiche die beiden nicht. Ein Kernel ohne `memory.peak` (vor Linux 5.19) gibt keinen Höchstwert.

Es ist nur auf x86_64 gelaufen, mit dieser einen Veröffentlichung (Release) von gVisor. Auf ARM ist es **nicht** gelaufen.
Kein unabhängiger Experte hat es getestet.

## 5. Die kleine VM, was sie brauchen würde

Eine virtuelle Maschine ist ein ganzer Computer aus Software, in deinem Computer. Sie wäre eine dritte, stärkere Wand. Sie ist
hier nicht gebaut; dieser Abschnitt sagt, warum noch nicht, und was sie brauchen würde.

Eine kleine VM würde einem Schritt einen eigenen Kernel geben. Drei Hersteller, nach ihrem eigenen Wort, gelesen im Dezember
2026:

| | Firecracker | Kata Containers | Cloud Hypervisor |
|---|---|---|---|
| Start | bis zu 125 ms bis zum ersten Programm des Gasts, dazu etwa 12 ms für sich selbst ([seine Spezifikation](https://github.com/firecracker-microvm/firecracker/blob/main/SPECIFICATION.md)) | "non-negligible" (nicht zu vernachlässigen), keine Zahl ([sein Entwurf zu den Kontrollgruppen des Computers](https://github.com/kata-containers/kata-containers/blob/main/docs/design/host-cgroups.md)) | bei seinen Herstellern nicht gefunden |
| Zusätzlicher Arbeitsspeicher | bis zu 5 MiB neben dem eigenen Arbeitsspeicher des Gasts, für 1 Prozessor und 128 MiB (dieselbe Spezifikation) | keine Zahl gefunden | keine Zahl gefunden |
| Läuft auf | `/dev/kvm` | QEMU, Cloud Hypervisor, Firecracker, Dragonball oder StratoVirt ([seine Seite über Hypervisoren](https://github.com/kata-containers/kata-containers/blob/main/docs/hypervisors.md)) | `/dev/kvm` |
| Die Einstellungen einer Container-Laufzeitumgebung | nicht berührt | eine neue Laufzeitumgebung wird eingetragen | nicht berührt |
| Zum Herunterladen, x86_64 | 7.8 MB ([v1.19.0](https://github.com/firecracker-microvm/firecracker/releases/tag/v1.19.0), veröffentlicht am 2026-12-17), dazu ein Kernel und eine Platte für das Wurzelverzeichnis | 1047 MB ([4.4.0](https://github.com/kata-containers/kata-containers/releases/tag/4.4.0), veröffentlicht am 2026-11-17) | 7.7 MB ([v55.0](https://github.com/cloud-hypervisor/cloud-hypervisor/releases/tag/v55.0), veröffentlicht am 2026-11-19), dazu ein Kernel und eine Platte |

Keine der drei ist bisher eine Wand der Box. Firecracker passt auf dem Papier am besten: klein, ein Programm, dafür gedacht,
von einem gewöhnlichen Benutzer gestartet zu werden; sein x86_64-Archiv von v1.19.0 hat 7.848.623 Bytes (`docs/tiny-vm.md`,
Teil C). `/dev/kvm` gibt jedem, der es öffnen darf, die Macht, virtuelle Maschinen zu starten. Darum wird es für einen
Benutzer geöffnet, dem sonst nichts gehört, durch einen ACL-Eintrag, nie für eine Gruppe (`docs/tiny-vm.md`, Teil A).
Innerhalb einer VM läuft eine kleine VM verschachtelt: Die Zahlen der Hersteller gelten dort nicht und müssen gemessen werden.
`docs/tiny-vm.md` ist eine Anleitung, um eine von Hand zu starten und ihre Wände zu testen, und sie sagt auch, was davon
gelaufen ist.

Das eigene Programm von Firecracker läuft immer noch auf deinem Kernel, als der Benutzer, der es gestartet hat. Deshalb
startet die Anleitung es durch einen kleinen Starter, `vm/confine.py`. Der Starter benutzt Landlock, einen Teil des Kernels,
mit dem ein Programm Rechte für immer abgibt, und braucht kein root: Hinter ihm öffnet Firecracker die Dateien seiner eigenen
VM und keine andere Datei des Computers. `docs/tiny-vm.md` sagt, was das hält, was es nicht hält, und auf welchem einen
Computer es gesehen wurde. Der Starter ist ein Teil des Experiments. Er macht die kleine VM nicht zu einer Wand der Box.
