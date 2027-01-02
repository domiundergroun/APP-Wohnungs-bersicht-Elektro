# Raumader

Android-App zum Planen und Aufnehmen von Elektro, Licht, Netzwerk, Wasser und Heizung in Wohnung oder Haus. Räume entstehen nach Maß, frei gezeichnet oder per Kamera-Scan. Das 3D-Modell ist begehbar. Die App arbeitet mit einem Konto auf dem eigenen Raumader-Server. Projekte liegen nur auf dem Handy oder auch auf dem Server, dann arbeiten mehrere gleichzeitig daran. Nach der Anmeldung geht alles auch ohne Internet.

## Installieren
1. Die [neueste APK](https://github.com/domiundergroun/APP-Wohnungs-bersicht-Elektro/raw/download/Raumader.apk) auf dem Handy laden und öffnen.
2. Android fragt einmal, ob diese Quelle Apps installieren darf.

Danach meldet die App neue Versionen selbst (Einstellungen, „Automatisch nach Updates suchen“). Installiert wird erst nach Zustimmung.
Voraussetzung ist Android 8. Der Kamera-Scan braucht ein Gerät mit Google ARCore.

## Anmelden und zusammenarbeiten
- Den Server aufsetzen: siehe [Anleitung](server/README.md).
- Ohne Anmeldung zeigt die App nur die Anmeldeseite. Dort auf „Anmelden“ tippen, mit `admin` und dem Startpasswort anmelden und gleich ein eigenes Passwort festlegen. Eine Webseite gibt es nicht. Wurde beim Bauen ein Server hinterlegt, ist die App fest mit ihm verbunden: Sie fragt nie nach einer Adresse und zeigt sie auch nicht an. Die einzige Ausnahme ist der Befehl, mit dem ein NAS die Backups abholt. Zieht der Server um, genügt ein Update der App mit der neuen Adresse, solange er seinen Schlüssel behält.
- Die Startseite zeigt die Projekte zum Auswählen: selbst angelegte und solche, für die man freigeschaltet ist. Über das Plus oben rechts kommt ein neues Projekt dazu, oder eine Datei wird importiert.
- Admins finden in den Einstellungen (Zahnrad) die **Verwaltung**: Benutzer freischalten und anlegen, Projekte und Rechte je Bereich zuteilen, Backup, Papierkorb, Server-Updates, Protokoll, Zugang für andere. Wartet jemand auf Freischaltung, steht die Zahl am Zahnrad.
- Auch bei Admins stehen auf der Startseite nur eigene und zugeteilte Projekte. Alle übrigen öffnen sie in der Verwaltung unter „Projekte“ und holen sie dort bei Bedarf auf ihre Startseite.
- Teilen sich mehrere ein Gerät, sieht jedes Konto nur seine Projekte. Ein Admin kann Projekte übernehmen, deren Konto es nicht mehr gibt (Einstellungen, „Projekte, die nicht auf der Startseite stehen“).
- Weitere Personen bekommen von dort eine Einladung zum Verschicken. Zum voreingestellten Server steht darin nur der Prüfcode, nicht die Adresse. Sie wird als Ganzes in das Feld „Benutzername“ eingefügt.
- Die Anmeldung bleibt gespeichert und gilt auch ohne Verbindung. Erst wenn der Server sie ablehnt, etwa nach einem neuen Passwort, einem entfernten Gerät oder 180 Tagen ohne Kontakt, ist eine neue nötig. Projekte und offene Änderungen bleiben dabei auf dem Handy. Eigene Projekte lassen sich auch von der Anmeldeseite aus in eine Datei sichern.
- Neue Projekte gehen gleich online, wenn der Schalter im Fenster „Neues Projekt“ an ist. Fehlt gerade die Verbindung, holt die App das nach.
- Zugeteilte Projekte lädt die App von selbst aufs Handy (abschaltbar in den Einstellungen).
- Über das Menü eines Projekts: „Online stellen“, „Kopie auf dem Handy speichern“, „Offline nehmen“.
- Ohne Verbindung geht alles weiter. Änderungen werden gesammelt und später übertragen. Verschiedene Änderungen am selben Projekt werden zusammengeführt, nicht überschrieben. Haben zwei denselben Wert geändert, gilt der spätere. Den verworfenen zeigt die Verwaltung unter „Protokoll“.

## Datenschutz und Sicherheit
Kamerabilder vom Scan werden nur auf dem Gerät ausgewertet und nicht gespeichert. Das gilt auch für das Foto vom Verteiler: Raumader löscht es nach dem Auswerten, ins Projekt kommen nur die erkannten Bauteile. Raumader spricht mit genau zwei Gegenstellen: dem voreingestellten oder selbst eingetragenen Server und GitHub für die Suche nach Updates.

Der Kamera-Scan läuft auf den Google Play-Diensten für AR (ARCore), die von Google bereitgestellt werden und der [Datenschutzerklärung von Google](https://policies.google.com/privacy) unterliegen.

- **Auf dem Handy:** Projekte und Anmeldung liegen mit AES-256-GCM verschlüsselt im privaten Speicher der App (`Vault.kt`). Der Datenschlüssel ist mit einem Schlüssel aus dem Android Keystore verpackt, der das Gerät nicht verlassen kann. Das Passwort wird nie gespeichert. Projekte aus Versionen vor 2.1 werden beim ersten Start übernommen.
- **Fotos der Wände:** die einzigen Bilder, die Raumader behält. Jedes liegt als eigene Datei mit derselben Verschlüsselung auf dem Handy (`PhotoStore.kt`), nicht in der Galerie. Beim Speichern fallen Ort und Kameradaten weg, nur das Aufnahmedatum bleibt. Zum eigenen Server gehen sie nur, wenn das Projekt online ist. Gehört ein Bild zu keinem Projekt mehr, wird es gelöscht.
- **Keine Android-Sicherung:** Weil der Schlüssel im Handy bleibt, wäre sie unlesbar und ist abgeschaltet. Zum Umziehen auf ein anderes Handy: Einstellungen, „Alle Projekte sichern“, oder die Projekte online stellen.
- **Unterwegs:** nur HTTPS, unverschlüsselte Verbindungen sperrt Android für diese App. Der eigene Server hat meist nur eine IP-Adresse und ein selbst erzeugtes Zertifikat. Die App merkt sich deshalb beim ersten Verbinden seinen öffentlichen Schlüssel und nimmt danach nur noch genau diesen an (`Http.kt`). Bei der ersten Anmeldung beweist der Server mit dem Startpasswort, dass er der richtige ist, bevor die App es sendet. Sonst entscheidet der Prüfcode aus der Einladung oder ein Vergleich von Hand (`vertrauen.js`). Für alle anderen Verbindungen gelten nur Zertifikate, denen Android selbst vertraut.
- **Startpasswörter:** gelten nur für die erste Anmeldung, der Server lässt bis zum Wechsel nichts anderes zu.
- **Dateien:** Projektdateien und Sicherungen lassen sich mit einem Passwort verschlüsseln (`geheim.js`, AES-256-GCM, PBKDF2 mit 600.000 Runden). Ohne Haken sind sie lesbar, ebenso Bild, PDF und Materialliste.
- **Import:** Jede Datei wird geprüft und neu aufgebaut, unbekannte Angaben fallen weg. Schickt eine andere App eine Datei, fragt Raumader erst nach.
- **Keine Nutzungsdaten:** Die offizielle Fassung von ONNX Runtime will von sich aus Nutzungsdaten an Microsoft senden. Das ist abgeschaltet (`App.kt`) und der Sender aus der App entfernt (Manifest). Die Nutzungsstatistik der WebView ist abgewählt.
- **Updates:** nur aus dem Zweig `download` dieses Repositorys, nur mit passender Prüfsumme, nur mit derselben Signatur wie die installierte App und nur mit höherer Versionsnummer.

## Aufbau
- `web/`: Editor, 3D-Ansicht, Export und Online-Funktionen (JavaScript, three.js). `npm ci`, `npm test`, `npm run build`
  - `cloud.js`: Anmeldung, Offline-Kopien, Abgleich ohne Oberfläche. `online.js`: Oberfläche dazu. `verwaltung.js`: Adminbereich. `vertrauen.js`: Adresse, Einladung und Prüfcode. `leiste.js`: Bereiche und Gruppen der unteren Leiste. `gliederung.js`: die Blätter „Ansicht“ und „Menü“. `abgleich.js`: Regeln zum Zusammenführen, gemeinsam mit dem Server benutzt. `update.js`: Suche nach neuen Versionen
  - `verteiler.js`: Bauteile, Hersteller, Verdrahtung und Prüfung des Verteilers, ohne Oberfläche. `verteilerui.js` und `verteilerbild.js`: Oberfläche und Zeichnung dazu. `verteilerfoto.js`: macht aus gelesenen Aufdrucken eine Anordnung
  - `pruefprotokoll.js`: Messwerte, Grenzwerte und Druckfassung des Prüfprotokolls, ohne Oberfläche. `pruefprotokollui.js`: Ansicht dazu
  - `verlegen.js`: verlegt Stromleitungen Raum für Raum an den Wänden und über die Decke, ohne Oberfläche. Wie hoch eine Leitung in 3D liegt, entscheidet `linePath3` in `model.js`
  - `norm.js`: Zahlen und Regeln aus DIN 18015-3 (Installationszonen, Höhen) und DIN VDE 0100-701 (Bad). `pruefung.js` und `normui.js`: Normprüfung mit Zurechtrücken. `masse.js`: Maßlinien im Plan. `wandui.js`: Wandansicht am Bildschirm
  - `wand.js`: eine Wand von innen gesehen mit Bauteilen, Öffnungen, Leitungen und Maßen, als Daten (`wallData`) und Zeichnung (`wallSvg`, für Papier und Bildschirm). `druck.js`: Übersichtspläne zum Drucken, Draufsicht und jede Wand einzeln im üblichen Maßstab
  - `umbau.js`: Bestand und Umbau, gefilterte Etagen je Ansicht, Wand entfernen und einziehen. `verbund.js`: was mit einem Schalter oder einer Steckdose zusammenhängt
- `app/`: Android-Hülle (Kotlin), Speicher, Verbindung zum Server (`Http.kt`), Teilen, Drucken, Updates (`Updater.kt`), Raum-Scan mit ARCore
- `server/`: Docker-Server mit Benutzern, Rechten und Backup, [Anleitung](server/README.md)
- APK: `gradle :app:testDebugUnitTest :app:assembleRelease` (Gradle 8.14, JDK 21, Android SDK 36, Pfad in `local.properties`). Vorher `npm run build`
- Voreingestellter Server: `server.properties` im Hauptverzeichnis mit einer Zeile `adresse=192.0.2.7:8443`, wahlweise mit `#Prüfcode` dahinter. Ohne die Datei fragt die App nach der Adresse. Sie steht nicht im Repository, ist aber in der fertigen APK lesbar
- Versionsnummer: `versionName` und `versionCode` in `app/build.gradle.kts`, der Editor liest sie von dort
- Signatur: Schlüsseldatei und `keystore.properties` ins Hauptverzeichnis legen. Beide gehören nie ins Repository. Updates installieren sich nur mit demselben Schlüssel
- Veröffentlichung: `node tools/veroeffentlichen.mjs <APK> <Datei mit Neuerungen>` legt die APK und eine `version.json` in den Zweig `download`. Die App sieht beim Öffnen höchstens einmal je Stunde dort nach und prüft vor dem Installieren SHA-256, App-Kennung, Signatur und Versionsnummer. Versionen bis 2.2.1 suchten bei den GitHub-Releases

## Automatische Erkennung (Version 1.1)
Beim Scan-Schritt „Wände abfilmen“ läuft alles auf dem Gerät:
1. `SegModel` ordnet jedem Bildpunkt eine Gruppe zu (Tür, Glas, Wand/Möbel, Boden, Decke, Vorhang). Modell: PP-MobileSeg-Base, ADE20K, Apache 2.0, aus `srom5/pp-mobileseg-base-ade20k-onnx`, umgebaut mit `tools/modell_umbauen.py`.
2. `OpeningDetector` legt viele Bilder auf die bekannten Wandebenen, findet Rechtecke und misst die Kanten im entzerrten Wandbild nach. Reine Rechenlogik ohne Android, getestet in `OpeningDetectorTest` (nachgestellter Raum mit Bildfehlern, Lagefehlern und ungenau gesetzten Ecken).
3. `WallScanner` holt Bild, Lage und falls vorhanden Tiefe von ARCore.

`RealFramesTest` misst an echten Aufnahmen und läuft nur mit gesetztem `RS_FRAMES`. Ob Modell und Verschlüsselung auf einem Gerät laufen, prüft `ModelCheck` (androidTest, für den x86-Emulator mit `-Pemulator` bauen), mit `-e server` und `-e passwort` auch die Verbindung zu einem frischen Server, mit `-e update` die Prüfung eines Updates.

## Verteiler
Zu jedem Bauteil „Verteiler“ gehören Bauteile auf Hutschienen (`parts`: Reihe, Platz und Breite in TE, Pole, Charakteristik, Strom, Hersteller, Artikelnummer) und Adern (`wires`, von Klemme zu Klemme). Die Phasenschiene ist ein eigenes Bauteil. Stromkreise hängen über ihren Namen am Feld „Stromkreis“ der Bauteile im Plan.

Der Klemmblock (`zuleit`) nimmt die Zuleitung auf. Seine Felder: `amp` Vorsicherung, `char` Verlegeart, `cable` Leitung, Länge, Leistung und Schutzgerät als lesbarer Text. N- und PE-Schienen ergeben sich aus dem Inhalt und werden nicht gespeichert. `supply` bemisst die Zuleitung nach DIN VDE 0298-4 (Kupfer, 25 °C, drei belastete Adern) und DIN 18015-1. Vom Klemmblock gehen nur einzelne Adern ab, nie eine Phasenschiene; `freeBlock` stellt ältere Verteiler beim Öffnen um.

Gedrückt halten hebt ein Bauteil an, `moveTo` setzt es ab. Nachbarn rücken in der Reihe zur Seite, ist sie voll, bleibt alles wie es war. Eine unveränderte automatische Verdrahtung wird danach neu vorgeschlagen, eigene Adern bleiben. `checkBig` prüft Abgänge für Wallbox und CEE-Steckdosen.

Unterputz hat kein eigenes Feld: Ein Kasten an der Wand mit einer Tiefe `d` bis 2 cm gilt als unterputz (`isFlush`, `setFlush`). Davor steht dann nur der Rahmen, der Plan zeichnet den Kasten in die Wand.

`leitungen.js` prüft die Stromkreise: Länge aus den Leitungen im Plan oder von Hand (steht hinter dem Leitungstyp in `cable`), Querschnitt, Absicherung und Spannungsfall ab dem Zähler. `verteilerplan.js` druckt Beschriftungsstreifen, Stromkreisliste und Stromlaufplan. Schleifenimpedanz und Kurzschluss rechnet die App nicht.

Artikelnummern schlägt die App nur für Hager, Siemens und ABB vor, und nur dort, wo das Nummernschema aus Unterlagen der Hersteller bekannt ist. Die Prüfung findet typische Fehler wie fehlende FI-Schalter oder Kurzschlüsse in der Zeichnung. Eine Prüfung durch eine Elektrofachkraft ersetzt sie nicht.

Schnellaufnahme: `Photo` lädt das Foto aufrecht, `PanelReader` liest die Aufdrucke (PP-OCRv5 mobile, Apache 2.0, aus `PaddlePaddle/PP-OCRv5_mobile_det_onnx` und `PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx`, umgebaut mit `tools/ocr_umbauen.py`), `verteilerfoto.js` leitet daraus Reihen, Reihenfolge und Werte ab. Unsicheres wird zum Nachsehen markiert, übernommen wird erst nach Bestätigung. `PanelReaderTest` wertet mit gesetztem `RS_VERTEILER` eigene Fotos aus. Solche Fotos gehören nicht ins Repository.

## Materialliste
`material.js` leitet die Liste aus Plan und Verteilern ab: Unterputzdosen, Einsätze, Wippen und Rahmen je Bauteil, Leitungen, Nagelschellen und Klemmen, dazu Verdrahtungsdraht, Aderendhülsen und Phasenschienen im Verteiler. Geräte, Lampen, Wallboxen, Möbel, Sanitärobjekte, Heizkörper, Türen und Fenster stehen nicht darin (`isMaterial`). Bauteile im Dosenraster (71 mm) auf gleicher Höhe teilen sich einen Rahmen. Nagelschellen zählen alle 30 cm, senkrecht alle 40 cm (Richtwerte nach VdS 2025). Drahtlängen sind aus der Lage im Verteiler geschätzt, ohne eingetragene Verdrahtung gilt der Vorschlag der App. Die Liste steht unter „Exportieren“ zum Ansehen, als CSV und im PDF.

## Möbel und Küche
Möbel stehen in `catalog.js` (`moebel`, ohne Stromkreis) und in der Leiste nach Räumen sortiert. Küchenzeilen und Schränke (`satz`) bestehen aus Elementen: `teile: [{ k: Art, w: Breite }]` von links nach rechts, dazu `farbe`, `platte`, `griff`. `moebel.js` enthält Regeln, Zeichnung und Einrasten, `moebelui.js` das Eigenschaftenfeld, `moebel3d.js` die 3D-Modelle. Schränke rasten bündig an Ecken und Nachbarn ein und stellen sich beim Setzen nicht vor Türen, frei stehende Möbel drehen sich mit dem Rücken zur Wand. Accesspoints mit `poe` bekommen ihren Strom über das Netzwerkkabel, der für die Steckdose übernimmt Lage und Stromkreis der nächsten Steckdose.

## Prüfprotokoll
Im Verteiler unter „Prüfung“. Messwerte liegen je Stromkreis und FI in `tests`, die Angaben zur Prüfung in einem Eintrag mit `part: "@"`. Die App vergleicht mit diesen Grenzwerten:
- Isolationswiderstand: 1 MΩ (DIN VDE 0100-600), bei Wiederholungsprüfungen 1000 Ω/V, mit angeschlossenen Verbrauchern 300 Ω/V (DIN VDE 0105-100)
- Schleifenimpedanz: 230 V geteilt durch den Sofortauslösestrom (B 5-fach, C 10-fach, D 20-fach, K 14-fach, Z 3-fach), ab zwei Dritteln davon ein Hinweis. Mit FI davor ist ein zu hoher Wert nur ein Hinweis, im TT-System ist der FI Pflicht
- FI: höchstens Nennfehlerstrom, 300 ms und 50 V. Zeitverzögerte FI (Typ S) kennt die App nicht
- Schutzleiter: ohne festen Grenzwert, über 1 Ω ein Hinweis

Das Ergebnis ist nur ohne Lücken und ohne Mangel „in Ordnung“. Bestätigen muss es eine Elektrofachkraft.

## Fotos der Wände
Im Projekt steht je Foto nur ein Eintrag in `photos` (Raum, Wand `edge` wie bei Bauteilen, Notiz, Datum, Größe). Das Bild selbst, ein JPEG mit höchstens 2048 Punkten Kantenlänge, liegt daneben und hat dieselbe Kennung. Es ändert sich nie. `fotos.js` ist die Oberfläche, die Übertragung steht in `cloud.js`: Erst legt der Abgleich den Eintrag an, dann folgt das Bild. Offline-Kopien laden fehlende Bilder von selbst, aber nicht über Mobilfunk. Dort kommt ein Bild erst beim Ansehen.

Mit Fotos ist die Projektdatei ein ZIP (`paket.js`): `projekt.json` und je Wand ein Ordner mit Bildern, auf jedem PC lesbar. Eine Sicherung enthält stattdessen `sicherung.json`. Mit Passwort wird daraus eine Datei `.raumader` in Blöcken zu 1 MB, AES-256-GCM. Ohne Fotos bleibt es bei der JSON-Datei. Andere Ansichten öffnen die Fotos einer Wand mit `app.openPhotos(raumId, wandnummer)`.

## Treppen

`web/src/treppe.js` rechnet aus Art und Maßen (`stair` am Bauteil `treppe`) die Form jeder Stufe, daraus entstehen Plan (`stairSvg`), 3D (`treppe3d.js`), Eigenschaftenfeld (`treppeui.js`) und die Öffnung in der Decke (`wells`). n Steigungen ergeben n − 1 Stufen, die letzte endet auf dem Boden der oberen Etage. Gewendelte Stufen sind auf der Lauflinie gleich tief und innen verzogen. Grenzwerte: DIN 18065 für Wohnungen. Treppen aus älteren Versionen ohne `stair` bleiben gerade und gleich groß.

Bauteile mit `ohneStrom: 1` in `catalog.js` bekommen keinen Stromkreis. Überall `hasCircuit` und `circuitOf` benutzen, nicht `d.circuit` direkt: In alten Projekten kann dort noch etwas stehen.

## Gliederung der Oberfläche
- **Unten:** fünf Bereiche (`DOCK`). Ein Tipp zeigt die Gruppen, der nächste die Teile. Aufgeklappt steht beides nebeneinander (`duo`). Lange Listen zeigen zuerst das Häufige, der Rest kommt mit „weitere anzeigen“ (`short`). Jedes Teil steht genau einmal in der Leiste, ein Test prüft das.
- **Oben links:** „Jetzt“ und „Planung“. Beim ersten Tipp auf „Planung“ fragt die App, ob das Projekt ein Umbau wird. **Oben rechts:** „Plan“ und „3D“.
- **Kopfzeile:** „Ansicht“ bestimmt, was zu sehen ist, samt „Nur ansehen“ und „Nur das Ergebnis der Planung“. „Menü“ enthält Hilfen, Prüfungen und Ausgaben (`MENU`). Neue Funktionen gehören in eine Gruppe oder ins Menü, nicht als Knopf auf den Plan.
- **In 3D:** unten Ansehen, Begehen, Leitungen und Nacht, rechts das ganze Haus oder ein Stockwerk, beim Begehen auch der Garten.

## Bestand und Umbau
Mit `umbau: 1` am Projekt unterscheidet der Plan Bestand (grau), „kommt weg“ (gelb, durchgekreuzt) und neu (rot). Der Zustand steht im Feld `bau` an Öffnungen, Bauteilen und Leitungen: `"alt"`, `"weg"`, ohne Feld ist das Teil neu. Die Ansichten „Planung“ (`alles`), „Jetzt“ (`alt`) und „Ergebnis“ (`neu`) zeigen mit `phaseFloor` eine gefilterte Etage, gespeichert wird immer die ganze. Neue Teile bekommen den Zustand der gerade gezeigten Ansicht.

Wände ergeben sich aus den Räumen. Ein Eintrag `type: "wand"` in `openings` mit `bau: "weg"` nimmt deshalb ein Stück Wand in voller Höhe heraus, ohne `bau` kennzeichnet er eine neue Wand. Eine neue Wand teilt den Raum (`splitRoom`). Leitungen zu Bauteilen an einer entfernten Wand enden in der Ansicht „Ergebnis“ am letzten verbliebenen Bauteil.

`blind: 1` an einem Bauteil heißt: Verlauf der Leitung unbekannt. Die App verlegt dorthin nichts, und die Prüfung meldet die fehlende Leitung nicht. Hängt später eine Leitung daran, gilt das Feld nicht mehr. Die Materialliste zählt nur neue Teile. Ob eine Wand trägt, weiß die App nicht.

## Verlegeart und Kabelschlitze
Strom- und Netzwerkleitungen haben drei freiwillige Felder: `lage` (`"ap"` Aufputz, `"kanal"`, ohne Feld unterputz), `rohr: 1` (Kabel im Rohr) und `schlitz: 1` (Kabelschlitz nötig). Ein leeres Rohr ist die Leitungsart `rohr`. Passt etwas nicht zusammen, gilt zuerst `lage`: im Kanal zählen `rohr` und `schlitz` nicht, auf Putz nicht `schlitz`. Rechnen und Zeichnen stehen in `verlegeart.js`, das Eigenschaftenfeld in `verlegeartui.js`.

Schlitze werden nicht gespeichert, sondern aus den Leitungen berechnet (`slits`): Nebeneinander liegende Leitungen teilen sich einen, Türen und Fenster bleiben frei. Breite mindestens 3 cm, Tiefe Leitung plus 5 mm, ohne Putz. Beim Umbau bekommt jede neue Leitung unter Putz von selbst einen, Bestand nie. Die Hinweise in der Wandansicht folgen den Grenzen für nachträgliche Schlitze ohne statischen Nachweis (DIN EN 1996-1-1/NA, Mauerwerk). Die Stärke einer Außenwand kennt die App nicht und prüft dort keine Tiefe. Die Materialliste zählt Rohre, Kanäle und Schellen.

## Stockwerke

- Tippe oben auf den Namen des Stockwerks. Dort legst du Stockwerke an (ganz oben oder ganz unten), änderst die Reihenfolge und übernimmst den Grundriss eines anderen Stockwerks, entweder mit allen Räumen oder nur mit den Außenwänden.
- Leitungen gehen durch Deckendurchbrüche ins nächste Stockwerk: beim Zeichnen auf „Stockwerk“ tippen. „Leitungen verlegen“ holt den Strom von selbst vom nächsten Sicherungskasten, wenn das Stockwerk keinen eigenen hat.
- Technik (`web/src/etagen.js`): `floors` läuft von unten nach oben, `ord` hält die Reihenfolge für den Abgleich fest. Ein Durchbruch besteht aus zwei Bauteilen mit demselben `steig`, `z` ist die Höhe, bis zu der die Leitung auf diesem Stockwerk läuft. Jede Leitung gehört zu einem Stockwerk, Stücke eines Kabels tragen dasselbe `kabel`. `follow` führt nach jeder Bearbeitung die Gegenstücke nach.
- Außenwände laufen außen gerade durch: Absätze und schmale Nuten bis 30 cm füllt die Wand aus (`straighten` in `geom.js`). Die Raummaße ändern sich dadurch nicht.

## Haus und Begehen

- Ein gewähltes Stockwerk ist aufgeschnitten zu sehen, „Ganzes Haus“ zeigt alle Stockwerke mit Fassade und flachem Dach, „Begehen“ stellt einen mitten hinein.
- Beim Begehen stehen alle Stockwerke. Man geht mit dem Steuerkreuz über die Treppen oder tippt eine Treppe an, dann geht es von selbst hinauf oder hinab. Türen öffnen sich beim Näherkommen, auch Haus-, Balkon- und Terrassentür. Das gewählte Stockwerk in der Kopfzeile geht mit.
- Technik (`web/src/gehen.js`, ohne three): `buildWorld` sammelt Böden, Treppenstufen, Gelände und Wände aller Stockwerke, `stand` sagt, worauf man an einer Stelle steht oder dass es dort nicht weitergeht (Stufe über 32 cm, Abgrund über 45 cm, zu wenig Kopfhöhe), `walk` macht einen Schritt und gleitet an Hindernissen entlang, `stairWay` liefert den Weg über eine Treppe.
- Ebenerdig ist das unterste Stockwerk, das nicht Keller oder Untergeschoss heißt (`groundFloor` in `etagen.js`).

## Garten und Außenbereich
Der Garten gehört zu dem Stockwerk, auf dem er angelegt wird. „Garten anlegen“ im Bereich Garten setzt in einem Schritt Rasen, Haussockel und eine Terrasse vor jede Terrassen- und Balkontür.

- Höhen: Der Haussockel bestimmt, wie weit das Gelände unter dem Fußboden liegt, ohne Sockel sind es 30 cm. Terrassen, Beete und Pools haben eine eigene Anhöhung darüber. Was darauf steht, kommt mit. Die Außentreppe übernimmt Höhe und Richtung von der nächsten Kante.
- Flächen haben im Feld `form` ihre Ecken um die Mitte, vor der Drehung. Fehlt es, ist die Fläche ein Rechteck aus `w` und `d`. Belag oder Art steht in `platte`.
- Draußen gehen auch Steckdosensäule, Wegleuchte, Gartenstrahler und Wasserzapfstelle. Erdkabel (NYY-J) liegen dort 60 cm tief. Strom- und Wasserteile stehen in der Materialliste, Gartenteile nicht.
- Technik: `garten.js` rechnet (Höhen, Formen, Hindernisse, Zeichnung), `gartenui.js` ist das Eigenschaftenfeld, `garten3d.js` baut die Modelle. Beim Begehen kommen Höhe und Hindernisse aus `bodenHoehe` und `hindernisse`.

## Ansichtsmodus
Im Ansichtsmodus lässt sich nichts ändern. Ein angetippter Schalter oder eine Steckdose lässt alles leuchten, was über Leitungen damit verbunden ist (`connected` in `verbund.js`). Die Suche endet am Verteiler, sonst leuchtete die ganze Wohnung. Der Modus gilt nur auf dem Gerät und wird nicht gespeichert.

## Projektdatei
JSON mit `format: "raumstrom"` und `v: 1`, Maße in cm. Jeder Raum, jedes Bauteil und jede Leitung hat eine eindeutige `id`, damit der Server Änderungen mehrerer Geräte zusammenführen kann. `std` enthält die Standardmaße des Projekts, `hz` an einem Bauteil die gewählte Höhenart (fehlt bei eigenem Maß). Prüfung beim Import: `parseProject` in `web/src/model.js`.

Die Kennungen `raumstrom` (Dateiformat) und `de.raumstrom.app` (Paketname) stammen vom früheren Namen und bleiben, damit alte Projekte und Updates funktionieren.
