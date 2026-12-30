# Sicherheitsrichtlinie

**English:** [../../SECURITY.md](../../SECURITY.md)

## In einfachen Worten

**Was diese Seite ist.** Sie sagt, was zu tun ist, wenn du einen Weg aus der Box heraus findest oder einen anderen Fehler,
der sie schwächer macht.

**Wann du sie brauchst.** Sobald du glaubst, einen gefunden zu haben, und bevor du es jemand anderem sagst.

**Warum nicht einfach allen sagen.** Ein Loch, das alle kennen und das noch niemand geschlossen hat, kann gegen jeden
Menschen benutzt werden, der die Box ausführt. Sag es uns deshalb bitte zuerst privat. Wenn das Loch geschlossen ist, kann
die Meldung veröffentlicht werden.

## Eine Schwachstelle melden

Bitte melde ein Sicherheitsproblem nicht in einem öffentlichen Issue, einer Diskussion oder einem Pull Request: Diese sind
für alle sichtbar, bevor es eine Korrektur gibt.

Melde es stattdessen über die private Meldung von Schwachstellen bei GitHub: Öffne auf der Seite dieses Repositorys den
Reiter **Security and quality** (auf manchen Seiten heißt er **Security**) und wähle **Report a vulnerability**. Nur du und
die Betreuer dieses Repositorys sehen die Meldung. Wenn eine Korrektur ausgeliefert wird, kann die Meldung ein
veröffentlichter Sicherheitshinweis werden. GitHub beschreibt die Schritte in [Privately reporting a security
vulnerability](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability).

## Was uns hilft

- was ein Angreifer gewinnt und unter welchen Bedingungen;
- die kleinsten Schritte, die es zeigen;
- der Commit oder die Veröffentlichung (Release), die du getestet hast, sowie der Kernel und die Distribution des Computers,
  auf dem es lief;
- ob das Problem schon irgendwo öffentlich bekannt ist.

## Was hierher gehört

Dieses Repository: ein Weg aus der geschlossenen Box heraus, eine Grenze eines Schritts, die nicht hält, ein Systemaufruf,
den der Filter durchlässt, obwohl er als abgelehnt aufgeführt ist, ein Test, der grün ist, obwohl die Wand, um die es geht,
nicht hält, ein Satz hier, der mehr verspricht, als der Code tut, und ein Schritt einer Anleitung, der mehr Rechte verlangt,
als er sagt. Was die Box bekanntermaßen nicht schließt, steht in `docs/walls.md`, Abschnitt 1; ein Weg, eines davon zu
schließen, ist ebenfalls willkommen. Ein Problem in bubblewrap, Firecracker, dem Linux-Kernel oder der Arbeit eines anderen
Dritten geht an dessen Betreuer; sag es auch uns, wenn eine Wand hier betroffen ist.

## Unterstützte Versionen

Eine erste Veröffentlichung (Release) ist erschienen: 3.1.1, am 2026-12-30. Nur die neueste Veröffentlichung bekommt
Sicherheitskorrekturen. Ältere bekommen keine: Wer eine ältere benutzt, aktualisiert auf die neueste.
