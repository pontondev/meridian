# Meridian

A personal world clock and time-zone planner. It's a static web app (PWA)
that installs to the iPhone/iPad Home Screen and also runs in desktop browsers.

Live site: https://pontondev.github.io/meridian/

## How it's built

Plain HTML, CSS and JavaScript modules. No framework, no build step and no
accounts. Weather comes from Open-Meteo, which needs no API key.

| Path | What it does |
| --- | --- |
| `index.html` | The page: top bar, cards container, dock, and the three sheets |
| `css/app.css` | All styles; colors and sizes are variables at the top |
| `js/app.js` | State, card rendering, sheets, and wiring everything together |
| `js/ruler.js` | Hour strips: cell building, work-hour overlap, drag/momentum/snap |
| `js/time.js` | Time-zone helpers (offsets, labels, ruler hours), all built on `Intl` |
| `js/sun.js` | Sun elevation (NOAA equations), sky colors, moon phase |
| `js/weather.js` | Open-Meteo forecast: one batched request, 30-minute cache |
| `js/cities.js` | Built-in city list, Open-Meteo city search, home city from time zone |
| `js/storage.js` | Saving to localStorage and the "setup link" |
| `js/icons.js` | Hand-drawn SVG icons (weather and buttons) |
| `js/zones.js` | Coordinates for every time zone (generated, don't edit by hand) |
| `sw.js` | Service worker for offline use (list new files in `SHELL`) |
| `tests/cases.js` | Tests, run in Node or in the browser |
| `tools/` | One-off scripts that generate `js/zones.js` and the icons |

### Common changes

- **Colors:** the variables at the top of `css/app.css`. Sky colors are `SKY_STOPS` in `js/sun.js`.
- **Default cities:** `defaultCities` in `js/cities.js`. Built-in search list: `FALLBACK` in the same file.
- **Preview range:** `RANGE_BACK` / `RANGE_AHEAD` in `js/ruler.js`. If you change them, also change the slider's `min`/`max` in `index.html`.
- **New JS file:** add it to `SHELL` in `sw.js` so it works offline.

## Run it locally

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080/. The service worker is off on `localhost`,
so your edits show up on a normal reload. Add `?sw` to the URL to test offline mode.

## Tests

```bash
node tests/run.mjs
```

You can also open `/tests.html` in any browser, including Safari on the
iPhone. GitHub runs the tests on every pull request.

## Deploying

Every merge to `main` deploys to GitHub Pages through
`.github/workflows/pages.yml`. The workflow writes the commit id into
`sw.js`, so installed copies pick up the new version on their next launch.

## Credits

- Font: [Manrope](https://github.com/sharanda/manrope), SIL Open Font License (`fonts/OFL.txt`).
- Time zone coordinates: IANA tz database (public domain).
- Weather: [Open-Meteo.com](https://open-meteo.com/), CC BY 4.0.
