# Auftrag für Codex: Lehrerinnen-Bilder für das Lernstudio

Du arbeitest im Lernstudio-Repo. Erzeuge mit `$imagegen` Bilder für 4 neue Lehrerinnen. Stil-Vorlage ist `img/mira_ruhig.webp` (Anime-Illustration, warmes Lernzimmer bei Nacht, Lichterkette, Bücherregal, Regenfenster, weiches Licht, Brustbild, Blick zur Kamera, freundlich). Alle Figuren sind eigene Figuren, keine bekannten Charaktere und keine Figuren anderer Apps. Alle normal und vollständig angezogen, erwachsen (Mitte 20 bis Mitte 30), freundliche Lehrerin.

## Figuren

| id | Name | Aussehen | Kleidung |
|---|---|---|---|
| nora | Nora | rote Locken, Sommersprossen, grüne Augen | weißer Laborkittel über dunkelgrünem Pullover |
| sofia | Sofia | dunkle lange Locken, braune Augen, warmer Hautton | cremefarbener Strickpullover, goldene kleine Ohrringe |
| lena | Lena | blonder seitlicher Zopf, runde Brille, blaue Augen | hellblauer Hoodie |
| raven | Raven | Goth-Stil: glatte schwarze Haare mit Pony, dunkler Lippenstift, dezenter dunkler Lidschatten, silberner Choker | schwarzer Samtpullover mit hohem Kragen, silberne Ringe; Hintergrund gleiches Lernzimmer, etwas kühleres Licht mit violetten Akzenten |

## Pro Figur 3 Bilder (gleiche Pose, gleicher Bildausschnitt)

1. `img/tutors/<id>_ruhig.webp` – Mund geschlossen, leichtes Lächeln, Augen offen.
2. `img/tutors/<id>_spricht.webp` – aus Bild 1 bearbeitet (`-i`): nur der Mund leicht geöffnet wie beim Sprechen, alles andere identisch.
3. `img/tutors/<id>_zu.webp` – aus Bild 1 bearbeitet (`-i`): nur die Augen geschlossen (Blinzeln), alles andere identisch.

Format: quadratisch, danach auf 560 × 560 px skalieren und als WebP (Qualität 85) speichern. Gesicht im oberen Bilddrittel, Kopf mittig wie bei Mira.

## Danach

1. Bilder ansehen: Bild 2 und 3 dürfen sich von Bild 1 nur am Mund bzw. an den Augen unterscheiden, sonst neu erzeugen.
2. `img/tutors/ready.json` auf die fertigen ids setzen, z. B. `["nora","sofia","lena","raven"]`.
3. In `sw.js` die Cache-Version um 1 erhöhen.
4. `python -m http.server 8000`, dann `node tests/smoke.js` → muss `OK` ausgeben. In den Optionen die Lehrerinnen wechseln und prüfen, dass Mund und Blinzeln passen.
5. Commit „Neue Lehrerinnen: Nora, Sofia, Lena, Raven“, Eintrag in `docs/ASSETS.md` (KI-generiert mit Codex, Datum), push.
