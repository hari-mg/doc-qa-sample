---
version: alpha
name: The Counter (Brightnook Q&A, sample 1)
description: A service counter with a highlighter. Yellow band, soot ink, white paper; every proof is a highlighted line on a stapled slip. Chosen by Hari on 2026-12-14 (A, The Counter) from three mockups in design/DIRECTIONS.md.
colors:
  light:
    paper: "#FFFFFF"
    butter: "#FFF1B0"
    lamp: "#FFD43B"
    soot: "#1F1B16"
    graphite: "#5A5348"
    brick: "#B3321F"
    line: "#E3D9B0"
    on-lamp: "#1F1B16"
    on-brick: "#FFFFFF"
    strip-bg: "#1F1B16"
    strip-ink: "#FFF1B0"
    scrim: "rgba(31, 27, 22, 0.6)"
  dark:
    paper: "#1B1813"
    butter: "#2A261F"
    lamp: "#FFD43B"
    soot: "#F6F1E4"
    graphite: "#BDB5A3"
    brick: "#FF9C8A"
    line: "#3D3729"
    on-lamp: "#1F1B16"
    on-brick: "#1B1813"
    strip-bg: "#FFD43B"
    strip-ink: "#1F1B16"
    scrim: "rgba(0, 0, 0, 0.8)"
typography:
  head-font:
    fontFamily: '"Zilla Slab", Georgia, serif'
  body-font:
    fontFamily: '"Libre Franklin", system-ui, sans-serif'
  scale:
    micro: 0.8125rem
    small: 0.875rem
    note: 0.9375rem
    ui: 1rem
    quote: 1.0625rem
    body: 1.125rem
    lead: 1.25rem
    answer-phone: 1.1875rem
    group: 1.375rem
    answer: 1.4375rem
    title-phone: 1.625rem
    section: 1.75rem
    wordmark: 1.875rem
    display: "clamp(2rem, 4.4vw, 3.5rem)"
rounded:
  tag: 4px
  mark: 2px 0 0 2px
  flag: 4px 11px 11px 4px
  control: 10px
  slip: 12px
  pill: 999px
  round: 50%
spacing:
  unit: 4px
  steps: [4, 8, 12, 16, 24, 32, 48]
motion:
  quick:
    duration: 150ms
    timingFunction: ease
  drawer:
    duration: 200ms
    timingFunction: ease
  working:
    duration: 1200ms
    timingFunction: linear
components:
  button-primary:
    backgroundColor: "{colors.light.strip-bg}"
    textColor: "{colors.light.strip-ink}"
    rounded: "{rounded.control}"
    height: 44px
  button-primary-dark:
    backgroundColor: "{colors.dark.strip-bg}"
    textColor: "{colors.dark.strip-ink}"
    rounded: "{rounded.control}"
    height: 44px
  button-quiet:
    backgroundColor: "{colors.light.paper}"
    textColor: "{colors.light.soot}"
    rounded: "{rounded.control}"
  button-quiet-dark:
    backgroundColor: "{colors.dark.paper}"
    textColor: "{colors.dark.soot}"
    rounded: "{rounded.control}"
  band:
    backgroundColor: "{colors.light.lamp}"
    textColor: "{colors.light.on-lamp}"
  band-dark:
    backgroundColor: "{colors.dark.butter}"
    textColor: "{colors.dark.soot}"
  slip-head:
    backgroundColor: "{colors.light.butter}"
    textColor: "{colors.light.soot}"
    rounded: "{rounded.slip}"
  slip-head-dark:
    backgroundColor: "{colors.dark.butter}"
    textColor: "{colors.dark.soot}"
    rounded: "{rounded.slip}"
  flag:
    backgroundColor: "{colors.light.lamp}"
    textColor: "{colors.light.on-lamp}"
    rounded: "{rounded.flag}"
  tag-replaced:
    backgroundColor: "{colors.light.brick}"
    textColor: "{colors.light.on-brick}"
    rounded: "{rounded.tag}"
  tag-replaced-dark:
    backgroundColor: "{colors.dark.brick}"
    textColor: "{colors.dark.on-brick}"
    rounded: "{rounded.tag}"
  strip:
    backgroundColor: "{colors.light.strip-bg}"
    textColor: "{colors.light.strip-ink}"
  strip-dark:
    backgroundColor: "{colors.dark.strip-bg}"
    textColor: "{colors.dark.strip-ink}"
  highlight:
    backgroundColor: "{colors.light.lamp}"
    textColor: "{colors.light.on-lamp}"
