# Meridian

A personal world clock and time-zone planner. It's a static web app (PWA)
that installs to the iPhone/iPad Home Screen and also runs in desktop browsers.

Live site: https://pontondev.github.io/meridian/

## How it's built

Plain HTML, CSS and JavaScript modules. No framework, no build step and no
accounts. Weather comes from Open-Meteo, which needs no API key.

| Path | What it does |
| --- | --- |
| `index.html` | The page |
| `css/app.css` | All styles; colors and sizes are variables at the top |
| `js/app.js` | Starts the app |
| `js/time.js` | Time-zone helpers (offsets, labels, ruler hours), all built on `Intl` |
| `js/sun.js` | Sun elevation (NOAA equations) and sky colors |
| `js/zones.js` | Coordinates for every time zone (generated, don't edit by hand) |
| `sw.js` | Service worker for offline use |
| `tests/cases.js` | Tests, run in Node or in the browser |
| `tools/` | One-off scripts that generate `js/zones.js` and the icons |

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
