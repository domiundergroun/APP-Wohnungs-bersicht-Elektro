# RaumStrom

Android-App zum Planen und Aufnehmen von Elektro, Licht, Daten, Wasser und Heizung in Wohnung oder Haus.

- `web/`: Editor, 3D-Ansicht, Export (JavaScript, three.js). `npm ci`, `npm test`, `npm run build`
- `app/`: Android-Hülle (Kotlin), Speicher, Teilen, Drucken, Raum-Scan mit ARCore
- APK: `gradle :app:testDebugUnitTest :app:assembleRelease` (Gradle 8.14, JDK 21, Android SDK 36, Pfad in `local.properties`)
- Signatur: `raumstrom.jks` und `keystore.properties` ins Hauptverzeichnis legen. Updates installieren sich nur mit demselben Schlüssel.

## Automatische Erkennung (Version 1.1)
Beim Scan-Schritt „Wände abfilmen“ läuft alles auf dem Gerät:
1. `SegModel` ordnet jedem Bildpunkt eine Gruppe zu (Tür, Glas, Wand/Möbel, Boden, Decke, Vorhang). Modell: PP-MobileSeg-Base, ADE20K, Apache 2.0, aus `srom5/pp-mobileseg-base-ade20k-onnx`, umgebaut mit `tools/modell_umbauen.py`.
2. `OpeningDetector` legt viele Bilder auf die bekannten Wandebenen, findet Rechtecke und misst die Kanten im entzerrten Wandbild nach. Reine Rechenlogik ohne Android, getestet in `OpeningDetectorTest` (nachgestellter Raum mit Bildfehlern, Lagefehlern und ungenau gesetzten Ecken).
3. `WallScanner` holt Bild, Lage und falls vorhanden Tiefe von ARCore.

`RealFramesTest` misst an echten Aufnahmen und läuft nur mit gesetztem `RS_FRAMES`. Ob das Modell auf einem Gerät läuft, prüft `ModelCheck` (androidTest, für den x86-Emulator mit `-Pemulator` bauen).

## Projektdatei
JSON mit `format: "raumstrom"` und `v: 1`, Maße in cm. Jeder Raum, jedes Bauteil und jede Leitung hat eine eindeutige `id`, damit ein späterer Server Änderungen mehrerer Geräte zusammenführen kann. `std` enthält die Standardmaße des Projekts, `hz` an einem Bauteil die gewählte Höhenart (fehlt bei eigenem Maß). Prüfung beim Import: `parseProject` in `web/src/model.js`.