---

# The Counter: design system for sample 1 (document Q&A)

This file is the source of the look. The token test (`test/unit/design-tokens.test.ts`) fails when `public/app.css` or `public/app.js` uses a colour, a font family, a font size, a corner radius or an animation time that is not listed above. A review finding about the look changes this file in the same turn. Format: Google's DESIGN.md (alpha), checked by hand against its spec (https://github.com/google-labs-code/design.md/blob/main/docs/spec.md, read 2026-12-14); the `@google/design.md` linter was not run (an install, not approved).

## Overview

**Idea.** A trade counter with a highlighter. The question sits on a yellow band; every proof is a line marked in highlighter yellow on a paper slip, the way a technician marks a manual. The first seconds should say: this is a tool for people who fix things, and it shows its work.

**Who judges it.** A client choosing a freelancer for an AI build, in about a minute, on a laptop or a phone. They should see a designed product, not a template, and see that the answer is checked against the page.

**Differences from the other samples.** Agam is a cool grey canvas with blue; sample 2 is green; the earlier sample 1 was teal in a sidebar app. This one is yellow and soot, with a top navigation and no sidebar.

**Name.** The yellow is not a client's brand colour (Brightnook is made up). It comes from the trade habit of marking a manual with a highlighter.

## Colors

Computed contrast (WCAG 2.x, `test/unit/design-tokens.test.ts` recomputes every row on each run):

