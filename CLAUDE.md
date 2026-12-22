# Campingbuch – Projektgedächtnis

Private Offline-PWA fürs iPhone (Homescreen-App): Reise-Logbuch, Campingplätze, Checklisten, Ausrüstung.
Daten nur lokal (IndexedDB), kein Login, keine Cloud, keine Synchronisation. Sprache Deutsch (CH, ss statt ß), CHF, metrisch.

- **Hosting:** GitHub Pages aus `main`, Root. Adresse: `https://motdf2.github.io/Campingbuch/`
- **Repository:** öffentlich (Pages im Gratis-Plan). Keine Geheimnisse und keine persönlichen Namen in den Code.

## Dateien
| Datei | Zweck |
|---|---|
| `index.html` | gesamte App (HTML, CSS, JS inline, keine externen Abhängigkeiten) |
| `sw.js` | Service Worker: HTML/Manifest network-first mit `no-store` (max. 1,5 s warten, dann Cache; Serverfehler → Cache), PNG cache-first |
| `manifest.json` | Name, Icons, `display: standalone` |
| `icon-192.png`, `icon-512.png` | App-Icon (Zelt auf Grün) |
| `CLAUDE.md` | diese Datei |

## Pflichtschritte bei jeder Änderung
1. `CACHE_NAME` in `sw.js` hochzählen (`campingbuch-vN`). Die App zeigt die Version aus dem Cache-Namen an (Einstellungen).
2. Prüfskript (Skill «app-handy-offline», Anhang D) ohne Fehler; Browsertest 390 × 844 (laden, Datensatz anlegen, neu laden, keine Konsolenfehler).
3. Diese Datei nachführen (Datenmodell, Regeln, entfernte Funktionen).

## Git-Ablauf
Aktuellen `main` holen → eigener Branch → Commit (deutsch, kurz, mit Version) → Push → PR gegen `main` per REST (`gh api repos/MOTDF2/Campingbuch/pulls ...`) → selbst mergen (`gh api -X PUT .../pulls/<nr>/merge -f merge_method=merge`), sobald Prüfskript und Browsertest grün sind. Nicht mergen bei Fehlern oder Konflikten.

## Datenmodell (IndexedDB `campingbuch-db`, Version 1) – Namen nie ändern
Object Store `kv` (Key → Wert):
- `settings`: `{ defaultMode: 'wohnwagen'|'zelt', categories: [string], lastBackup: ISO|null, hideDone: bool, firstUse: ISO }`
- `items`: `[{ id, name, category, mode: 'wohnwagen'|'zelt'|'beide', qty, location, condition: 'ok'|'reparieren'|'ersetzen', note, updated }]`
- `templates`: `[{ id, name, mode, entries: [Entry] }]`
- `lists`: `[{ id, name, mode, tripId|null, created, entries: [Entry] }]`
- Entry: `{ id, text, group, itemId|null, qty, checked }` – `group` ist freier Text (Kategorie oder z. B. «Packtag Keller»); Reihenfolge der Gruppen = erstes Auftreten.
- `trips`: `[{ id, title, from: 'YYYY-MM-DD', to, mode, persons, siteIds: [id], costs: { platz, treibstoff, essen, ausfluege, sonstiges }, notes, feedback: string (ein Punkt pro Zeile), feedbackDone: [Zeilentext], sitesAsked: [siteId] }]` – `sitesAsked`: Plätze, bei denen «Warst du auf …?» mit Nein beantwortet wurde
- `sites`: `[{ id, name, place, country, lat, lon, price|null, currency ('CHF' oder z. B. 'EUR'), priceNote, rating 0–5, status: 'besucht'|'willhin'|'nie', notes }]`

Object Store `photos`: Key `trip:<id>` bzw. `site:<id>` → `{ buf: ArrayBuffer (JPEG), type, w, h }`. Lange Seite max. 1600 px, JPEG 0,8. Ein Foto pro Reise bzw. Platz.

Neue Felder immer optional (`Object.assign(createX(), alt)` in `NORMALIZE`).

## Backup-Format
`{ app: 'campingbuch', version: 1, exported: ISO, data: { settings, items, templates, lists, trips, sites }, photos: { key: { type, w, h, data: base64 } } }`
Import prüft `app` und `version`, überspringt Einträge ohne gültige `id` oder Namen, fragt vor dem Überschreiben, ersetzt alles (inkl. Fotos) in einer einzigen Transaktion (bei Fehler bleiben die alten Daten). Export übers Teilen-Menü; Datei wird beim Öffnen der Einstellungen vorbereitet, damit `navigator.share` synchron im Tipp läuft. Erinnerung auf der Übersicht nach jeder beendeten Reise, die nach der letzten Sicherung endete, sonst wenn letzte Sicherung (oder erster Start, falls nie gesichert) älter als 180 Tage ist und Daten vorhanden sind.

