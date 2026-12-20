# Emoji Atlas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans
> to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for
> tracking.

**Goal:** Fork the MIT emoji mosaic upstream into a localhost app that turns
any image into a deterministic 8×8 grid of color-matched Noto/Android emojis.

**Architecture:** A dependency-free Node static server serves a browser app.
The browser crops/downsamples the image to 64 cells and matches each cell
against a committed 64-pixel Noto emoji atlas using CIEDE2000 in Lab.

**Tech Stack:** Node 24 (built-in http, node:test, ESM), vanilla HTML/CSS/JS,
canvas, pngjs as a build-only dev dependency.

**Spec:** `docs/superpowers/specs/2026-12-19-emoji-atlas-design.md`

## Global Constraints

- Exactly 8×8 = 64 output cells; output text is exactly 8 lines of 8 emojis.
- Fully-qualified RGI emoji candidates only; all RGI sequences, including
  the nine components, must have a color map.
- Atlas maps are 8×8 RGBA (64 pixels) derived from Noto Color Emoji artwork.
- Matching is deterministic; CIEDE2000; no random selection.
- No image leaves the browser. No runtime npm dependencies.
- Upstream MIT license and Noto asset attribution stay in the repository.

## Review Focus

- Images with transparency and non-square aspect ratios must not produce
  black fringes or stretched results.
- A uniform red/blue/green fixture must match a plausibly colored emoji and
  the same input must always produce the same 64 emoji.
- Missing/invalid atlas or a failed image decode must surface an actionable
  UI message, not a blank proof.
- Copy must copy exactly 8 lines, preserving ZWJ/variation sequences.
- The sample must load without a file picker and the upload path must work
  after it.

---

### Task 1: Fork/provenance scaffold

**Files:** keep `LICENSE`, add `UPSTREAM.md`, `README.md`, `.gitignore`.

- [x] Clone upstream, create `Magyarmex/emoji-atlas` fork, set `upstream`
      and `origin` remotes, branch `feat/emoji-atlas`.
- [x] Add provenance docs and `.gitignore` for `node_modules/`, `noto-emoji/`,
      and local test artifacts.

### Task 2: Atlas pipeline

**Files:** `scripts/build-atlas.mjs`, `data/emoji-test.txt`, tests.

- [x] Write atlas tests: JSON exists, meta grid is 8, RGI count equals
      emoji-test fully-qualified + components that have art, every entry has
      a 256-byte map, all candidates have `rgi: true`.
- [x] Run tests; observe missing-atlas failure.
- [x] Implement filename parser, emoji-test parser, 8×8 box filter, source
      selection (2D first, 3D flag fallback), base64 maps, metadata.
- [x] Build atlas and run tests.

### Task 3: Color + matcher engine

**Files:** `src/color.mjs`, `src/matcher.mjs`, tests.

- [x] Write failing tests for sRGB→Lab, CIEDE2000 reference pairs, cell
      matching, full-profile scoring, tie-breaking, and 8×8 formatting.
- [x] Implement minimal engine; run tests.
- [x] Add fixture tests for pure red/green/blue/dark/light cells.

### Task 4: Browser app

**Files:** `public/index.html`, `public/styles.css`, `public/app.js`.

- [x] Implement upload/drop, sample load, crop mode, background color.
- [x] Draw to square, downsample to 8×8, match via shared modules, render
      source/emoji proofs.
- [x] Copy button, text download, PNG download, status/errors.
- [x] Style the proof-desk visual system; responsive and keyboard-accessible.

### Task 5: Server + docs

**Files:** `server.mjs`, `package.json`, `README.md`, `UPSTREAM.md`,
`third_party/noto-emoji/` license notes.

- [x] Static server with safe path handling and health endpoint.
- [x] Document start, test, atlas rebuild, architecture, limits, licenses.

### Task 6: Verification and publication

- [x] `npm test` green.
- [x] Run server, browser E2E for sample + upload + copy + export.
- [x] Capture screenshot and save evidence.
- [ ] Commit, push branch to `origin`, report the fork URL.