| Pair | Light | Dark | Use |
|---|---|---|---|
| soot on paper | 17.12 | 15.69 | body text |
| soot on butter | 15.05 | 13.34 | slip heads, chips |
| soot on lamp | 12.01 | (on-lamp #1F1B16 on lamp: 12.01) | band, flags, highlighter |
| graphite on paper | 7.59 | 8.68 | secondary text |
| graphite on butter | 6.68 | 7.38 | secondary text on slips |
| brick on paper | 6.19 | 8.74 | "Replaced", errors |
| on-brick on brick | 6.19 | 8.74 | tag text |
| strip-ink on strip-bg | 15.05 | 12.01 | sample strip |

Rules:
- **Lamp yellow is a ground and a highlighter, never a text colour.** Text on it is always `on-lamp` (#1F1B16), in both themes (soot turns light in the dark theme and would fail on yellow: 1.26).
- **Butter** is for slip heads, chips and the dark band. **Line** is a divider only (1.4:1 on paper): it never carries meaning alone; anything that must be seen (field edges, slip outlines, focus rings) uses soot or lamp.
- **Brick** marks a replaced document or an error, always with a word beside it, never colour alone.
- Dark theme: paper becomes warm night (#1B1813); butter is the raised surface; soot becomes the light text; the band is butter with a 6 px lamp rule underneath (a full yellow band in the dark theme was too loud). Buttons invert: lamp ground, night text.
- Focus ring: 3 px soot in light, lamp in dark, 3 px offset; on the yellow band always soot.
- No shadows, no green, and one gradient only: the 24 px fade above the pinned question box (paper to transparent), which tells the reader that a tall answer runs on under the box. "Met" and "Passed" are words on butter; "Not met" and "Failed" are brick words with a mark.

## Typography

- **Zilla Slab** 600 and 700 for headings, the wordmark, slip titles and numbers that act as headings; **Libre Franklin** 400, 500, 700 for text. Both SIL Open Font Licence. Self-hosted from `/fonts/` (no request to another site), `font-display: swap`, with the fallback stacks above.
- Sizes are in `rem` so text size follows the browser setting (200% text is tested). Scale: 13, 14, 15, 16, 17, 18, 19, 20, 22, 23, 26, 28, 30 px at the normal size, plus the fluid display size for the band's heading. Body is 18 px with 1.55 line height; the answer text is 23 px with 1.5 (19 px on a phone, so that a saved answer's first source still shows above the pinned box on a small iPhone).
- Tabular figures for counts, pages and versions. Sentence case everywhere: no tracked all-caps labels, no mid-dots, no arrows on links, buttons start with a verb.
- Never set `font:` shorthand (it hides the size from the token test): write `font-family`, `font-size`, `font-weight`, `line-height`.

## Layout

- **Top navigation, no sidebar.** Below the sample strip: the wordmark on the left and the six screens on the right in one row (from 90 em (1440 px); between 60 and 90 em the screens sit on a second row), each with a small icon and a word. The theme choice lives in the footer on a laptop and in the drawer on a phone, so the header carries nothing heavier than the wordmark. Below 60 em (960 px at normal text size, sooner at larger text) the nav is a drawer behind a Menu button.
- **Content widths:** reading pages (How it works, Case study, not found) 50 rem; data pages (Ask, Documents, Test report, Staff inbox) 72 rem with 24 px side padding (16 px on a phone); both centred. `main` itself is the full window width so the Ask band can run edge to edge; each screen sits in a `.wrap` of that width.
- **Ask:** a full-width yellow band holds the heading, one line of help and the question box. The question box is part of the band when empty; once an answer is showing it is pinned to the bottom as a yellow counter edge (a butter bar with a lamp rule in the dark theme). The answer is one reading column (max 42 rem); the sources are stapled slips under it (up to three across, one column on a phone). Beside the answer on a laptop (under the sources on a phone) sits the dashed "Not what you needed?" aside with a Talk to a person button, as in mockup A; the product's own hand-off rules (after two misses, on a direct request, on a topic that needs a person) still show their cards.
- **Page view:** beside the answer on a wide laptop (75 em and up), a full-screen sheet below that. It shows a **slip** (document, page, version, status, the quoted line), then **the real printed page on a butter table with the quoted rows marked in highlighter yellow** (the picture comes from `public/docs/pages/`, the marks from `public/docs/geo.json`), then the text of the page. Previous, page number and Next sit below; Back and the PDF link share the top row on a phone.
- **A phone gets the page at readable size:** an "Enlarge the page" button under the picture opens the page at its own size (816 px wide) in a full-screen dialog that scrolls both ways, with the marked rows scrolled into view and a Close button; the picture in the panel is never the only way to read the small print. The same dialog opens on a laptop.
- Spacing: 4 px unit; steps 4, 8, 12, 16, 24, 32, 48. Spacing is not checked by the token test (documented here, judged by eye).
- Print: navigation, the question box and the page view are hidden.
- **Designed for the finished product, not for today's data (Hari, 2026-12-14, requirement B10).** Every screen is laid out for the real release run (40 questions run three times, a Claude column beside the free model, a run history), many more documents than 14 (rows stack and scroll; a filter field joins the list when a client's set is large), longer answers with more sources, and a client's own documents, model and branding swapped in through tokens. A screen must not need a caveat to look right: a table that works with 6 rows works with 60, and no layout depends on the current stand-in values. Which features the live pages list is a launch check (D-59), not a design limit.

## Elevation & Depth

None. No shadows and no blur. Depth is an outline (2 px soot) and a flat butter head. The stapled look is a 26 × 7 px soot tab at the top of a slip.

## Shapes

Controls 10 px, slips and panels 12 px (all four corners, one value), tags 4 px, chips and pills fully round, the citation flag 4 px on its left and 11 px on its right (a flag shape), the wordmark highlight square on the right edge. Nothing else.

## Motion

Only in answer to the user: a 150 ms colour change on flags, example links and buttons; the menu drawer slides in 200 ms; the "working" dots pulse once the user has asked (1.2 s loop, stops when the answer arrives). Nothing moves on load, no skeleton shimmer, no parallax. Every animation and transition sits inside `prefers-reduced-motion: no-preference`; with reduced motion the dots are static and the drawer appears at once.

## Voice & Content Strategy

Plain trade words, short sentences, no jargon, no exclamation marks. Names fixed with Hari: "Sources", "Not in the documents", "Talk to a person", "Staff inbox (demo)", "Ask this live". The saved-answer label stays word for word: "Example answer written for this demo. Its quotes are checked against the pages." Every page carries "Sample project with made-up data. Brightnook Home Services is not a real company." No contact details anywhere (Upwork rule).

## Components

- **Sample strip.** Soot bar (yellow in the dark theme), butter text, one line, with the link to the case study on the site (shown on every screen; the Case study screen is a short pointer to the same address).
- **Wordmark.** "Bright" on a lamp-yellow block with no padding on its right edge, then "nook" in soot: one word in both themes.
- **Nav item.** Icon, word, a 4 px bottom rule: transparent at rest, `line` on hover, lamp when it is the current screen (word turns bold). *Nav state rule:* the screen the person came from stays marked. A page opened from an answer keeps "Ask" marked and its button says "Back to the answer"; a page opened from Documents marks "Documents" and says "Back to the documents".
- **Button.** Primary: the strip's colours (soot ground with a butter label in the light theme; lamp ground with a night label in the dark theme), changed in the real app from the mockup's lamp-on-soot so that one pair of tokens serves the strip, the primary button and the chosen theme segment; hover turns it lamp. Quiet variant: paper ground, 2 px soot outline. Minimum 44 px high. Labels start with a verb.
- **Band.** Full-width lamp (butter plus a lamp rule in the dark theme), heading in the display size, one help line, the question box (white field, 2 px soot outline, 10 px radius, 18 px text).
- **Flag (citation chip).** Lamp block with the plain number in soot (no brackets; on its slip the same number sits in a round lamp badge, 1.9 rem), flag-shaped, at least 26 px, with a 9 px invisible pad on all sides so the tap target is 44 px. Marks its slip as active when pressed.
- **Slip (source).** Paper, 2 px soot outline, 12 px radius; head in butter with a soot rule under it and the document title in Zilla Slab; a soot tab on top; head second row: status tag ("In force" or "Replaced"), "Page 1 of 4" and an "Open page" button; body: the quote as highlighter text (one continuous marked line per table row, the first cell set apart by a colon and the rest by commas; a later cell that opens with a capital only because it opens a table cell is lowered, so the row reads "Labour (our work): 12 months, from the date the repair is completed"; names, acronyms and numbers keep theirs). A replaced document's slip has a dashed outline and a brick "Replaced" tag. Dashes mean "not the real thing": a replaced page, the hand-off aside, an example (made-up) tag. A disabled control is never dashed: butter ground, graphite word, `line` outline.
- **Highlighter.** Text: `mark` with a lamp ground slightly soft at both ends (a hand-drawn swipe), soot text, cloned across line breaks. On a printed page picture: a lamp block over the real rows with `mix-blend-mode: multiply` (so the printed text keeps its darkness) and a 5 px soot bar on its left edge.
- **Compact band.** Once an answer shows, the band shrinks to its heading at the section size (the help line goes; on a phone the band is hidden from view and kept for screen readers) and the question box moves to the pinned bar.
- **Zoom dialog.** A modal `dialog` filling the window: a butter head with the page title and a Close button (44 px), then a scroll area holding the page picture at 816 px on the butter table. Escape closes it and focus returns to the Enlarge button.
- **Footer.** On a laptop the byline and the daily self-check line sit below the screen; on a phone they sit at the end of the menu drawer.
- **Hand-off aside.** A 2 px dashed soot outline, 12 px radius, a heading, one sentence, a quiet button.
- **Tags.** "In force" soot on paper-inverse (soot ground, paper text); "Replaced" brick ground with `on-brick` text.
- **Message, notice.** Butter ground, soot text, 2 px soot outline; errors add a brick word ("Error") and never rely on colour.
- **Tables (Test report, Staff inbox lists).** Paper, 2 px soot outline, butter header row, `line` row dividers; on a phone they become stacked rows labelled by column.

## Do's and Don'ts

Do
- Put the proof first: the quoted line, marked, with its page, within one tap.
- Keep yellow behind dark text only, and keep one yellow idea per screen: the band, plus the marks.
- Mark the current screen and the person's way back.
- Keep each table quote as one line per row ("Labour (our work): 12 months, from the date the repair is completed").
- Use the real page picture whenever a page is shown.

Don't
- No cream-and-serif-and-terracotta, no near-black with an acid accent, no card kit with shadows, no gradient hero, no purple.
- No yellow text, no yellow outline on white as the only signal, no colour-only meaning.
- No tracked all-caps labels, mid-dots, arrows on links, emoji or icon-only buttons.
- No colour, font, font size, radius or animation time that is not in this file; no `font:` shorthand; no inline styles.
- No new green or red "traffic light" colours; no shadows; nothing that moves on load.