## Speicher-Regeln (seit v2)
- `Storage.get` gibt Lesefehler weiter. «Nicht lesbar» nie als «leer» behandeln: Fehleransicht mit «Erneut versuchen», `Storage.set` ist gesperrt, bis `dataLoaded` gesetzt ist. Vorlagen nur anlegen, wenn alle Keys fehlen.
- Gespeichert gilt erst nach `tx.oncomplete`; `persist()` liefert `true` bei Erfolg. Bei verlorener Verbindung verbindet `idbTx` einmal neu.
- `sheetSave` ist gegen Doppeltipp gesperrt; Foto zuerst speichern, dann den Datensatz anlegen. Neue Plätze aus dem Reiseformular liegen bis zum Sichern in `form.newSites`.
- `sw.js`: `skipWaiting` erst nach vollständigem `addAll`; sonst neuen Cache löschen und alten Worker behalten.
- `navigator.storage.persist()` wird beim Start angefragt, Status in den Einstellungen.

## Fachregeln
- Standard Wohnwagen (Einstellung). Auswahl pro Reise und pro Checkliste/Vorlage. Ausrüstung: Wohnwagen, Zelt oder beide.
- Filter «Wohnwagen» im Inventar zeigt Wohnwagen + beide; Liste aus Inventar übernimmt Gegenstände der gewählten Art + beide.
- Nächte = Tage zwischen Von und Bis. Kosten pro Nacht in der Statistik (überall, `costPerNight`) nur aus beendeten Reisen mit erfassten Kosten. Laufende Reisen zählen die Nächte bis heute (`nightsSoFar`).
- Beträge über `parseAmount`: ungültig oder mehrdeutig (z. B. «1.234») → Meldung, nie still kürzen.
- «Bis» folgt «Von», solange «Bis» nicht selbst gewählt wurde.
- Checklisten/Vorlagen: «Punkte bearbeiten» = Text, Menge, Gruppe ändern, Punkte und Gruppen verschieben, löschen mit «Rückgängig». Gruppen einklappbar (nur Sitzung), «Erledigte ausblenden» bleibt gespeichert.
- Reise kopieren: ohne Datum, Kosten, Notizen, Foto; Checklisten auf Wunsch ohne Haken.
- Platz «will hin» auf beendeter Reise → Rückfrage auf der Übersicht, nie automatisch umstellen.
- Statistik zählt Reisen, die begonnen haben (Von ≤ heute). Nächste Reise = früheste mit Bis ≥ heute.
- Statistik nur in CHF; Fremdwährungspreise der Plätze fliessen nicht ein.
- «Was hat gefehlt / war zu viel?»: jede Zeile in der Reise mit «In Checkliste» in Vorlage oder Liste übernehmen; übernommene Zeilen werden in `feedbackDone` gemerkt.
- Vorlagen beim ersten Start aus dem Vorschlag des Nutzers (Packliste_Vorschlag.docx): «Ferien Wohnwagen» (nach Zeitpunkt und Ort gegliedert: Einige Tage zuvor, Packtag OG/EG/Keller/Schopf, Abreisetag, Vor dem Abfahren), «Wochenende Wohnwagen», «Wochenende Zelt». Personennamen bewusst neutralisiert (öffentliches Repo); der Nutzer passt sie in der App an.
- Kategorien in den Einstellungen bearbeitbar; «Sonstiges» nicht löschbar; Umbenennen zieht Ausrüstung und Listengruppen nach.
- Karte: Apple Karten (`maps.apple.com/?ll=`) und Google Maps; GPS per `navigator.geolocation`.

## Teilen / Export
- PDF selbst erzeugt (`PDFDoc`: Helvetica/WinAnsi, Fotos per DCTDecode, Fusszeile mit Seitenzahl): Reise, Platzliste (aktueller Filter), Checkliste.
- PDF-Text über `pdfText`: Zeichen ausserhalb WinAnsi werden zum Grundbuchstaben (č → c), Emojis entfallen.
- PNG für Checklisten (Canvas, 1080 px breit).
- Teilen über `navigator.share({ files })` ohne title/text; bei `NotAllowedError` Dialog «Datei bereit» mit zweitem Tipp; ohne Share-API Download.

## iOS-Erkenntnisse
Layout nach Skill Anhang A: Kopf/Fuss fix, Höhe per JS gemessen, Seite scrollt, Sheets auf `visualViewport`. Keine vh-Höhen, kein `transform` beim Seitenwechsel, `status-bar-style` = `default`, Eingaben ≥ 16 px. `[data-act]{cursor:pointer}` nicht entfernen (Klick-Delegation auf iOS).

## Bewusst nicht eingebaut
- Gewicht in Checklisten (Vorgabe Nutzer).
- `window.print()`, externe Bibliotheken, `localStorage`.

## Offene Punkte
- Auf dem iPhone noch nicht getestet (Teilen-Menü, GPS, Tastatur, Safe-Area).
- GitHub Pages ist aktiv (geprüft 22.12.2026).
