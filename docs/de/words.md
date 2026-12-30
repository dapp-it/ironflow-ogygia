# Die Wörter, die diese Texte benutzen

**English:** [../words.md](../words.md)

Was diese Seite ist: eine kurze Erklärung jedes besonderen Worts in den Texten von Ogygia und warum das Wort hier wichtig
ist. Lies sie, wenn dich ein Wort auf einer anderen Seite aufhält. Die Wörter stehen in derselben Reihenfolge wie auf der
englischen Seite; dort ist es die Reihenfolge des Alphabets.

### Administrator, root, sudo

Der Administrator ist der Benutzer eines Computers, der alles darauf ändern darf. Unter Linux heißt dieser Benutzer root,
und `sudo` ist ein Befehl, der eine Zeile als root ausführt. Warum das hier wichtig ist: Ein Fehler, der als root gemacht
wird, kann den ganzen Computer beschädigen, deshalb ruft nichts in diesem Repository `sudo` auf, und die Box läuft als
gewöhnlicher Benutzer.

### ARM, x86_64

Zwei Arten von Prozessoren. Die meisten PCs und Server haben x86_64; ein Raspberry Pi und die meisten Telefone haben ARM.
Ein Programm, das für die eine Art gebaut ist, läuft nicht auf der anderen. Warum das hier wichtig ist: Die Box wurde nur
auf x86_64 getestet.

### Box

Der geschlossene Ort, an dem ein Programm hier läuft. Sie ist kein Ding, das du anfassen kannst: Sie besteht aus Regeln, die
der Kernel deines Computers für dieses eine Programm durchsetzt. Warum das hier wichtig ist: Sie ist das, was dieses
Repository ist.

### bubblewrap

Ein kleines Programm von anderen Leuten (`bwrap`), das ein anderes Programm mit einer eigenen Sicht startet: eigene Dateien,
eine eigene Liste von Prozessen, kein Netzwerk. Warum das hier wichtig ist: Die Box benutzt es, um diese Sicht zu bauen,
deshalb muss es installiert sein.

### Kontrollgruppe (cgroup)

Eine Art, in der der Linux-Kernel zählt und begrenzt, was eine Gruppe von Programmen benutzt: Arbeitsspeicher, Prozessoren,
die Zahl der Prozesse. Warum das hier wichtig ist: Die Box steckt jeden Schritt in eine eigene Kontrollgruppe, und so werden
die Grenzen durchgesetzt.

### Angaben

Was du für einen Schritt aufschreibst, bevor er läuft: was er lesen darf, wohin er schreiben darf, seine Grenzen und seine
Wand. Warum das hier wichtig ist: Was nicht in den Angaben steht, bekommt das Programm nicht.

### Doktor

Das Programm `box/doctor.mjs`. Es sieht sich deinen Computer an und sagt, eine Zeile für jeden Teil, was die Box braucht und
ob es da ist. Warum das hier wichtig ist: Es sagt dir mit Namen, was fehlt, bevor irgendetwas anderes scheitert.

### Beleg-Ordner

Ein Ordner von dir, in dem Schritte hinterlassen, was sie gemacht haben. Warum das hier wichtig ist: Du nennst ihn einmal,
und `{evidence}/` in den Angaben eines Schritts zeigt hinein.

### Filter (seccomp)

Eine Liste, in den Kernel geladen, die sagt, welche Systemaufrufe ein Programm machen darf. seccomp ist der Name des Kernels
dafür. Warum das hier wichtig ist: Die Box lehnt die Aufrufe ab, die kein Schritt braucht, sodass weniger Türen in den
Kernel offen sind.

### Untergrenze

Die Menge an freiem Speicherplatz, die die Box für alle anderen freihält. Solange weniger frei ist, beendet sie jeden
Schritt. Warum das hier wichtig ist: Eine volle Platte hält den ganzen Computer an, nicht nur die Box.

### gVisor

Ein Kernel, von anderen Leuten geschrieben, der als gewöhnliches Programm läuft. Ein Programm hinter gVisor bittet gVisor um
alles und nicht den Kernel deines Computers. Warum das hier wichtig ist: Es ist die stärkere der zwei Wände, und du holst es
selbst.

### Kernel

Der Kern eines Betriebssystems. Jedes Programm muss den Kernel um alles bitten, was außerhalb von ihm selbst liegt: eine
Datei, Arbeitsspeicher, das Netzwerk, die Uhrzeit. Warum das hier wichtig ist: Die Box besteht aus Regeln, die der Kernel
durchsetzt, und ein Fehler im Kernel ist ein Loch in der Box.

### Grenze

Das Höchste, was ein Schritt von einer Sache benutzen darf: Arbeitsspeicher, Prozessoren, Prozesse, Speicherplatz, ausgegebene
Wörter, Zeit. Warum das hier wichtig ist: Ein Schritt, der über eine Grenze geht, wird gebremst oder beendet.

