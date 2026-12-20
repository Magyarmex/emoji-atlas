# Fork provenance

Emoji Atlas is a fork of
[`lordofsunshine/emojimakergenerator`](https://github.com/lordofsunshine/emojimakergenerator).

- **Upstream default branch:** `main`
- **Upstream commit used as the fork point:** `553978ab0424288a90121e2acb68a3dec042eac3`
  (`🛺 v.0.0.2`)
- **Upstream license:** MIT (preserved at the repository root)
- **Fork:** [`Magyarmex/emoji-atlas`](https://github.com/Magyarmex/emoji-atlas)
- **Working branch:** `feat/emoji-atlas`

## Remotes in the local clone

```text
origin    https://github.com/Magyarmex/emoji-atlas.git
upstream  https://github.com/lordofsunshine/emojimakergenerator.git
```

The fork was created with `gh repo fork lordofsunshine/emojimakergenerator
--fork-name emoji-atlas --clone=false --default-branch-only`, then the local
clone was pointed at the new fork and a feature branch was created.

## What came from upstream

The original project is a browser canvas app that turns an image into an emoji
mosaic. Its upstream files are still at the repository root:

- `index.html`
- `script.js`
- `style.css`

They remain for provenance and are not served by the new app. The new app lives
in `public/`, uses the shared engine in `src/`, and is served by `server.mjs`.

The upstream approach used the host's system emoji font, a non-fixed grid, and
a random choice among nearby colors. The fork keeps the MIT license and
attribution, and replaces the matching/rendering core with:

- a fixed 8×8 / 64-cell reduction,
- a committed 64-pixel color atlas of the full RGI emoji set built from
  Noto/Android artwork,
- deterministic CIEDE2000 matching,
- copy/export text output, and
- a local static server plus a browser E2E path.

## Syncing with upstream

```powershell
git fetch upstream
git switch main
git merge --ff-only upstream/main
git push origin main
```

The feature branch is intentionally separate from `main` until it is reviewed
and merged.
