<p align="center">
  <img src="static/logo-dark-on-light.svg" alt="Phil-ament" width="420" />
</p>

# Phil-ament

Phil-ament is a small, self-hosted inventory for 3D-printing filament. It counts whole rolls. It runs as one container, stores a SQLite database in a folder you keep, and is meant to be used from a phone on your home network.

The image is published to `ghcr.io/lyte/phil-ament`.

## Run it

Install Docker, save the [`docker-compose.yml`](docker-compose.yml) from this repository into an empty folder, and start it:

```bash
mkdir -p phil-ament/data
cd phil-ament
# put docker-compose.yml here
docker compose up -d
```

Open `http://localhost:7720`. Your database is the `data` folder next to the compose file. It stays put when you update.

Step-by-step instructions for a Synology NAS, CasaOS, a Raspberry Pi, and any other Docker host are in [docs/install.md](docs/install.md). CasaOS uses [`docker-compose.casaos.yml`](docker-compose.casaos.yml).

Updating is:

```bash
docker compose pull && docker compose up -d
```

## Link previews

Pasting Phil-ament's address into a chat shows a preview card. The picture is served by Phil-ament itself, so the card works while this repository is private. On a home network you do not set anything. Phil-ament fills in the picture's address from the request.

If a tunnel or reverse proxy gives the site its own public name, set `PUBLIC_URL` so the card uses that name. This is optional. In [`docker-compose.yml`](docker-compose.yml) the line is commented out:

```yaml
# - PUBLIC_URL=https://filament.example.com
```

Delete the `# ` and put your own address, with `https://` or `http://` and no slash at the end. Leave the line commented out if you only open Phil-ament at home, for example at `http://192.168.1.20:7720`. On CasaOS, add an environment variable named `PUBLIC_URL` in the same way, or leave it unset.

## What it does

- Inventory list with search, material chips, plus/minus steppers, and an optional per-item Low flag (off unless you turn on tracking, then shown at 1 roll or fewer).
- Add a filament by brand, type, and color. Adding the same combination increases its count.
- Scan a spool label from Add filament. A code is read first, then the printed name, on the phone. Brand, type, and color are filled in for you to check before anything is saved. On plain HTTP the live camera is unavailable, so you take or choose a photo instead. The live camera needs HTTPS, such as a Cloudflare tunnel.
- Edit a roll: count, notes, and the recommended hot-end temperature when the catalog has one.
- Settings for appearance (system, light, or dark), basic or full materials, optional login, CSV or JSON export, and import.
- Whole 1 kg rolls. The database still stores `roll_weight_g` as 1000.

Import reads a Phil-ament CSV or JSON export, or a Spoolman export of spools or filaments (CSV or JSON, including the flattened files Spoolman downloads and the same fields nested). Each Spoolman spool counts as one 1 kg roll. Remaining weight is ignored, and archived spools are skipped. A filament export has no spool count, so each filament counts as one roll. Brands and colors are matched to the bundled SpoolmanDB and Generic catalog when the name or color matches. Anything else is kept as a custom brand or color. You preview the rows first, then either add them (quantities combine for the same brand, material, and color) or replace the inventory.

Login is off until you turn it on in Settings. The password is stored as a scrypt hash. On a home network the site is plain HTTP, such as `http://192.168.1.20:7720`, and the session cookie is kept. Behind an HTTPS reverse proxy that sends `X-Forwarded-Proto: https`, the cookie is marked Secure.

If you forget the password, or sign-in will not let you in, see [If you are locked out](#if-you-are-locked-out).

## If you are locked out

You do not need to edit the database. Either of these turns login off and clears the password. Open the site again, then turn login on in Settings if you still want a password.

From a terminal on the machine that runs the container:

```bash
docker exec phil-ament node scripts/disable-login.mjs
```

That takes effect immediately. Use the name from `docker ps` if the container is not called `phil-ament`.

Or set `PHIL_DISABLE_LOGIN=1` and restart. In `docker-compose.yml`, under `environment`:

```yaml
- PHIL_DISABLE_LOGIN=1
```

```bash
docker compose up -d
```

On CasaOS, add `PHIL_DISABLE_LOGIN` with the value `1` in the app's environment and restart the app. Remove that variable and restart again before you turn login back on. If you leave it set, every restart turns login off. `PHILAMENT_RESET_AUTH=1` does the same thing.

The same steps are in [Forgot the password](docs/install.md#forgot-the-password).

## Catalog

Brand colors and extruder temperatures are seeded from [SpoolmanDB](https://github.com/Donkie/SpoolmanDB) by Donkie and contributors. SpoolmanDB is MIT licensed. The copyright, permission notice, snapshot commit, and retrieval date are kept next to the bundled data in [`src/lib/server/catalog/NOTICE`](src/lib/server/catalog/NOTICE).

Phil-ament also adds a Generic brand with a short list of plain colors (white, black, grey, red, and so on). Those colors have no hot-end temperature.

In brand pickers, Bambu Lab, Sunlu, eSun, Ziro, Overture, and Creality come first, then Generic, then every other brand alphabetically.

Basic materials (the default) are PLA, PETG, TPU, ABS, and their variants, such as PLA+, PLA Silk, PLA Matte, PETG-CF, and TPU 95A. Full shows the rest of the catalog.

A GitHub Action refreshes that snapshot on the 1st of each month and opens a pull request when SpoolmanDB has a new commit. The running app never downloads catalog data. To refresh the snapshot on your own machine, run `npm run catalog:update` (this needs git and a network connection). The one-time repository setting, and how to make CI run on that pull request, are in [Catalog updates](docs/catalog.md).

## Logos and icons

The header uses `static/logo-dark-on-light.svg` on a light background and `static/logo-white-on-dark.svg` on a dark background. They are the same logo. The dark file only lightens the grey (`#49494a` to `#a8a8a9`) so the wordmark stays readable. The blue stays `#00adee`.

The app icon is `static/icon.svg`. It is the favicon, the Apple touch icon, and the PWA icons. `npm run icons` writes `static/favicon.svg`, `static/favicon.ico`, `static/favicon-32.png`, and the PNG sizes in `static/icons/`. The maskable icon keeps the artwork inside the safe circle. Apple touch and maskable icons sit on solid cream `#f4f1eb`, the same colour as the icon background, so a home screen never shows a transparent hole. The running container serves those files (for example `/icons/icon-512.png`).

CasaOS loads its home-screen icon from the raw URL in [`docker-compose.casaos.yml`](docker-compose.casaos.yml):

`https://raw.githubusercontent.com/lyte/phil-ament/main/static/icons/icon-512.png`

That URL loads only once this repository is public. Until then CasaOS can show a blank icon. The app itself still runs, and it still serves the icon.

## Development

Node.js 22 or newer.

```bash
npm install
npm test
npm run dev
```

The dev server listens on port 3000. If `/data` is not writable, the database is created in `./data` instead. `npm run build` then `npm start` runs the production server. `npm run smoke` checks that server.

Phil-ament is by futuristicvlad, released under the [MIT license](LICENSE).
