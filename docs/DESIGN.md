# Federico López: the profile as a photoelastic test

This profile is the GitHub edition of [federicolopez.uy](https://federicolopez.uy/).
The site is the source of truth: when its visual system, facts or copy change,
capture the images again and update the README to match.

## Idea

To find out where a part fails, engineers build it in acrylic, load it and look at it
under polarized light: the color is the internal stress. The site draws its letters and
pieces that way, from finite element solutions. The profile shows the same pieces, drawn
by the same renderer.

## Rules

- **Color means load.** It only appears inside a piece under stress. A finished job in the
  trajectory is a clear beam; a running one carries the fringes of pure bending.
- **Full fields:** magenta for the hero and contact, blue for Pentagoo Labs. The rest is
  the light table.
- **Anybody** for titles, inside the images. **Mona Sans** for reading: GitHub already
  sets native text in it, and the small labels inside the images match.
- No badges, counters, widgets or invented figures.

| Panel | Piece | What moves |
| --- | --- | --- |
| Hero | The letters F, E, D, E on magenta | The load climbs from 34 % to 100 %, the letters shatter and come back |
| AutoP2P | The ladder: four bars stacked like an order book | The load rises and falls |
| REKON | A sheet with three cracks, seen through a polarizing disc | The disc goes from crack to crack |
| Pentagoo Labs | The pentagon on blue | It turns while its corners are loaded |
| Trajectory | Six beams on a time axis | Only the three that are still running |
| Contact | None: type on magenta | Nothing |

### Light and dark

The site has no dark theme. The light panels use its light table (`#e9ebf0`) as is. The
dark ones switch that table off: the same shader in its dark field (`dark: 1, plate: 0`),
added as light over the site's ink (`#1b0a26`). An unloaded area is transparent in both.
The magenta and blue fields are the same in both themes.

## How the images are made

`scripts/capture.ts` bundles `scripts/scenes.ts` with the site's own modules
(`lib/pe/stage.ts`, `lib/pe/specimen.ts`, `lib/motion.ts`, `lib/site.ts`), serves the
site's `.pe` pieces and fonts to Chromium, and photographs each scene frame by frame. Nothing
is redrawn or approximated with gradients. The poses repeat the formulas of
`Letters.tsx`, `Specimen.tsx` and `Lens.tsx`, with a clock in place of the scroll so that
each loop ends where it starts. Dates in the trajectory come from `TRAJECTORY`.

```bash
cd scripts && bun install && cd ..
bun scripts/capture.ts                     # every image
bun scripts/capture.ts hero                # only the names that contain "hero"
bun scripts/capture.ts --sheet /tmp/x      # PNG frames for review
```

`SITE_DIR` points to a checkout of the site, which is only read. It also needs `avifenc` and
`cwebp`. The hero must stay under 3 MB per file.

## GitHub's renderer

- **Formats.** The animations are AVIF (4:4:4, so white type stays sharp on magenta). Each
  has a still WebP, shown to readers who prefer reduced motion and to browsers without AVIF.
- **Width.** GitHub's column is 846 px wide on a desktop, but 398 px at a 768 px viewport
  and 293 px at 375 px. Below 880 px the README uses separate narrow compositions.
- **Theme.** `#gh-light-mode-only` and `#gh-dark-mode-only` on the link around the image.
  GitHub matches the end of the `href`, so the link can still go to the product. Do not
  use `prefers-color-scheme` in a `<source>`: when the reader has picked a theme, GitHub
  replaces the whole `media` value, and the width and reduced-motion conditions are lost.
- **Headings.** Each project image sits in an `<h3>`, so its `alt` is the heading.
  Everything else is native Markdown, including the roles and dates.

## Facts

Copy and dates follow `lib/site.ts`, translated to English, with the wording that
autop2p.dev and rekon.sh publish in English. The site claims no customer counts, revenue,
benchmarks or vulnerability counts, and neither does the profile.

## Before publishing

Check 375, 768 and 1440 px in light and dark, with GitHub's theme set against the system's,
and with reduced motion. Look at the animations frame by frame, not only at rest.
