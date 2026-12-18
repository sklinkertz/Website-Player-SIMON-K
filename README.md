# Website Player SIMON K

Eigener, schlanker HTML5-Videoplayer als Vimeo-Ersatz für Pitch-Seiten.

- Play/Pause (Button, Klick aufs Video, großer Play-Button)
- Lautstärke-Regler und Stumm-Taste
- Vollbild an und aus (Button, Doppelklick, Taste F; auf dem iPhone natives Vollbild)
- Zeitstrahl mit Fortschritt, gepuffertem Bereich, Klicken und Ziehen zum Springen, Zeit-Tooltip
- Zeitanzeige mit Sekunden: `1:23 / 5:40`
- Spielt **HLS** (`.m3u8`, mehrere Qualitätsstufen, über [hls.js](https://github.com/video-dev/hls.js), wird nur bei Bedarf nachgeladen) und **MP4**
- Tastatur: Leertaste/K, F, M, ←/→ (5 s), ↑/↓ (Lautstärke)
- Keine Abhängigkeiten außer hls.js, kein Build-Schritt, keine Tracker

## Einbinden

```html
<link rel="stylesheet" href="https://DEINE-DOMAIN/cheesyplayer/src/player.css">

<div data-cheesy-player
     data-src="https://video.example.com/pitch-01/master.m3u8"
     data-poster="https://video.example.com/pitch-01/poster.jpg"></div>

<script src="https://DEINE-DOMAIN/cheesyplayer/src/player.js"></script>
```

Der Player findet hls.js automatisch unter `../vendor/hls.light.min.js` relativ zu `player.js`.
Liegt es woanders: `data-hls-url="…/hls.light.min.js"`.

Per JavaScript:

```js
const p = CheesyPlayer.mount(document.querySelector('#video'), { src: 'film.m3u8' });
p.load('anderer-film.mp4');
```

Farben über CSS-Variablen anpassen:

```css
.cp { --cp-accent: #e63946; }
```

## Videos vorbereiten (HLS)

```bash
tools/make-hls.sh film.mp4 ausgabe/film
# -> ausgabe/film/master.m3u8 mit 1080p, 720p, 480p
```

Das Skript erwartet eine Tonspur im Video. Den ganzen Ordner auf den Video-Server laden und `master.m3u8` als `data-src` angeben.

**Wichtig für den Server:** Er muss CORS erlauben (`Access-Control-Allow-Origin` für die Pitch-Domain), wenn Player-Seite und Videos auf verschiedenen Domains liegen. Für MP4 muss er Range-Requests können (Caddy, nginx, GitHub Pages können das).

## Demo lokal

```bash
npx http-server -p 8080
# http://localhost:8080
```

`python -m http.server` eignet sich nicht für MP4: es kann keine Range-Requests, dann funktioniert Springen im MP4 nicht.

## Lizenz

hls.js steht unter Apache-2.0 (`vendor/hls.js-LICENSE`).
