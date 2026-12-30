# Liste der Änderungen

**English:** [../../CHANGELOG.md](../../CHANGELOG.md)

Was diese Seite ist: die Liste dessen, was sich von einer Version zur nächsten geändert hat, damit du sehen kannst, was dir
eine neuere Version gibt und was sie dir nimmt, bevor du sie nimmst.

Jede Version dieses Repositorys, die neueste zuerst. Eine Veröffentlichung (Release) ist ein signierter Tag `v<version>` in
diesem Repository. Die erste Veröffentlichung ist 3.1.1, erschienen am 2026-12-30. Die Versionen davor haben hier keinen
Tag; die ältesten von ihnen wurden gemacht, bevor dieses Repository öffentlich war. Ab 3.1.2 hat der Eintrag jeder
Veröffentlichung eine Zeile, die mit „Die Wände, vor dieser Veröffentlichung von Hand getestet“ beginnt: Die Regel steht in
[README.md](README.md), „Vor einer Veröffentlichung“.

## 3.1.2 (not yet on main)

Diese Version korrigiert Texte und schreibt zwei Regeln auf. Die Box in `box/` und der Starter `vm/confine.py` haben sich
nicht geändert. Von den bekannten Problemen von 3.0.1 weiter unten gilt #32 weiter; #34 ist geschlossen, wie der letzte
Punkt hier sagt.

Warum 3.1.2: Texte werden korrigiert, und Tests halten sie daran fest; es gibt nichts Neues zu benutzen.

