# Fitness Tracker

Persönliche Trainings-App für Android. Trainingstag wählen, Sätze und Gewichte abhaken, Fortschritt auswerten. Die Daten liegen in einem Google Sheet, die App funktioniert auch ohne Empfang.

## Einrichtung

### 1. App veröffentlichen (GitHub Pages)

1. Den Entwicklungsstand nach `main` übernehmen.
2. Repository öffnen: **Settings > General > Danger Zone > Change visibility > Public**. Im kostenlosen GitHub-Tarif geht Pages nur mit öffentlichen Repositories. Der Code enthält weder Trainingsdaten noch Zugangsdaten.
3. **Settings > Pages > Deploy from a branch**, Branch `main`, Ordner `/docs`, speichern.
4. Nach wenigen Minuten zeigt dieselbe Seite die Adresse der App.

### 2. Google Sheet verbinden (am PC)

1. Im Sheet **Erweiterungen > Apps Script** öffnen, den vorhandenen Code durch den Inhalt von [`apps-script/Code.gs`](apps-script/Code.gs) ersetzen und speichern.
2. Oben die Funktion `einrichten` auswählen, **Ausführen** klicken und den Zugriff erlauben. Google warnt vor einer nicht überprüften App, das ist dein eigenes Script: **Erweitert > Weiter**.
3. Den Verbindungscode aus dem Ausführungsprotokoll kopieren.
4. **Bereitstellen > Neue Bereitstellung**, Typ **Web-App**, Ausführen als **Ich**, Zugriff **Jeder**. Die Adresse (endet mit `/exec`) kopieren.
5. Die App am PC öffnen, in den Einstellungen Adresse und Code eintragen und verbinden.

### 3. Aufs Handy bringen

1. Am PC in den App-Einstellungen **Handy verbinden** wählen und den QR-Code mit der Handykamera scannen.
2. In Chrome öffnen und **Verbinden** bestätigen.
3. Chrome-Menü > **Zum Startbildschirm hinzufügen > Installieren**.

## Sicherheit

"Zugriff Jeder" bedeutet, dass die Adresse ohne Google-Anmeldung erreichbar ist. Ohne den Verbindungscode liefert sie keine Daten. Wurde der Code weitergegeben, im Script `neuerVerbindungscode` ausführen und die Geräte neu verbinden. Das Script darf nur auf dieses eine Sheet zugreifen.

## Blätter im Sheet

| Blatt | Inhalt |
|---|---|
| Plan | Trainingstage und Übungen, darf direkt im Sheet bearbeitet werden |
| Trainings | Eine Zeile pro Training mit Dauer, Körpergewicht und Notiz |
| Sätze | Eine Zeile pro Satz mit Gewicht und Wiederholungen |
| Übungsnotizen | Notizen zu einzelnen Übungen |

Spalten dürfen umsortiert, aber nicht umbenannt werden. Die Training-ID verbindet die Blätter und darf nicht verändert werden.

## Entwicklung

Kein Framework und kein Bundler. `docs/` ist die fertige App.

```bash
npm start        # lokal auf http://localhost:8080
npm run build    # nach jeder Änderung in docs/, sonst erhalten Handys kein Update
npm test         # Rechenlogik und Sheet-Script
node tests/e2e.cjs            # kompletter Durchlauf im Browser, benötigt Playwright
node tests/e2e-progress.cjs   # Stillstand, Wiedereinstieg, Zusatztag
```

Nach Änderungen an `Code.gs` im Apps-Script-Editor unter **Bereitstellungen verwalten > Bearbeiten** eine **neue Version** wählen, dann bleibt die Adresse gleich.

QR-Codes: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) von Kazuhiko Arase, MIT-Lizenz.
