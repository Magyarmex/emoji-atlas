# Emoji Atlas — Design

**Date:** 2026-12-19
**Fork:** `Magyarmex/emoji-atlas`, forked from `lordofsunshine/emojimakergenerator` (MIT)

## Intent

Turn any image into a real 8×8 grid of Unicode emoji. The image is reduced to
64 color cells; every cell is matched against a color atlas of every RGI
emoji rendered from Android's emoji artwork. The output is exactly 8 lines of
8 emoji, copy-pasteable as text.

The upstream project is a canvas-based emoji mosaic. It samples the host's
system emoji font, picks randomly among nearby colors, and has no fixed grid.
This fork keeps its provenance and replaces the matching/rendering core with
a deterministic, measured pipeline.

## Goals

- Any uploaded image, reduced to exactly 8×8 cells.
- Explicit square crop modes: cover (fill), contain (fit), stretch.
- Explicit transparency handling by compositing onto a chosen background.
- A persistent, reproducible color atlas: every supported RGI emoji as an
  8×8 / 64-pixel RGBA color map built from Android/Noto Color Emoji art.
  Fully-qualified sequences are the output candidates; the nine RGI
  components are mapped for completeness but excluded because they are
  modifiers, not standalone emoji.
- Deterministic perceptual matching using CIEDE2000 in Lab color space.
- A locally hosted, privacy-preserving UI: images are processed in the browser.
- Copyable 8×8 text plus text/PNG export.
- Fork provenance, upstream attribution, and asset licenses preserved.
- Automated unit tests and a browser-level verification path.

## Non-goals

- Server-side image upload or remote processing.
- Generating animated, multi-frame, or non-square mosaics.
- Letting users edit the emoji set or train a model.
- Recreating Android's font rendering byte-for-byte; the atlas is built from
  the published Noto artwork and the UI/PNG proof use the bundled Noto font.

## Approaches considered

1. **Keep upstream canvas + system emoji font.** Fast to ship, but matching
   depends on whichever emoji font is installed, colors change per OS, and
   the upstream matcher is random and non-square. Rejected.
2. **Static Noto atlas + pure-JS matcher (chosen).** Decode images in the
   browser, sample 64 cells, match against a committed 64-pixel atlas. No
   runtime dependencies, reproducible results, works offline after install.
3. **Server-side Python matching.** Easier image libraries, but sends private
   images to the local server and splits the engine across languages.
   Rejected because the browser already has canvas and the app should stay
   local-first.

## Architecture

```
public/
  index.html          local UI
  styles.css          print-proof visual system
  app.js              upload, crop, canvas sampling, copy/export
  data/emoji-atlas.json
  fonts/              bundled Noto Color Emoji for the proof/PNG export
  samples/            built-in demo image
src/
  color.mjs           sRGB → Lab, CIEDE2000
  matcher.mjs         atlas preparation + deterministic matching
  image-fit.mjs       cover/contain/stretch draw plans
server.mjs            dependency-free Node static server
scripts/
  build-atlas.mjs     Noto PNG + emoji-test.txt → atlas JSON
tests/                Node test runner tests
```

The server only serves static files. The browser does all image work and
matching; nothing leaves the machine.

## Atlas

Source: `googlefonts/noto-emoji`, 2D PNGs at `2D/png/128` (Android/Noto
Color Emoji artwork), plus the 3D flag PNGs for the 262 flag sequences that
have no 2D PNG in the published tree. Emoji sequences come from Unicode's
`emoji-test.txt` (RGI set). Each 128×128 image is box-filtered to 8×8 RGBA
and stored as a base64 256-byte map. Duplicate 2D image files that resolve
to the same sequence are collapsed to one map. Non-RGI 2D files are retained
in the atlas with `rgi: false` and are not matching candidates. The atlas
contains 3,972 RGI sequences (3,963 fully-qualified candidates and 9
components) plus 40 non-RGI glyph maps.

Each entry records: emoji string, codepoints, Unicode name/group, RGI flag,
Unicode status, candidate flag, source file, 64-pixel map, alpha-weighted
mean RGB, and coverage.

The UI and PNG export use the Noto Color Emoji font bundled from the same
upstream repository, so the proof matches the atlas artwork and flag
sequences render correctly even on hosts whose system font lacks them.

## Matching

For each of the 64 source cells:

1. Convert the cell's sRGB color to CIELAB (D65).
2. For every fully-qualified RGI emoji, compute:
   - `dMean = CIEDE2000(cellLab, emoji mean Lab)`
   - `dProfile = weighted mean of CIEDE2000(cellLab, pixelLab)` over every
     opaque pixel in the emoji's 64-pixel map (alpha is the weight).
   - `score = 0.6 * dMean + 0.4 * dProfile`
3. Pick the lowest score. Ties break by ascending codepoint sequence, then
   source filename. The result is deterministic.

The full 64-pixel map is therefore part of every candidate's score; the mean
alone does not decide a match.

## UI

A "color proof" aesthetic: cool paper, ink rules, CMYK registration marks,
condensed display type, monospaced data. The live proof is the hero: source
image on the left, 8×8 emoji grid on the right. Controls live in a narrow
instrument rail. A built-in sample loads on first visit so the app is never
an empty form.

## Verification

- Node tests for color conversion, CIEDE2000 reference pairs, atlas shape
  and coverage, deterministic matching, tie-breaking, grid formatting.
- Browser E2E: load the localhost URL, use the sample, upload a generated
  image, verify 8 lines × 8 emoji, copy button feedback, text download.
- Record screenshots and command output as evidence.
