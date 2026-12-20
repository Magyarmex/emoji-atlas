# Emoji Atlas

An 8×8 color proof of any image, rendered in Unicode emoji. Emoji Atlas is a
local-first web app forked from
[Emoji Maker Generator](https://github.com/lordofsunshine/emojimakergenerator)
(MIT). Upload, drop, or paste an image; the app crops/fits it to a square,
reduces it to 64 cells, and matches every cell against the color atlas of
every fully-qualified RGI emoji built from Android's Noto Color Emoji artwork.
The result is exactly **8 lines × 8 emoji**, copyable as plain text.

![Emoji Atlas desktop proof](docs/screenshots/emoji-atlas-desktop.png)

## Run it

Requirements: Node.js 20+ (developed on Node 24). The app and the unit test
suite have no runtime dependencies.

```powershell
npm start
# open http://127.0.0.1:4173
```

No `npm install` is needed to run the app or `npm test`. Use `PORT` and `HOST`
to change the address:

```powershell
$env:PORT = "4173"
npm start
```

The server binds to `127.0.0.1` by default and only serves this repository's
static files. Images are decoded and matched in the browser; nothing is
uploaded or sent to a remote service.

## What it does

- Accepts PNG, JPEG, WebP, GIF, and anything else the browser can decode, via
  the file picker, drag-and-drop, or clipboard paste.
- Reduces the image to a real 8×8 grid of 64 cells.
- Offers three square-fit modes: **cover** (center-crop), **contain**
  (letterbox), and **stretch**.
- Composites transparent pixels onto a chosen background color before
  sampling.
- Matches every cell against **3,963 fully-qualified RGI emoji** using
  CIEDE2000 in CIELAB (D65). The score is `0.6 * dMean + 0.4 * dProfile`,
  where `dProfile` is an alpha-weighted mean over all opaque pixels in the
  emoji's 64-pixel map. Ties break by ascending codepoint sequence, then
  source filename.
- Shows the source square, the 8×8 reduced color cells, and the 8×8 emoji
  proof side by side.
- Copies the exact 8-line grid and exports it as `.txt` or `.png`.
- Uses a bundled Noto Color Emoji webfont so the local proof and PNG export
  render flags and ZWJ sequences consistently with the atlas source.

## Atlas

`public/data/emoji-atlas.json` is generated from
[Noto Emoji](https://github.com/googlefonts/noto-emoji) at revision
`3f09871afd5de7289104b2feb6192f5c196af32a` and Unicode's `emoji-test.txt`
(version 18.0, vendored at `data/emoji-test.txt`).

| Kind | Count |
| --- | ---: |
| RGI sequences mapped (fully-qualified + components) | 3,972 |
| Fully-qualified RGI matching candidates | 3,963 |
| RGI components mapped but not used as output | 9 |
| Non-RGI glyph maps kept for provenance | 40 |
| Total color maps in the atlas | 4,012 |
| Unique 2D Noto PNGs used | 3,750 |
| 3D Noto flag fallbacks | 262 |

Every map is an 8×8 RGBA grid (64 pixels, 256 bytes, base64-encoded) plus the
emoji string, codepoints, Unicode name/group, status, candidate flag, source
file, alpha-weighted mean RGB, and coverage. The 262 flag sequences without a
published 2D PNG use the 3D flag artwork from the same repository. The nine
RGI components (skin-tone and hair modifiers) are mapped for completeness but
are not output candidates, because they can merge with an adjacent emoji and
break the 8×8 line structure.

### Rebuild the atlas

```powershell
npm install
# from the repository parent directory:
git clone --depth 1 --filter=blob:none --sparse https://github.com/googlefonts/noto-emoji.git noto-emoji
cd noto-emoji
git sparse-checkout set 2D/png/128 2D/fonts 3D/png/128 third_party/region-flags
cd ..
npm run build:atlas
```

The builder expects `../noto-emoji` by default; set `NOTO_DIR` to another
checkout. The build is deterministic: entries are sorted by codepoint and the
atlas date is fixed. The build-only dependency is `pngjs`; it is not needed at
runtime.

## Test

```powershell
npm test          # 24 unit/integration tests, no dependencies needed
npm run test:e2e  # 12 browser checks; requires npm install and Chrome/Edge
```

The E2E run starts its own localhost server, launches Chrome/Edge through
Playwright, checks the sample, upload, crop/background/transparency paths,
copy, both downloads, error handling, and screenshots. Set `CHROME_PATH` if
Chrome is not in a standard location. The E2E script ignores browser-injected
extension traffic (for example, a local security suite's script) when checking
that the app itself makes no external requests.

The latest verification summary is in
[`docs/VERIFICATION.md`](docs/VERIFICATION.md). Browser screenshots are in
[`docs/screenshots/`](docs/screenshots/).

## Project layout

```text
public/
  index.html            local UI
  styles.css            print-proof visual system
  app.js                upload, fit, canvas sampling, copy/export
  data/emoji-atlas.json generated 64-pixel atlas
  fonts/                bundled Noto Color Emoji font
  samples/              built-in demo image
  licenses.html         in-app license summary
src/
  color.mjs             sRGB → CIELAB, CIEDE2000
  matcher.mjs           atlas preparation + deterministic matching
  image-fit.mjs         cover/contain/stretch draw plans
server.mjs              dependency-free Node static server
scripts/
  build-atlas.mjs       Noto PNG + emoji-test.txt → atlas JSON
  make-fixtures.py      regenerates the demo image and test fixtures
tests/                  Node test suite + browser E2E
third_party/noto-emoji/ licenses and source notice for Noto artwork/font
docs/                   design, plan, screenshots, verification
```

The upstream project's original `index.html`, `script.js`, and `style.css`
remain at the repository root for provenance. They are not served by the new
app; the app is in `public/`.

## Notes and limits

- 8×8 is intentionally coarse. The output is a color mosaic: the matcher
  optimizes color, not object identity. A flat blue sky can match a flag, cap,
  or diamond because those are the closest colors available in the emoji
  palette; the "Reduced to 64 cells" panel shows exactly what was sampled.
- Every fully-qualified RGI emoji is a candidate. The only exclusions are the
  nine RGI components, for the grid-integrity reason above.
- The copied grid is plain Unicode. Its rendering in another app depends on
  that app's emoji font. The local proof and PNG export use the bundled Noto
  font.
- Files larger than 60 MB are rejected with a message. The browser's image
  decoder determines which uncommon formats work.
- The app is local-only by design: there is no upload endpoint, analytics, or
  remote font/CDN request.

## Licenses and provenance

Emoji Atlas is a fork of
[`lordofsunshine/emojimakergenerator`](https://github.com/lordofsunshine/emojimakergenerator)
(MIT). The original copyright notice is preserved in [`LICENSE`](LICENSE).
See [`UPSTREAM.md`](UPSTREAM.md) for fork/remote details and
[`NOTICE.md`](NOTICE.md) for the modification notice.

The emoji artwork and font come from Noto Emoji. See
[`third_party/noto-emoji/NOTICE.md`](third_party/noto-emoji/NOTICE.md) and the
license files next to it. Unicode emoji sequence data is used under Unicode's
terms of use. The in-app summary is at `/licenses.html`.
