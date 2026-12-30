# RaumStrom

Android-App zum Planen und Aufnehmen von Elektro, Licht, Daten, Wasser und Heizung in Wohnung oder Haus.

- `web/`: Editor, 3D-Ansicht, Export (JavaScript, three.js). `npm ci`, `npm test`, `npm run build`
- `app/`: Android-Hülle (Kotlin), Speicher, Teilen, Drucken, Raum-Scan mit ARCore
- APK: `gradle :app:testDebugUnitTest :app:assembleRelease` (Gradle 8.14, JDK 21, Android SDK 36, Pfad in `local.properties`)
- Signatur: `raumstrom.jks` und `keystore.properties` ins Hauptverzeichnis legen. Updates installieren sich nur mit demselben Schlüssel.

## Projektdatei
JSON mit `format: "raumstrom"` und `v: 1`, Maße in cm. Jeder Raum, jedes Bauteil und jede Leitung hat eine eindeutige `id`, damit ein späterer Server Änderungen mehrerer Geräte zusammenführen kann. Prüfung beim Import: `parseProject` in `web/src/model.js`.