### Link (symbolischer Link)

Eine Datei, die nur ein Wegweiser zu einer anderen Datei oder einem anderen Ordner ist. Wer den Link öffnet, bekommt das,
worauf er zeigt. Warum das hier wichtig ist: Ein Programm kann unter seinen Ergebnissen einen Link hinterlassen, der auf
eine Datei von dir zeigt, deshalb nennt die Box solche Links, und das Leseprogramm `box/result.mjs` folgt keinem.

### Benannte Pipe

Eine Datei, durch die zwei Programme miteinander sprechen. Wer sie zum Lesen öffnet, wartet, bis jemand schreibt. Warum das
hier wichtig ist: Ein Programm kann eine unter seinen Ergebnissen hinterlassen, und ein Leseprogramm, das sie öffnet, würde
für immer warten.

### Namensraum

Eine eigene Sicht, die der Kernel einem Programm gibt: seine eigene Liste von Prozessen, sein eigenes Netzwerk, seine
eigenen Dateien. Warum das hier wichtig ist: So versteckt die Box den Rest des Computers vor einem Schritt.

### Ausgabe

Eine Datei oder ein Ordner, in den ein Schritt schreiben darf. Alles andere ist für ihn nur lesbar. Warum das hier wichtig
ist: Die Ausgaben sind der einzige Ort, an dem die Ergebnisse eines Schritts sein können, und sie sind Dateien eines
Fremden, bis du sie dir angesehen hast.

### /proc

Ein Ordner, der keine echten Dateien enthält: Der Kernel antwortet dort mit Tatsachen über den Computer und seine Programme.
Warum das hier wichtig ist: Einige dieser Tatsachen beschreiben den ganzen Computer, deshalb deckt die Box die meisten davon
für einen geschlossenen Schritt ab.

### Lesepfad

Eine Datei oder ein Ordner, den ein Schritt lesen und nicht ändern darf. Warum das hier wichtig ist: Ein Schritt kann jede
Datei darin lesen, nenne also nur, was das Programm braucht.

### Veröffentlichung (Release), Tag

Ein Tag (Markierung) ist ein Name, der an genau einem Zustand des Codes festgemacht ist. Eine Veröffentlichung (Release) ist
ein Tag mit einer gepackten Kopie des Codes, die Leute herunterladen können. Warum das hier wichtig ist: Die erste
Veröffentlichung von Ogygia ist 3.1.1, erschienen am 2026-12-30; die Versionen davor haben keinen Tag.

### Laufzeitumgebung (runtime)

Die eigenen Programme und Bibliotheken des Systems, die ein Programm braucht, um überhaupt zu laufen, wie `/usr` und `/bin`.
Warum das hier wichtig ist: Du nennst sie, und der Schritt darf sie lesen und sonst nichts vom System.

### Schritt

Ein Lauf eines Programms in der Box, mit seinen Angaben. Warum das hier wichtig ist: Jede Regel und jede Grenze gilt für
einen Schritt.

### Systemaufruf

Eine Frage, die ein Programm dem Kernel stellt: Öffne diese Datei, gib mir Arbeitsspeicher, starte ein Programm. Warum das
hier wichtig ist: Es gibt mehrere hundert davon, und jeder, den ein Schritt machen darf, ist ein Weg, auf dem er den Kernel
erreichen kann.

### Test, grün und rot

Ein Test ist ein kleines Programm, das eine Sache ausprobiert und sagt, ob sie so lief, wie sie sollte. Grün heißt, jeder
Test hat bestanden, rot heißt, mindestens einer ist gescheitert. Warum das hier wichtig ist: Jeder Test zeigt eine Sache,
auf dem Computer, auf dem er läuft, und nichts weiter.

### Stufe

Eine Gruppe von Tests nach dem, was sie brauchen. Stufe 1 braucht nur Node.js. Stufe 2 braucht einen Computer, auf dem die
Box laufen kann. Warum das hier wichtig ist: Auf einem Computer, der die Box nicht bauen kann, läuft nur Stufe 1, und dieser
Lauf hat keine Wand getestet.

### Virtuelle Maschine (VM)

Ein ganzer Computer aus Software, der in einem echten läuft, mit einem eigenen Kernel. Warum das hier wichtig ist: Sie wäre
eine stärkere Wand als die Box, und sie ist hier nicht gebaut.

### Wand

Was zwischen einem Schritt und deinem Computer steht. Es gibt drei Namen: `closed`, `gvisor` und `open`. Warum das hier
wichtig ist: Jeder Schritt nennt seine Wand, und wo diese Wand nicht gebaut werden kann, läuft der Schritt nicht.