- Korrigiert: Vier Texte sagten noch, dass keine Veröffentlichung erschienen ist: diese Seite, `INSTALL.md`, `SECURITY.md`
  und `docs/words.md`, jeder mit seiner deutschen Seite. Jetzt gibt es eine. Der Eigentümer hat am 2026-12-30 den
  signierten Tag `v3.1.1` gepusht, `release.yml` lief zum ersten Mal und endete gut, GitHub hat die Signatur des Tags
  bestätigt, und der Entwurf enthielt `ironflow-ogygia-3.1.1.tar.gz` und `SHA256SUMS`; der Eigentümer hat ihn
  veröffentlicht. Die Texte nennen jetzt 3.1.1 als die erste Veröffentlichung. Die gepackte Datei von 3.1.1 selbst enthält
  noch den alten Satz (#2).
- `SECURITY.md` sagt klar, welche Veröffentlichung Sicherheitskorrekturen bekommt: nur die neueste. Ältere bekommen keine;
  wer eine ältere benutzt, aktualisiert auf die neueste.
- Neue Regel, in `README.md`, „Vor einer Veröffentlichung“: Die Tests, die die Wände der Box brauchen, werden vor jeder
  Veröffentlichung von Hand ausgeführt, auf einem Computer, der bubblewrap und eine Kontrollgruppe hat, mit
  `run env OGYGIA_TIER=2 node --test box/*.test.mjs`. Das Ergebnis kommt in den Eintrag dieser Version auf dieser Seite,
  als eine Zeile: bestanden, fehlgeschlagen und übersprungen, der Computer und die Version von Node.js. GitHubs eigene
  Läufe testen weiter keine Wand, und zwischen zwei Veröffentlichungen kann eine Änderung, die eine Wand bricht, dort grün
  bleiben (#27).
- Tests: Zwei weitere Tests in `box/example.test.mjs` halten diese Seiten, in beiden Sprachen, an all dem fest: Keine darf
  sagen, dass es keine Veröffentlichung gibt, das Changelog nennt die erste, `SECURITY.md` sagt, welche Veröffentlichung
  Korrekturen bekommt, die README nennt den Befehl, und eine Version dieser Seite, die ihr Datum hat und die Zeile mit dem
  Ergebnis der Wände nicht, ist rot. Jeder war rot, bevor sein Text da war.
- Das Issue #34 ist geschlossen, und seine Ursache wurde nicht gefunden. Am 2026-12-29 endete die Prüfung auf Node.js
  18.15.0 auf GitHub einmal nicht. Jeder Lauf dieser Prüfung seitdem hat geendet, 22, als dies geschrieben wurde. An diesem Tag
  liefen die Tests auf unserem Computer (x86_64, Linux 6.8) 50-mal hintereinander auf Node.js 18.15.0, jedes Mal zweimal:
  alle Tests mit angegebenem gVisor und Firecracker (207 bestanden, 0 fehlgeschlagen, 2 übersprungen, 110 bis 113
  Sekunden), und dann so, wie GitHubs Prüfung sie ausführt, die Box auf Stufe 1 und der Starter ohne jede Angabe (119
  bestanden, 0 fehlgeschlagen, 90 übersprungen, 14 Sekunden). Alle 100 Läufe endeten, und keiner war rot. Der Workflow
  behält seine Grenze von zehn Minuten: Ein Lauf, der nicht endet, ist dort rot und zeigt, welche Programme noch liefen.

## 3.1.1 (2026-12-30)

Diese Version repariert die Anleitung für die kleine VM, `docs/tiny-vm.md`. Die Box in `box/` und der Starter
`vm/confine.py` haben sich nicht geändert. Die kleine VM bleibt ein Experiment und ist keine Wand der Box. Die bekannten
Probleme von 3.0.1 weiter unten gelten weiter.

Warum 3.1.1: Eine Anleitung wird repariert, und Tests halten sie daran fest; es gibt nichts Neues zu benutzen.

- Repariert in der Anleitung: Ein beendetes `timeout` ließ die VM weiterlaufen. `timeout` ist das erste Programm der
  Startzeile und wacht über die Zeit der VM. Gesehen am 2026-12-29 mit einem Gast, der nicht endet: Nach `kill -KILL` für
  `timeout` waren `unshare` und Firecracker 94 Sekunden später noch da, über die 60 Sekunden hinaus, bis Firecracker von
  Hand beendet wurde. Teil W, der Befehl ohne VM, tat dasselbe. Die Startzeilen der Teile E und W haben jetzt
  `setpriv --pdeathsig KILL --` gleich hinter `timeout`: Der Kernel beendet alles Folgende, sobald `timeout` stirbt. Mit
  dieser Zeile war 0,05 s nach dem `kill` nichts übrig. Teil B prüft, dass `setpriv` da ist (#36).
- Neu in der Anleitung: Wand 13 in Teil F, „Nichts bleibt übrig, wenn ein Prozess des Starts beendet wird“. Einmal gesehen,
  auf demselben Computer wie zuvor: Nach einem `kill` von `timeout`, von `unshare` und von Firecracker selbst war kein
  Prozess und kein Namensraum des Starts übrig, keine Datei des Benutzers der VM lag außerhalb seines Home-Ordners, der
  Arbeitsordner und die Platte waren wie vorher, und die VM startete wieder. Nach einem beendeten `cat` oder einer
  beendeten Shell, die die Zeile gestartet hatte, lief die VM weiter, bis `timeout` sie nach etwa 65 Sekunden beendete.
  Eines bleibt, bei einer anderen VM als der der Anleitung: Eine VM mit einem vsock-Gerät lässt ihre Socket-Datei zurück,
  und der nächste Start mit demselben Pfad schlägt fehl, bis die Datei entfernt ist (#36).
- Neu in der Anleitung: Der Start der VM, Teil E, begrenzt die Zahl der Prozesse mit `--nproc=64`, wie Teil W es schon
  tat. Vorher konnte Firecracker auf dem Host so viele Prozesse und Threads starten, wie sein Benutzer darf. Zwei Dinge
  wurden zuerst herausgefunden, am 2026-12-29. Die Grenze hält für root im Benutzer-Namensraum der VM: Ein Programm, das
  Prozesse oder Threads ohne Ende startete, hörte bei der Zahl auf, und ohne die Grenze hörte es nicht auf. Und eine VM
  sind sechs Threads (`timeout`, `unshare`, `cat` und drei von Firecracker): Mit der einen Shell, die sie startet, startete
  die VM mit einer Grenze von 7 und nicht mit 6, und zehn VMs gleichzeitig starteten mit 64. Die Grenze zählt jeden Thread
  des Benutzers der VM auf dem ganzen Computer. Wand 14 in Teil F zeigt es, mit einem Fall, in dem die Prüfung
  fehlschlägt. Die Obergrenze für den Speicher von Firecracker auf dem Host ist weiter offen (#24).
- Tests: Zwei weitere Tests in `vm/confine.test.mjs` halten beide Startzeilen der Anleitung, in beiden Sprachen, an der
  Zeile mit `setpriv` und an `--nproc=64` fest. Jeder war vor seiner Reparatur rot. GitHubs Untergrenze für diese Tests
  steigt von 14 auf 16.

## 3.1.0 (2026-12-29)

Diese Version bringt ein Programm für das Experiment mit der kleinen VM: einen Starter, der Firecracker die Dateien seiner
eigenen VM öffnen lässt und keine andere Datei des Computers. Die Box in `box/` hat sich nicht geändert. Die kleine VM bleibt
ein Experiment und ist keine Wand der Box. Die bekannten Probleme von 3.0.1 weiter unten gelten weiter.

Warum 3.1.0: Etwas Neues ist dazugekommen, und niemand, der die Box benutzt, muss etwas ändern.

- Neu: `vm/confine.py`, der Starter der kleinen VM. `docs/tiny-vm.md` führte als Lücke auf, dass der Firecracker-Prozess
  immer noch jede Datei des Computers sieht, die sein Benutzer lesen darf. Der Starter nimmt sich selbst das Recht, irgendeine
  Datei zu öffnen außer denen, die die Konfiguration der VM nennt, und wird dann zu Firecracker. Er benutzt Landlock, braucht
  kein root und nur die eigene Bibliothek von Python. Er braucht Landlock in der Version 3 (Linux 6.2): Auf einem älteren
  Kernel startet er nichts und sagt, warum, und es gibt keinen Schalter, um ohne das weiterzumachen. `abi` fragt den Kernel
  nach seiner Version, `start` startet die VM, und `try` zeigt für jeden Pfad, dass er vorher gelesen werden konnte und
  danach abgelehnt wird (#22).
- Was gesehen wurde, auf einem Computer am 2026-12-29 (x86_64, Linux 6.8 mit Landlock in der Version 4, KVM verschachtelt,
  Firecracker v1.19.0): Die VM der Anleitung startete hinter dem Starter, Teil E mehr als dreimal, jedes Mal mit einmal
  `TINYVM-READY` und `exit=0`. Die Wände 1 bis 12 der Anleitung hielten, Wand 5 diesmal mit beiden Hälften. Mit `strace`
  gelesen, fragte Firecracker nach fünf Dateien: `/etc/localtime` (hinter dem Starter abgelehnt: Sie ist keine Datei der VM),
  seine Konfiguration, den Kernel, die Platte und `/dev/kvm`. Nach `/dev/kvm` öffnete es keine mehr. Mit Firecracker selbst:
  Eine Konfiguration, die `/etc/passwd` als zweite Platte nannte, wurde ohne den Starter geöffnet, und der Gast bekam die
  Datei; hinter dem Starter endete dasselbe Öffnen mit „Permission denied“, und keine VM startete. Ein Start kostet hinter
  dem Starter etwa 0,04 s mehr.
- Was der Starter nicht hält, wie die Anleitung jetzt sagt: Firecracker kann immer noch erfahren, dass es eine Datei gibt,
  und ihre Größe und Zeiten; es kann immer noch mit einem Dienst sprechen, über einen Socket im Dateisystem, der Benutzer
  der VM darf also keinen Socket bekommen, der ihm antwortet, vor allem nicht den von Docker; ein Loch im Kernel führt daran
  vorbei; und kein unabhängiger Fachmensch hat ihn getestet. Landlock hindert ein Programm auch nicht daran, die Rechte,
  Zeiten oder erweiterten Attribute von Dateien desselben Benutzers zu ändern: Öffnen lässt sich die Datei trotzdem nicht,
  und heute lehnt Firecrackers eigener Filter für Systemaufrufe diese Aufrufe ab. Und Steuerzeichen, die die VM ausgibt,
  erreichen das Terminal durch `cat`. Nicht ausprobiert: eine VM hinter dem Starter auf einem Kernel mit Landlock in der
  Version 5 oder neuer, wie ihn Debian 13 hat; Debian selbst; und ARM.
- Der Starter kommt aus einem Entwurf des Eigentümers. Vier Dinge kamen nach dem Lesen dazu. Er lehnt ein Terminal als seine
  Ausgabe ab: Was vorher offen ist, bleibt hinter Landlock offen, und aus einem Terminal, das die Ausgabe eines Programms
  ist, kann auch gelesen werden; die Anleitung schickt die Ausgabe deshalb durch `cat`. Er lehnt eine Konfiguration ab, mit
  der die VM ihre eigene Konfiguration oder ihr Programm schreiben könnte, denn die entscheiden über den nächsten Start. Er
  lehnt dasselbe für den Kernel und eine initrd ab, als Platte oder als Protokoll: Was der Gast dort schreibt, bootet die
  nächste VM. Und er lehnt eine Datei unter zwei Namen ab, deren Rechte sich addieren würden. Jedes hat einen Test, der
  ohne es rot ist.
- `docs/tiny-vm.md`: Teil B prüft auf Landlock; Teil E startet Firecracker durch den Starter, sagt, wie der Benutzer der VM
  die Datei bekommt und ihre sha256 prüft, und was die Ablehnungen des Starters bedeuten; Teil F hat eine Wand 12, „Die
  Dateien des Computers sind für Firecracker weg“, mit einem Fall, in dem die Prüfung NO sagt; ein neuer Teil sagt, was der
  Starter hält und was nicht. Die Anleitung verlangt jetzt Debian 13, oder Debian 12 mit einem Kernel 6.2 oder neuer: Der
  eigene Kernel 6.1 von Debian 12 ist für den Starter zu alt. Sie sagt, dass sie zweimal ausgeführt wurde. Neu:
  `vm/README.md`.
- Tests: `vm/confine.test.mjs`, 16 Tests. Auf dem Computer oben haben alle 16 bestanden, mit angegebenem Firecracker
  (`OGYGIA_FIRECRACKER`); ohne das bestehen 14, und 2 werden mit diesem Grund übersprungen. Wo der Kernel kein Landlock hat,
  werden die Tests, die es brauchen, übersprungen und sagen das. `box/tiers.mjs` hat für sie einen Export mehr, `VM`: Mit
  `OGYGIA_TIER=1` werden sie ausgelassen. Zwei der Tests halten die Anleitung an der sha256 des Starters fest und GitHubs
  Untergrenze an der Zahl dieser Tests.
- Keine kompilierte Python-Datei gehört zu diesem Repository. Eine wurde auf `dev` aus Versehen committet,
  `vm/__pycache__/`, und entfernt, bevor diese Version auf `main` kam. `.gitignore` nennt jetzt `__pycache__/` und `*.pyc`,
  und ein Test in `box/example.test.mjs` ist rot, wenn git eine solche Datei auflistet.
- Auf GitHub führen jetzt beide Prüfungen auch die Tests des Starters aus, mit einer eigenen Untergrenze (14) und ohne
  `OGYGIA_TIER`, sodass jeder Test den Kernel des Runners selbst fragt. Die Untergrenze 60 der Box ist unverändert. Die
  Grenze von zehn Minuten gilt jetzt für alle Tests zusammen. Die Zeilen, die sagten, die kleine VM habe keine Tests, sind
  korrigiert. `release.yml` packt auch `vm/` ein. Gesehen für den Commit 047f944: Der Kernel von GitHubs Runner spricht
  Landlock in der Version 8, und in beiden Prüfungen haben 14 der Tests des Starters bestanden, und 2 wurden übersprungen,
  weil Firecracker fehlt. Sie starten keine VM.

## 3.0.1 (2026-12-29)

Diese Version repariert Tests und Texte. An der Box selbst hat sich eines geändert: die Worte der Zeile des Doktors über
Node.js. Keine Wand, keine Grenze und keine Prüfung der Box hat sich geändert.

**Bekannte Probleme (Known issues):**

- 3.0.1 ist noch nicht auf einem installierten Ubuntu 22.04 gelaufen. Die Tests dieser Version liefen nur auf Ubuntu 24.04:
  auf unserem Computer (ein Container, Linux 6.8) und, soweit sie keine Box brauchen, auf GitHubs Runner. Was ein Benutzer
  auf einem installierten Ubuntu 22.04 gesehen hat, wurde für 3.0.0 gesehen und steht unten bei den bekannten Problemen
  von 3.0.0.
- Drei Tests waren einmal auf einem installierten Ubuntu 22.04 rot, im ersten von zwei Läufen für 3.0.0 (unten), und die
  Ursache ist nicht bekannt. Auf Ubuntu 24.04 (Linux 6.8) haben wir versucht, sie unter Last wieder rot zu sehen, mit 3
  ganzen Läufen und 48 Läufen der drei Tests, und es ist nicht gelungen. Issue #32 bleibt offen: Wenn du einen von ihnen
  rot siehst, trage bitte seine Ausgabe, deinen Kernel und dein Dateisystem dort ein.
- Auf GitHub endete die Prüfung `tests (Node.js 18.15.0)` einmal nicht, und die Ursache ist nicht bekannt. Von ihren ersten
  drei Läufen endeten zwei gut; der dritte lief, bis GitHub den Job beendete. Seitdem beendet der Workflow Tests, die nicht
  enden, und zeigt, was noch lief (unten); der nächste solche Lauf nennt also seinen Test. Issue #34 bleibt offen.

Was sich geändert hat:

- Auf Node.js 18.15.0, dem ältesten, das die Box nimmt, sehen die Tests jetzt so viel an wie auf einem neueren, und keiner
  ist dort rot. Drei Stellen listeten einen Ordner mit `readdirSync(dir, { recursive: true })` auf. Ein Node.js vor 18.17
  übergeht `recursive` ohne ein Wort und listet nur die oberste Ebene des Ordners auf; der Test eines Ordners, der gegen einen
  Link getauscht wird, und die vier Tests, die zusammenzählen, was ein Aufräumen übrig ließ, sahen dort also weniger und
  blieben grün. Der Test „the environment of a step behind gVisor stands on no command line, in no program outside the box
  and in no file outside it“ war dort in seinem eigenen Code rot (`Dirent.parentPath` fehlt), bevor er etwas verglich. Alle
  drei benutzen jetzt einen eigenen Gang durch den Ordner, `below()` in `box/walls.fixture.mjs`, und zwei neue Prüfungen sind
  rot, wenn ein Blick an der obersten Ebene endet. Das war ein Fehler der Tests, nicht einer Wand. Am 2026-12-29 liefen der
  Doktor und alle Tests einmal auf 18.15.0: 181 Tests, 179 bestanden, keiner schlug fehl, 2 übersprungen; `INSTALL.md` sagt,
  wo. Die Texte und die node-Zeile des Doktors sagen nicht mehr, dass die Tests nur auf 24 liefen. 18.15.0 bleibt die älteste
  Version: Das hat der Eigentümer entschieden. GitHub führt die Tests jetzt auch auf genau 18.15.0 aus, als eigene Prüfung
  (Check) `tests (Node.js 18.15.0)`, neben der Prüfung `tests` auf Node.js 24, deren Name bleibt, weil die Regeln von `main`
  ihn verlangen. `INSTALL.md` sagt, dass Node.js 18 von seinen Herstellern keine Sicherheitskorrekturen mehr bekommt (seit
  2025-04-30), und empfiehlt 24. Ein neuer Test hält `ci.yml` und beide Seiten daran (#14).
- Der Teil für den Raspberry Pi in `INSTALL.md` empfiehlt Node.js 24 nicht mehr für jeden Pi. nodejs.org hat keine Fassung
  `linux-armv7l` von 24 oder 26; für 32-Bit-Programme (armhf) empfiehlt der Teil deshalb 22, dessen neueste Veröffentlichung
  eine hat und das bis 2027-04-30 Korrekturen bekommt; für 64-Bit-Programme (arm64) empfiehlt er 24. Der Satz, der sagte, das
  sei nicht geprüft worden, ist ersetzt: Es wurde am 2026-12-29 geprüft. An diesem Tag liefen unsere Tests einmal auf Node.js
  22.24.0, auf x86_64 mit angegebenem gVisor: 188 Tests, 186 bestanden, keiner schlug fehl, 2 übersprungen. Das „nimm also 24,
  wenn du kannst“ der README nennt jetzt auch 22 für einen Raspberry Pi mit 32 Bit.
- Auf einem Computer ohne `flock` (util-linux) waren drei Tests der Platzansprüche rot, und die Ausgabe des ersten sagte nur
  „expected 'function', actual 'undefined'“. Sie brauchen die Sperre, unter der die Box den Platz ihrer Schritte zählt, und
  keine Wand. Sie werden dort jetzt ausgelassen, mit einem Grund, der `flock` und die Ordner nennt, in denen die Box gesucht
  hat (`FLOCK` in `box/tiers.mjs`); der Workflow kennt diesen Grund. Mit `OGYGIA_TIER=2` laufen sie weiter und sind rot, wie
  bei jedem fehlenden Teil, und der erste gibt jetzt den eigenen Satz der Box aus, der `flock` nennt. Ein neuer Test führt
  die drei auf beide Arten mit einem Ordner von Programmen aus, in dem kein `flock` liegt. Die Box hatte schon vorher recht
  und ist unverändert: Sie lehnt ab und sagt, warum (#29).
- Der Test „outputs that cannot be watched are said before a step runs, and a folder is removed whatever lies in it“ startet
  kein `python3` mehr. Er war rot, wo `python3` fehlt, obwohl er keine Wand ausprobiert. Er baut seinen Ordner, 400 Ordner
  tief, jetzt mit Node.js selbst, Schritt für Schritt, und prüft, dass der Ordner tiefer ist, als ein Pfad benennen kann. Ein
  neuer Test führt ihn dort aus, wo `PATH` einen einzigen leeren Ordner nennt. Noch ein Test der Stufe 1 braucht ein
  Programm: „a named pipe a step left is refused at once“ in `box/result.test.mjs` braucht `mkfifo` (coreutils), weil Node.js
  allein keine Pipe anlegen kann. Ohne `mkfifo` war er rot. Er wird dort jetzt ausgelassen, mit einem eigenen Grund, der
  `mkfifo` nennt (`MKFIFO` in `box/tiers.mjs`), und der Workflow kennt diesen Grund. Mit `OGYGIA_TIER=2` läuft er weiter und
  ist rot und sagt „mkfifo (coreutils) makes the pipe“. Ein neuer Test führt ihn auf beide Arten dort aus, wo `PATH` einen
  einzigen leeren Ordner nennt (#12).
- `INSTALL.md`, Teil 3 der Anleitung für den Raspberry Pi, sagt jetzt neben seiner Zeile
  `export OGYGIA_LEAVE_FREE=1073741824`, wie groß die Untergrenze sein muss: mindestens das Doppelte des `diskMb` aller
  Schritte zusammen, die gleichzeitig laufen, in Bytes. Unter 1 GiB sind das zusammen 512 MB (ein Schritt mit 500 MB oder
  zwei mit 256 MB; ein zweiter Schritt mit 500 MB wird abgelehnt), unter 2 GiB zusammen 1024 MB (zwei Schritte mit 500 MB).
  Die Regel stand dort schon, in einem langen Satz ohne Zahl. Die Box ist unverändert. Zwei neue Tests halten die Box an diese
  Summen und beide Seiten an diese Zahlen (#17).
- Kein Test baut mehr Programmtext aus Werten zusammen. Sechzehn Stellen in `box/box.test.mjs`, `box/room.test.mjs`,
  `box/gvisor.test.mjs` und `box/doctor.test.mjs` starten ein eigenes Node.js mit einem kurzen Programm. Sie schrieben Werte
  mit `JSON.stringify` in den Text dieses Programms: die Adresse von `box.mjs`, Ordner, die Angaben eines Schritts. Der
  Code-Scan von GitHub meldete 11 davon als „Improper code sanitization“. Die Werte waren die eigenen der Tests, darüber war
  also nichts zu erreichen; aber das Muster taugt nicht zum Abschreiben. Jeder Programmtext ist jetzt eine Konstante, und
  seine Werte kommen als ein einziges JSON-Argument danach hinein, gelesen mit `JSON.parse(process.argv[1])` (`withValues` in
  `box/walls.fixture.mjs`). Ein neuer Test hält jede Testdatei daran und zeigt, dass Werte mit Anführungszeichen und
  Zeilenumbrüchen so ankommen, wie sie waren. Jede Prüfung dieser Tests ist geblieben; keine Unterdrückung wurde hinzugefügt,
  und die Einstellungen des Scans sind unberührt. Der Scan läuft bei einem Pull Request nach `main`; seine Antwort auf diese
  Änderung kommt also erst mit dem Pull Request dieser Version und war nicht bekannt, als dies geschrieben wurde.
- Die Anleitung für die kleine VM, `docs/tiny-vm.md`, wurde jetzt einmal ausgeführt: die Teile A bis F und Teil H am
  2026-12-29, in einem Container auf einem Computer, der selbst eine VM ist (x86_64, AMD, Linux 6.8). Root wurde für Teil A
  benutzt, für die eine Zeile von Wand 5 und für die letzten Zeilen von Teil H. Der Start ohne root hat geklappt, und die
  Wände 1 bis 11 hielten; von Wand 5 wurde nur die erste Hälfte ausgeführt, das Recht auf `/dev/kvm` wurde also weggenommen
  (Teil E endet dann mit „Permission denied“) und nicht zurückgegeben. Teil H hat aufgeräumt, wie die Anleitung es sagt, und
  die Anleitung sagt jetzt, was zu sehen war. Teil G wurde nicht ausgeführt. Drei
  Fehler der Anleitung sind repariert: In Teil A fehlte `apt-get update`, Teil W versprach `pids=3`, wo 4 zu sehen waren, und
  das `ps` von Wand 1 schnitt den Namen des Benutzers zu `sandbox+` ab. Ein neuer Teil, „Was sie kostet, einmal gemessen“,
  hat die ersten gemessenen Zahlen, jede der Median aus 7 Läufen: etwa 1,2 s bis zur ersten Zeile des Gastes, 52 MiB je VM,
  fast keine Rechenzeit für eine VM, die schläft, zehn VMs bereit nach 3,6 s. All das ist verschachteltes KVM, ein Computer,
  der keine VM ist, wird also andere Zahlen zeigen. Die kleine VM ist weiterhin nicht gebaut, und kein Code hat sich geändert
  (#20).
- Die README sagt, was GitHub wirklich ausführt: bei einem Pull Request nach `main` und bei einem Push nach `main` die Tests und
  den Code-Scan von CodeQL, bei einem Push nach `dev` nur die Tests. Bisher sagte sie, dass nur die Tests laufen. Sie sagt
  auch, was der Code-Scan ist: GitHubs Standardeinrichtung von CodeQL, die keine Datei hier beschreibt, deren Version GitHub
  wählt und die, was sie findet, in das Code-Scanning des Repositorys schreibt. Der Satz über gebundene Actions und darüber,
  wer schreiben darf, spricht jetzt nur von den zwei Workflow-Dateien. Die Entscheidung, dass CodeQL bleibt, ist die des
  Eigentümers (#18).
- Auf GitHub haben die Tests jetzt eine eigene Grenze, zehn Minuten, weit unter den 20 Minuten des Jobs. Tests, die nicht
  enden, sind an dieser Grenze rot, und der Schritt zeigt, welche Programme noch liefen, welche Dateien jedes `node` davon
  offen hielt und welche Tests schon geendet hatten. Der Grund: Am 2026-12-29 endete die Prüfung `tests (Node.js 18.15.0)`
  nicht, bei einem Commit, der nur Texte änderte. GitHub beendete den Job nach 20 Minuten, und sein Protokoll nannte keinen
  Test, weil der Schritt die Ausgabe der Tests erst am Ende zeigt. Beim Commit davor hatte dieselbe Prüfung gut geendet. Die
  Ursache ist noch nicht bekannt, und 31 Läufe auf Node.js 18.15.0 auf einem anderen Computer endeten alle (#34).

## 3.0.0 (2026-12-29)

Diese Version benennt Dinge um, und die Installationsanleitung bekommt einen neuen Teil. Die Box tut, was sie in 2.2.3 tat,
mit einer Reparatur: wann ein Link in den Ausgaben eines Schritts `old` heißt. Die anderen Reparaturen sind Reparaturen von
Tests.

Dieses Repository benutzt jetzt nur noch seine eigenen Namen. Die Namen, die ein früheres Projekt hinterlassen hat, sind weg.

**Breaking (nicht abwärtskompatibel):**

- Die Variable, in der ein Schritt seinen Beleg-Ordner findet, heißt jetzt `OGYGIA_OUT`. Bis 2.2.3 hieß sie `LAB_OUT`. Ein
  Programm in einem Schritt, das die alte Variable liest, muss geändert werden: Die Box setzt sie nicht mehr. Ein Aufrufer, der
  die neue Variable weitergibt oder angibt, wird mit demselben Satz abgelehnt wie bei `TMPDIR`, denn die Box setzt beide allein.
  Der alte Name ist jetzt ein gewöhnlicher Name: Die Box setzt ihn nicht und lehnt ihn nicht ab.
- Der Name der Kontrollgruppe eines Schritts beginnt jetzt mit `ogygia-step-` (`GROUP` in `box/limits.mjs`). Ein Programm von
  dir, das diese Gruppen an ihrem Namen findet, muss geändert werden. Eine Gruppe, die eine Box vor 3.0.0 zurückgelassen hat,
  trägt den früheren Namen; weder der erste Runner noch `cleared` entfernt sie also: Tu das selbst (`rmdir`), solange keine
  ältere Box läuft.

**Bekannte Probleme (Known issues):**

- Auf einem installierten Ubuntu 22.04 (Linux 5.15, ext4, Node.js 26 von nvm, ein vom Benutzer gebautes bubblewrap 0.13.1) hat
  ein Benutzer die Tests der Box zweimal für den Commit 9a0e018 laufen lassen, jedes Mal 174 Tests. Erster Lauf: 142 bestanden,
  8 fehlgeschlagen, 24 übersprungen. Zweiter Lauf: 145 bestanden, 5 fehlgeschlagen, 24 übersprungen. Die fünf sind die, die in
  dieser Version repariert sind (unten).
- Drei Tests waren nur im ersten Lauf rot: „the example's program cannot change what it reads“, „a link the example's program
  leaves as its result“ und „a step that reserves many files, each just under its limit“. Sie haben im zweiten Lauf bestanden
  und in fünf weiteren Läufen von `box/example.test.mjs` und `box/room.test.mjs`. Die Ausgabe des ersten Laufs wurde nicht
  aufbewahrt, also ist die Ursache nicht bekannt. Wenn du einen von ihnen rot siehst, trage bitte seine Ausgabe, deinen Kernel
  und dein Dateisystem in Issue #32 ein.
- Auf diesem Computer noch nicht bestätigt: das `exit=0` des Doktors und ein Lauf der Tests mit den Reparaturen.

Was sich sonst geändert hat:

- Die Tests benutzen Namen dieses Repositorys (`ogygia-test-`, `ogygia-worker`) und erfundene Namen für die Variablen eines
  Aufrufers.
- Ein Test schlägt fehl, wenn einer der alten Namen in einer Datei dieses Repositorys wieder auftaucht. Die Zeile oben, die
  sagt, wie die Variable hieß, ist seine einzige Ausnahme.
- INSTALL.md hat einen Teil für Ubuntu 22.04 (jammy). Sein Paket von bubblewrap ist 0.6.1, auch mit allen Updates, und die Box
  braucht 0.8.0 oder neuer; darauf hatte die Anleitung keine Antwort. Der Teil sagt, wie du ein neueres bubblewrap in einen
  eigenen Ordner baust und das des Systems in Ruhe lässt, wie du der Box sagst, wo es liegt (`OGYGIA_PROGRAMS`), und was zu tun
  ist, wenn systemd 249 den Diensten eines Benutzers kein cpu weitergibt. Keine Prüfung der Box oder des Doktors hat sich
  geändert. Was ausprobiert wurde: der Bau in einem Container mit Ubuntu 22.04, und der Doktor und alle Tests der Box mit dem
  dort gebauten bubblewrap 0.13.1 unter Ubuntu 24.04. Ein Benutzer hat auf einem installierten Ubuntu 22.04 gesehen, dass
  `box/delegated.mjs` mit „the group offers no cpu“ stehen bleibt; die Einstellung von systemd ist also ein eigener Schritt.
  Dieser Benutzer hat danach dort die Tests mit einem selbst gebauten bubblewrap 0.13.1 laufen lassen: Die Box schließt dort
  Schritte ein, und die fünf Tests, die in beiden Läufen rot waren, sind die fünf Reparaturen unten. Die bekannten Probleme
  oben nennen die Zahlen und was nicht bestätigt ist (#30).
- Zwei Helfer der Tests starten bubblewrap aus den Ordnern, aus denen die Box ihre Programme startet (`OGYGIA_PROGRAMS`), nicht
  mehr mit seinem bloßen Namen: der von `box/calls.test.mjs` und der Arbeiter eines Tests in `box/box.test.mjs`. Bisher lief bei
  ihnen das erste `bwrap` im `PATH`, und das kann ein anderes sein als das, das die Box benutzt. Wo die Ordner keines enthalten,
  wird ein solcher Test mit diesem Grund ausgelassen, oder er ist damit rot, wo Stufe 2 erzwungen ist. Keine Wand hat sich
  geändert (#31).
- GitHub führt die Tests auch bei einem Push nach `dev` aus (`ci.yml`). Bisher liefen sie nur für `main`: bei einem Pull
  Request dorthin und bei einem Push dorthin. Sonst hat sich in dieser Datei nichts geändert: derselbe Job, dieselben
  gebundenen Actions, dasselbe Recht, nur zu lesen.
- Der Test der Systemaufrufe ab 424 verlangt mindestens 25 davon, nicht mehr 30. Die Header von Linux 5.15 (Ubuntu 22.04)
  nennen 424 bis 448, das sind 25; der Test war dort also rot, ohne dass etwas falsch war. Jeder Aufruf, den ein Header nennt,
  wird weiterhin Name für Name verglichen.
- Drei Tests gaben einem Kindprozess eine eigene Umgebung und verloren darin `OGYGIA_PROGRAMS`; die Box im Kind nahm also die
  Ordner des Systems: der Test von `box/delegated.mjs` und der Test von `OGYGIA_TIER` in `box/doctor.test.mjs`, und die Boxen
  des Tests zweier Boxen in `box/room.test.mjs`. Wo das bubblewrap des Systems zu alt ist (Ubuntu 22.04), war der erste rot.
  Sie geben die Variable jetzt weiter, wenn sie gesetzt ist. Zwei neue Tests halten das fest: Ein bubblewrap und ein `flock`,
  die `OGYGIA_PROGRAMS` nennt und die jeden Start notieren, sind die, die diese Kinder starten. Keine Wand hat sich geändert.
- Der Test „a boxed step runs under the filter“ startete `node` mit seinem bloßen Namen. Ein mit nvm installiertes Node.js liegt
  im Home-Ordner, den die Box zu Recht keinem Schritt zeigt; der Schritt fand also kein `node`, und der Test war rot. Wo das
  node, das die Tests ausführt, außerhalb von `runtime` des Tests liegt, nimmt der Test jetzt den eigenen Ordner dieser einen
  Version dazu, nur lesbar, und startet node mit seinem echten Pfad. Den Home-Ordner oder einen Ordner, der ihn enthält, nimmt
  er nie dazu: Dann ist der Test rot und sagt es. Die Box hat sich nicht geändert.
- Der Test „node, python3 and sh run in the closed box“ ist jetzt zwei Tests. `sh` und `python3` werden immer getestet. Der Teil
  für `node` ist ein eigener Test. Er wird mit dem Grund „no node lies in the folders box/example.mjs shows a step“ ausgelassen,
  wo das einzige `node` außerhalb dieser Ordner liegt, wie eines, das mit nvm installiert ist: Ein node im Home-Ordner ist kein
  fehlender Teil der Box, also gilt das auch dort, wo Stufe 2 erzwungen ist. `box/example.mjs` bleibt, wie es ist, weil das
  README es Wort für Wort zeigt. `ci.yml` kennt den neuen Grund; ein neuer Test hält fest, wann der Grund genannt wird.
- Ein Link in den Ausgaben eines Schritts heißt nur dann `old`, wenn er der ist, der vor dem Schritt da war. Bisher erkannte die
  Box das an der Nummer des Links auf der Platte und an der Zeit seiner letzten Änderung. Ein Link, der innerhalb eines Ticks
  der Uhr des Dateisystems entfernt und neu angelegt wird, kann beides wieder haben (ext4 vergibt eine frei gewordene Nummer
  sofort neu) und hieß dann `old`. Jetzt wird auch verglichen, wohin der Link zeigt, gelesen und nie verfolgt; ein Link, der
  woandershin zeigt, ist also neu, wie schnell er auch angelegt wurde. Ein Test macht diese Änderung 300-mal ohne Pause und ist
  ohne die Reparatur rot. Der ältere Test zu `old` wartet 20 ms zwischen dem Blick und den Änderungen des Schritts, denn ein
  echter Schritt startet erst einige Zeit nach dem Blick; auf einem schnellen Computer war dieser Test manchmal rot.
- Die README, unter ihrem Beispiel, und der Teil von INSTALL.md für Ubuntu 22.04 sagen, was mit einem Node.js zu tun ist, das mit
  nvm installiert wurde: Es liegt im Home-Ordner, also sieht ein Schritt es nicht. Sie zeigen, wie man den Ordner dieser einen
  Version in `runtime` aufnimmt, und sagen, dass man nie den Home-Ordner oder den ganzen Ordner `.nvm` aufnimmt. Der Teil für
  Ubuntu 22.04 sagt außerdem, was der Lauf der Tests eines Benutzers auf einem installierten Ubuntu 22.04 gezeigt hat.

## 2.2.3 (2026-12-28)

Zuerst eine Reparatur für die Sicherheit. Dann Reparaturen an der Box, eine für jedes genannte Issue.

**Sicherheit: Eine falsch geschriebene Angabe gab einem Schritt mehr zu lesen, als sie sagte.** Das gilt für jede Version bis
2.2.2. Nimm 2.2.3.

Was falsch war:

- Die `reads` eines Schritts oder die `runtime` des Runners, als ein Text geschrieben (`reads: "/usr"` statt
  `reads: ["/usr"]`), wurden nicht abgelehnt. Die Box nahm jeden Buchstaben als eigenen Pfad, und `/` ist ein Buchstabe jedes
  Pfads. Der Schritt lief also und konnte den ganzen Computer lesen: jede Datei, die der Benutzer lesen darf, der die Box
  laufen lässt. Das galt hinter `closed` und hinter `gvisor`.
- Ein versteckter Pfad (das dritte Argument von `runEntry`) blieb unbedeckt, und der Schritt konnte ihn lesen, wenn er auf
  eine dieser Arten geschrieben war: als relativer Pfad; über einen verlinkten Ordner; als Link, der außerhalb dessen liegt,
  was der Schritt liest; als Datei mit einem Schrägstrich am Ende; oder als Liste in der Liste. Auch das galt hinter `closed`
  und hinter `gvisor`.
- Der Ordner für die Schritte eines Runners (`steps`), über einen Link genannt, war nicht versteckt. Ein Schritt, der den Ort
  lesen konnte, an dem dieser Ordner wirklich liegt, konnte den Ordner eines anderen Schritts lesen.

Wer betroffen ist: Du bist es, wenn ein Programm, dem du nicht vertraust, in einem Schritt lief, der auf eine dieser Arten
angegeben war. Das Programm im Schritt kann das nicht herbeiführen; nur die Angabe kann es. Ein solcher Schritt konnte mehr
lesen und sonst nichts: Er schrieb nichts außerhalb seiner Ausgaben, er hatte kein Netzwerk, und seine Grenzen hielten. Aber er
konnte das Gelesene in seine Ausgaben kopieren und ausgeben.

Was zu tun ist:

- Nimm 2.2.3. Es lehnt jede dieser Angaben mit einem Satz ab (`refused` im Ergebnis) oder deckt den versteckten Pfad dort ab,
  wo er wirklich liegt. Lass also deine Schritte einmal laufen und lies, was abgelehnt wird.
- Sieh deine Angaben durch: `reads`, `outputs`, `runtime`, `passEnv` und `hide` sind Listen aus Texten, und ein versteckter
  Pfad ist absolut.
- Wenn ein Programm, dem du nicht vertraust, in einem solchen Schritt lief, behandle jeden Schlüssel und jedes Token, das
  dieser Benutzer lesen konnte, als gelesen, und ersetze es.

Was sich mit der Reparatur geändert hat:

- Eine Liste, die als Text geschrieben ist oder etwas enthält, das kein Text ist, wird abgelehnt, und nichts vom Schritt läuft:
  `reads`, `outputs`, `run` und `then` eines Schritts und `runtime`, `passEnv` und `hide` des Runners. Das `env` eines Schritts
  muss ein Objekt sein und jeder Wert darin ein Text oder eine Zahl. Was ein Runner sonst bekommt, wird für jeden Schritt
  geprüft und mit einem Satz abgelehnt, wo bisher ein Fehler geworfen oder es in einen Text verwandelt wurde: ein Ordner, der
  kein Text ist, ein `gvisor`, das
  keine Laufzeitumgebung von gVisor ist, ein `say`, das keine Funktion ist. Was das `enter()` eines Aufrufers liefert, sein
  `env` und was es aus einem Befehl macht, wird genauso geprüft.
- Ein versteckter Pfad wird dort abgedeckt, wo er wirklich liegt; ein Pfad, der über einen Link genannt ist, wird also dort
  abgedeckt, wohin der Link führt. Ein versteckter Pfad, der nicht absolut ist, wird abgelehnt: Die Box rät nicht, von welchem
  Ordner sie ausgehen würde. Einer, der sich nicht ansehen lässt, wird abgelehnt, weil er nicht abgedeckt werden könnte.
  Weiterhin nicht abgedeckt: ein Pfad, den es beim Start des Schritts nicht gibt, und ein zweiter Name derselben Datei (ein
  Hardlink).
- Weggefallen: Ein relativer versteckter Pfad wurde bisher angenommen und deckte hinter `closed` und `gvisor` nichts ab; jetzt
  wird er abgelehnt. Ein Wert in `env`, der eine Liste, ein Objekt oder `null` ist, wurde bisher in einen Text verwandelt; jetzt
  wird er abgelehnt.
- Eine Liste, die richtig geschrieben ist und zu viel nennt, fällt nicht auf: `reads: ["/"]` gibt einem Schritt weiterhin den
  ganzen Computer zu lesen.

Die Reparaturen an der Box:

- Ein versteckter Pfad, der eine Datei ist, wird mit einer leeren Datei abgedeckt, so wie ein versteckter Ordner mit einem
  leeren Ordner: in einem Lesepfad, in einer Ausgabe, hinter `gvisor` und hinter `open`. Der Schritt kann ihn nicht lesen,
  nicht ändern und nicht wegbewegen. Bisher endete bubblewrap mit "Not a directory", nichts lief, und das Ergebnis war Code 1,
  als wäre das Programm gescheitert. README.md sagt, wofür das dritte Argument von `runEntry` da ist (#15).
- Das `/dev` eines Schritts ist nur lesbar, hinter `closed` und hinter `gvisor`. Bisher konnte ein Schritt dort Dateien,
  Ordner und Links anlegen, obwohl die Texte sagten, beschreibbar seien nur die angegebenen Ausgaben und ein eigener Ordner.
  Die Geräte funktionieren weiter, und ein eigenes Terminal des Schritts auch. Ein Programm, das in `/dev` einen neuen Namen
  anlegt, scheitert jetzt. Die Texte nennen den dritten Ort, an dem ein Schritt schreiben kann: seinen gemeinsam genutzten
  Arbeitsspeicher (`/dev/shm`, 64 MB), der im Arbeitsspeicher liegt und von der Grenze für den Arbeitsspeicher gehalten wird,
  nicht von der für den Speicherplatz. docs/walls.md sagt, wann ein Schritt hinter gVisor ein eigenes `/tmp` hat und wann
  nicht (#16).
- Ein geschlossener Schritt startet in einer Laufzeitumgebung, die kein `prlimit` enthält. Bisher startete die Box `prlimit`
  ein zweites Mal innerhalb der Wand, nur mit seinem Namen. Ein Schritt, unter dessen Dateien keines war, endete deshalb mit
  "execvp prlimit: No such file or directory" und Code 1. Dieses zweite hielt nichts: Die Grenzen für die Größe einer Datei
  und für Speicherabbilder (core dumps) setzt das eigene `prlimit` der Box außerhalb der Wand, und der Kernel gibt sie weiter
  (#5).
- Strg-C, `SIGTERM` und ein geschlossenes Terminal lassen keine Kontrollgruppen und temporären Ordner mehr zurück. Die Box
  beendet ihre Schritte, entfernt deren Gruppen und ihre Ordner und beendet dann das Programm mit demselben Signal. Ein
  Programm, das selbst auf ein solches Signal hört, behält es. Ein `enter()` des Aufrufers, das einen Fehler wirft, lässt die
  Gruppe und den Ordner des Schritts nicht mehr zurück: Das Versprechen (promise) wird weiterhin mit dem Fehler des Aufrufers
  abgelehnt. Ein Runner hat nur dann einen Ordner für seine Schritte, wenn einer von ihnen läuft; ein Programm mit einem Runner
  für jede Aufgabe behält also nicht für jede einen Ordner. Der erste Runner entfernt die leeren Kontrollgruppen, die ein
  Arbeiter seines eigenen PID-Namensraums zurückgelassen hat, als er endete, und beendet nichts. Der Name einer Gruppe trägt
  jetzt diesen Namensraum neben der Nummer ihres Arbeiters, und weder der erste Runner noch `cleared` fasst eine Gruppe eines
  anderen an: Von einem anderen Container aus gesehen, der sich den Baum teilt, sagt die Nummer eines Arbeiters nichts, und
  eine Gruppe, die er gerade angelegt hat, sieht zurückgelassen aus. Bis 2.2.2 beendete `cleared`, was eine solche Gruppe
  enthielt. Was ein hart beendetes Programm (`SIGKILL`) weiterhin zurücklässt: seine Gruppen bis zum nächsten Runner, und
  seinen Ordner, den du selbst entfernst (docs/walls.md, Abschnitt 1) (#6).
- Eine falsche Eingabe wird mit einem Satz abgelehnt (`refused` im Ergebnis), und nichts vom Schritt läuft. Bisher ließen ein
  Schritt ohne Befehl (`run`), ein Aufruf ohne sein zweites Argument, ein Beleg-Ordner, Baum oder Checkout, den es nicht gibt,
  und `TMPDIR` oder die Variable für den Beleg-Ordner in der Umgebung des Schritts `runEntry` einen Fehler werfen; ein `run`, das ein Text ist, lief
  Buchstabe für Buchstabe; und eine fehlende Zeitgrenze (`timeoutMs`) startete den Schritt und beendete ihn sofort. Jetzt muss
  `run`, und `then`, wenn es eines gibt, eine Liste aus mindestens einem Text sein, und `timeoutMs` eine ganze Zahl von
  Millisekunden von 1 bis 2147483647: Aus einer längeren machte der Timer von node eine Millisekunde. Was du übergeben hast,
  wird vor dem geprüft, was dem Computer fehlt. Was dein eigenes `stepEnv` (`adds`) wirft, bleibt ein geworfener Fehler.
  Weggefallen: Ein `timeoutMs`, das ein Text oder keine ganze Zahl ist, und ein Wort in `run`, das eine Zahl ist, liefen bisher
  und werden jetzt abgelehnt (#8).
- Das arabische Buchstabenzeichen (U+061C), ein Zeichen, das die Leserichtung ändert und nicht zu sehen ist, wird aus dem
  entfernt, was ein Schritt ausgibt, und in den Namen dessen, was ein Schritt hinterlässt, ausgeschrieben (`\u{61c}`), wie die
  Zeichen daneben. Es fehlte in beiden Listen. Ein Test liest die Zeichen jetzt aus der Liste von Unicode selbst (`Bidi_Control`).
- Der Filter für Systemaufrufe lehnt einen Socket des alten Typs 10 (`SOCK_PACKET`) in jeder Domäne ab, so wie einen rohen
  Socket (Typ 3). Der Kernel macht aus einem Socket des Typs 10 einen Paket-Socket, egal welche Domäne genannt ist. Bekommen
  konnte ein Schritt ihn auch bisher nicht: Der Kernel lehnte ab, weil ein Schritt kein Sonderrecht (capability) hält, und
  gVisor kennt den Typ nicht. Das ist also ein zweites Schloss.
- Alle Tests sind für den Commit eef3cc6 dieser Version am 2026-12-28 auf einem Computer gelaufen (x86_64, 4 Prozessoren,
  Linux 6.8, ext4, Node.js 24.22.2, gVisor `release-20261214.0`): Von 171 Tests haben 170 bestanden, und einer wurde
  ausgelassen, weil der Header von 32-Bit-ARM auf diesem Computer nicht vorhanden ist. Von den Tests hinter gVisor haben 18 von
  18 bestanden. Die Commits danach ändern nur Texte. Eine Änderung nach diesem Commit braucht einen neuen Lauf: Bis dahin sind
  die Tests hinter gVisor für sie nicht gelaufen.

## 2.2.2 (2026-12-28)

Reparaturen an der Box: die Grenze für den Speicherplatz, das Aufräumen, was ein Schritt hinterlässt und was er vom Computer
liest.

- Ein Schritt kann keinen Speicherplatz mehr nehmen, ohne ihn zu schreiben. `fallocate` und seine drei Zwillinge über
  `ioctl` antworten "not supported" (nicht unterstützt), wie auf einem Dateisystem, das es nicht kann; ein gestanztes Loch,
  das Speicherplatz zurückgibt, geht weiterhin durch. Bisher hielt ein Schritt mit einem Speicherplatz von 8 MB 2.079 MB
  (das sind über zweitausend MB), bevor er beendet wurde. Ein Programm, das den Kernel direkt bittet, Speicherplatz zu
  reservieren, und keinen anderen Weg kennt, scheitert jetzt.
- Der Wächter eines Schritts läuft in einem eigenen Thread und beendet den Schritt selbst. Ein Blick auf einen Schritt hält
  die Zeitgrenze eines anderen nicht mehr auf. Zwischen zwei Blicken liest er alle 25 ms den freien Speicherplatz und blickt
  sofort hin, wenn dieser gefallen ist.
- Die Grenze für den Speicherplatz ist keine feste Grenze: Ein Schritt hält sein `diskMb` plus das, was der Computer
  aufnimmt, bis ein Blick fertig ist, und eine schnellere Platte nimmt mehr auf. README.md und docs/walls.md sagen das, auch
  für den freien Speicherplatz, den die Box freihält, und was du tun kannst, wo du eine feste Grenze brauchst.
- Das Aufräumen nach einem Schritt hält jeden Ordner über einen Deskriptor und folgt keinem Link. Ein Ordner, der gegen
  einen Link getauscht wird, während er geleert wird, führt es nicht mehr aus diesem Ordner heraus.
- Wenn ein Schritt beendet wird, weil der Speicherplatz des Computers knapp wurde, wird entfernt, was der Schritt
  hinzugefügt hat, so wie dann, wenn der Schritt mehr als seinen eigenen Speicherplatz geschrieben hat. Ordner, die der
  Schritt angelegt hat, werden auch entfernt, und ein Ordner, den der Schritt gegen Schreiben verschlossen hat, wird vorher
  geöffnet. Was vor dem Schritt da war, bleibt.
- Das Aufräumen erkennt eine Datei, die vor dem Schritt da war, an der Datei selbst, nicht an ihrem Pfad: an ihrem Gerät,
  ihrer Nummer dort und der Zeit, zu der sie angelegt wurde. Eine solche Datei wird nie entfernt und nie gekürzt, welchen
  Namen sie jetzt auch hat, und weitere Namen von ihr sind diese Datei. Eine neue Datei unter einem alten Namen gehört dem
  Schritt und zählt ganz. Was ein Schritt einer Datei hinzugefügt hat, die vorher da war, bleibt, und das Ergebnis sagt
  unter `noted`, etwa wie viele MB.
- Ein Aufräumen endet nach 30 s, auch wenn etwas weiter in den Ordner schreibt. Das Ergebnis des Schritts sagt unter
  `noted`, was nicht entfernt werden konnte.
- Ein Lesepfad, der in einer Ausgabe desselben Schritts liegt oder diese Ausgabe ist, wird mit Namen abgelehnt. Bisher
  konnte der Schritt ändern, was er nur lesen sollte. Die Ausgabe `/` ist das Wurzelverzeichnis des Computers und wird
  abgelehnt; bisher wurde sie als der eigene Baum des Aufrufers genommen.
- Das Ergebnis eines Schritts sagt, was der Schritt in seinen Ausgaben hinterlassen hat, das weder eine einfache Datei noch
  ein Ordner ist (`notPlain`): Links, benannte Pipes, Sockets, Geräte. Es enthält, wie viele es sind, nennt bis zu 32, die
  von diesem Schritt hinzugefügten zuerst, markiert die, die schon vorher da waren, mit `old` und sagt, wenn der Blick nicht
  bis zum Ende kam. Der Schritt wird dafür nicht abgelehnt.
- Neu: `box/result.mjs` liest ein Ergebnis eines Schritts durch keinen Link, nimmt nur eine einfache Datei, wartet nie und
  liest höchstens 1 MB, wenn du keine andere Größe nennst. Das Beispiel im README liest sein Ergebnis auf diese Weise.
- Das `/proc` eines geschlossenen Schritts ist abgedeckt, bis auf seine eigenen Prozesse und eine kurze Liste, die Programme
  brauchen (`PROC_KEPT` in `box/box.mjs`): Die Befehlszeile des Kernels, seine Module, die Platten und jeder andere Eintrag
  geben nichts her. Das Programm `vmstat` funktioniert in der Box nicht mehr. Die Einstellungen des Kernels unter
  `/proc/sys` bleiben als Ganzes lesbar, lassen sich aber nicht ändern, und `/proc/stat` verrät außerdem, wann der Computer gestartet ist und
  wie viele Prozesse er gestartet hat. Zwei Schritte lassen sich weiterhin als Schritte auf demselben Computer erkennen. Hinter gVisor hat sich nichts geändert. Die Abdeckungen kosten einen
  geschlossenen Schritt auf unserem Computer etwa 12 ms bei seinem Start.
- `box/doctor.mjs` und `box/delegated.mjs` tun ihre Arbeit, wenn `box/` über einen Link erreicht wird. Bisher endeten sie
  sofort, ohne etwas zu sagen und mit dem Exit-Code 0.
- Die Texte sagen, dass auch eine Datei, die nie einen Namen hatte, nicht auf den Speicherplatz eines Schritts angerechnet
  wird, so wie eine, die er entfernt hat und noch offen hält.
- Die Tests hinter gVisor sind für den Commit 2aed57a dieser Version am 2026-12-28 auf einem Computer gelaufen (x86_64,
  4 Prozessoren, Linux 6.8, ext4, Node.js 24.22.2, gVisor `release-20261214.0`): 14 von 14 haben bestanden. gVisors eigene
  Programme bekommen für `fallocate` auch "not supported". Eine Änderung nach diesem Commit braucht einen neuen Lauf: Bis
  dahin sind die Tests hinter gVisor für sie nicht gelaufen.
- Die Texte erklären in einfachen Worten, was jedes Ding ist, wann du es brauchst und warum es so gebaut ist, und
  `docs/words.md` erklärt die Wörter, die sie benutzen. Jeder Text ist auch auf Deutsch da, in `docs/de/`; ein Test
  vergleicht jede deutsche Seite mit ihrer englischen: Code, Überschriften, Listenpunkte, Tabellenzeilen und Links. Dass die
  Wörter dasselbe bedeuten, zeigt kein Test.
- Nicht gezeigt: Nichts hier ist auf ARM gelaufen, und kein unabhängiger Experte hat es getestet.

## 2.2.1 (2026-12-28)

Die Box selbst ist unverändert.

- Die Liste der Dateien und ihre Prüfung sind aus diesem Repository verschwunden.
- Die Anleitung zur kleinen VM sagt, auf welchen Computern sie laufen könnte.
- LICENSE und NOTICE nennen Dapp-IT Solutions GmbH in der Gründung als Inhaberin des Urheberrechts.

## 2.2.0 (2026-12-27)

Die Wand `gvisor`: gVisor, ein eigener Kernel für das Programm, in der geschlossenen Box.

- Ein Schritt, der keine Wand nennt oder `gvisor` nennt, läuft jetzt hinter gVisor, wo gVisor angegeben ist. Bisher lief er
  nie. Wo es nicht angegeben ist, läuft er weiterhin nicht, und keine leichtere Wand tritt an ihre Stelle.
- gVisor ist kein Teil dieses Repositorys. Du holst es, prüfst es und gibst jede seiner Dateien mit Pfad und Prüfsumme an
  (`OGYGIA_GVISOR`, INSTALL.md). Die Box prüft sie vor jedem Teil eines Schritts, und eine Datei, die fehlt oder eine andere
  ist, hält ihn an.
- Die Programme von gVisor dürfen deinen Kernel um sechs Aufrufe mehr bitten als ein geschlossener Schritt und um eigene
  Benutzer-Namensräume (`GVISOR_ASKS` in `box/calls.mjs`). Was ein geschlossener Schritt erbitten darf, hat sich nicht
  geändert.
- Die Kosten (`cost`) eines Schritts hinter gVisor sind das, was seine ganze Kontrollgruppe verbraucht hat, der Teil von
  gVisor eingeschlossen (docs/walls.md, Abschnitt 4).
- Der Doktor hat eine Zeile für gVisor. Sie sagt, ob ein Schritt hier dahinter läuft, und ändert das Urteil des Doktors
  nicht.
- Nicht gezeigt: Die Wand ist nicht auf ARM gelaufen, und kein unabhängiger Experte hat sie getestet.

## 2.1.0 (2026-12-27)

Die erste Version: Ein Programm, dem du nicht vertraust, läuft unter Linux in einer eigenen Box.

- Die Wand `closed`: bubblewrap, Kontrollgruppen und ein Filter für Systemaufrufe. Das Programm bekommt die Dateien, die du
  nennst, einen Ordner zum Schreiben, kein Netzwerk und Grenzen für Arbeitsspeicher, Prozessoren, Prozesse, Speicherplatz
  und die Wörter, die es ausgibt.
- Der Doktor sagt, ob dieser Computer die Box bauen kann, und was fehlt, wo er es nicht kann.
- docs/walls.md sagt, was die Wand halten soll, wo sie endet und welcher Test hier es zeigt.
- Nicht gezeigt: Die Box ist nicht auf ARM gelaufen, und kein unabhängiger Experte hat sie getestet. Nichts darin ist
  zertifiziert.
