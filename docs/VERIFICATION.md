# Verification

Verified on 2026-12-19 against the working tree described in this repository.

## Commands and results

### Unit and integration suite

```text
$ npm test
24 tests, 24 pass, 0 fail
```

Coverage includes:

- atlas shape, 8×8 / 64-pixel maps, all RGI sequences present, candidate
  counts, canonical emoji strings, sorted order;
- sRGB → CIELAB reference values and CIEDE2000 reference pairs;
- pure color and color-square nearest-match fixtures;
- full 64-pixel profile scoring, deterministic output, tie-breaking by
  codepoint, non-RGI and component exclusion;
- exact 8×8 `formatGrid` output;
- cover/contain/stretch geometry and invalid-input handling;
- server health, static UI/atlas/source/font/sample serving, traversal
  rejection.

### Atlas reproducibility

```text
$ node scripts/build-atlas.mjs
Built 4012 emoji maps (3963 candidates, 9 components, 40 non-RGI) from 3750 unique 2D images and 262 3D flag fallbacks.
$ node scripts/build-atlas.mjs
... same counts ...
```

Two consecutive builds produced the same SHA-256:

```text
F01FDB0B45188E04537FFB7415E2939E8FDA05DBEE47D164FD012218A9C5F50D
```

### Browser E2E

```text
$ npm run test:e2e
E2E passed: 12 checks
```

The 12 checks:

1. Sample loaded and matched.
2. Sample is exactly 8 lines × 8 emoji and 64 filled cells.
3. Copy button copies the exact 8×8 text (line endings may be normalized by
   the OS; the test compares after CRLF → LF normalization).
4. Text export downloads the exact grid text.
5. PNG export downloads a valid PNG.
6. Desktop screenshot captured.
7. Uploaded pure-red image reduces to 64 red cells and matches consistently.
8. Transparent PNG is composited onto the background color.
9. Contain crop plus background color letterboxes the image correctly.
10. No external requests, page errors, or console errors during normal use.
11. Invalid file produces an actionable error.
12. Mobile screenshot captured.

The E2E run uses an installed Chrome/Edge through `playwright-core`. It starts
its own localhost server on an ephemeral port. Browser-extension-injected
traffic from the local machine's security software is counted separately and
does not count as an app request; the app itself requested only localhost
resources.

## Screenshots

- [Desktop proof](screenshots/emoji-atlas-desktop.png)
- [Mobile proof](screenshots/emoji-atlas-mobile.png)

The desktop screenshot includes the live 8×8 proof, the 64-cell color
reduction, the copyable grid, and the export controls.

## Limits and notes

- Matching is color-based. It is not a semantic image classifier; a blue sky
  can match a blue flag, cap, or diamond if that is the closest available
  color in the emoji atlas.
- The nine RGI component sequences are mapped but not candidates, because
  standalone modifiers can merge with an adjacent emoji and break the 8×8 line
  structure.
- The copied text is plain Unicode. Rendering in another app follows that
  app's emoji font. The local proof and PNG export use the bundled Noto Color
  Emoji font.
- Verified in Chromium on Windows. The output text itself is Unicode and is
  not tied to that browser.
