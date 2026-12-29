# vm/: der Starter der kleinen VM

**English:** [../../../vm/README.md](../../../vm/README.md)

Was dieser Ordner ist: ein kleines Programm für das Experiment in [tiny-vm.md](../tiny-vm.md), und seine Tests. Die kleine VM
ist nicht gebaut. Die Box in `box/` benutzt diesen Ordner nicht, und die kleine VM ist keine Wand der Box.

| Datei | Was sie ist |
|---|---|
| `confine.py` | Der Starter. Er startet Firecracker so, dass Firecracker die Dateien seiner eigenen VM öffnen kann und keine andere Datei des Computers. Er benutzt Landlock, einen Teil des Linux-Kernels, und braucht kein root. Er benutzt nur die eigene Bibliothek von Python |
| `confine.test.mjs` | Die Tests des Starters. Keiner von ihnen startet eine VM |

## Wie du ihn benutzt

Nur so, wie Teil E der Anleitung es sagt: als letztes Programm nach `unshare`, mit seiner Ausgabe durch eine Pipe.

```bash
python3 -I confine.py abi
python3 -I confine.py start FIRECRACKER VM.JSON 2>&1 | cat
python3 -I confine.py try FIRECRACKER VM.JSON PATH...
```

- `abi` gibt die Version von Landlock aus, die dieser Kernel spricht, oder sagt, warum er keine spricht.
- `start` sperrt sich auf die Dateien ein, die `VM.JSON` nennt, und wird dann zu Firecracker.
- `try` sperrt sich genauso ein, startet nichts und sagt für jeden `PATH`, ob er vorher gelesen werden konnte und danach
  abgelehnt wird. Das ist Wand 12 der Anleitung.

Der Starter braucht Landlock in der Version 3, also Linux 6.2 oder neuer. Was er nicht einsperren kann, startet er nicht, und
er endet mit 2. Es gibt keinen Schalter, um trotzdem zu starten.

## Wie du ihn testest

```bash
node --test vm/*.test.mjs
OGYGIA_FIRECRACKER=/absolute/path/to/firecracker node --test vm/*.test.mjs
```

Die meisten Tests brauchen Landlock in diesem Kernel. Wo der Kernel keines hat, werden sie übersprungen und sagen das. Zwei
Tests brauchen Firecracker selbst und laufen nur, wo `OGYGIA_FIRECRACKER` es nennt; wir haben v1.19.0 benutzt, heruntergeladen
und geprüft, wie Teil C der Anleitung es sagt. Mit `OGYGIA_TIER=1` werden die Tests, die Landlock brauchen, ausgelassen.

## Was er nicht hält

Die Anleitung hat die ganze Liste, unter „Was der Starter hält, und was nicht“. Kurz:

- Firecracker kann immer noch erfahren, dass es eine Datei gibt, und ihre Größe und ihre Zeiten.
- Firecracker kann immer noch mit einem Dienst sprechen, über einen Socket im Dateisystem, zum Beispiel den von Docker.
- Landlock hindert ein Programm nicht daran, die Rechte, Zeiten oder erweiterten Attribute von Dateien desselben Benutzers
  zu ändern. Öffnen lässt sich die Datei trotzdem nicht. Heute lehnt Firecrackers eigener Filter für Systemaufrufe diese
  Aufrufe ab.
- Steuerzeichen, die die VM ausgibt, erreichen dein Terminal durch `cat`.
- Ein Loch im Kernel führt daran vorbei. Kein unabhängiger Fachmensch hat ihn getestet.
- Er hat nur auf einem Computer eine VM gestartet, mit Landlock in der Version 4.
