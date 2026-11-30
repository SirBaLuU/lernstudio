# Auftrag für Claude Code: neuen Stand hochladen

Die Zusammenführung ist erledigt (siehe `docs/STAND.md`, Eintrag 2026-11-29). Nur noch kopieren, testen, pushen.

1. Im Vault-Repo `30 Schule\Lernstudio` prüfen: `git status --short` (uncommittete Änderungen zuerst ansehen, nichts löschen).
2. Alle Dateien aus `30 Schule\Lernstudio_neu_2026-11-29\` in das Repo kopieren (überschreiben), außer `_archiv\`.
3. `npm ci`, dann `PW_CHANNEL=chrome npm test` – alle 5 Tests müssen „OK“ melden.
4. Commit „Zusammenführung: Spiele, Lehrerinnen, Normen Europa, Upload, FSRS + Bilder“, `git push`.
5. Nach 1–2 Minuten https://sirbaluu.github.io/lernstudio/ öffnen, Strg+F5, prüfen: Startseite, Spiele, Optionen → Lehrerin, `#neu`.
Hinweis: Im Repo liegt `.git/stale-maintenance-lock-claude` (umbenannte alte Sperrdatei) – darf gelöscht werden.
