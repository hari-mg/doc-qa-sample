---
version: alpha
name: The Counter (Brightnook Q&A, sample 1)
description: A service counter with a highlighter. One yellow counter on the first screen, soot ink, white paper; after an answer, yellow only points at the proof. Chosen on 2026-12-14 (A, The Counter) from three mockups.
colors:
  light:
    paper: "#FFFFFF"
    butter: "#FFF1B0"
    lamp: "#FFD43B"
    soot: "#1F1B16"
    graphite: "#5A5348"
    brick: "#B3321F"
    line: "#E3D9B0"
    edge: "#1F1B16"
    on-lamp: "#1F1B16"
    on-brick: "#FFFFFF"
    band: "#FFD43B"
    band-ink: "#1F1B16"
    btn: "#1F1B16"
    btn-ink: "#FFFFFF"
    hl: "#FFD43B"
    hl-ink: "#1F1B16"
    strip-bg: "#1F1B16"
    strip-ink: "#FFFFFF"
    sheet: "#FFFFFF"
    scrim: "rgba(31, 27, 22, 0.6)"
  dark:
    paper: "#1B1813"
    butter: "#2A261F"
    lamp: "#FFD43B"
    soot: "#F6F1E4"
    graphite: "#BDB5A3"
    brick: "#FF9C8A"
    line: "#4A4334"
    edge: "#85795F"
    on-lamp: "#1F1B16"
    on-brick: "#1B1813"
    band: "#2F2814"
    band-ink: "#F6F1E4"
    btn: "#FFD43B"
    btn-ink: "#1F1B16"
    hl: "rgba(255, 212, 59, 0.26)"
    hl-ink: "#F6F1E4"
    strip-bg: "#2A261F"
    strip-ink: "#FFE58A"
    sheet: "#FFFFFF"
    scrim: "rgba(0, 0, 0, 0.8)"
typography:
  head-font:
    fontFamily: '"Zilla Slab", Georgia, serif'
  body-font:
    fontFamily: '"Libre Franklin", system-ui, sans-serif'
  scale:
    micro: 0.8125rem
    small: 0.875rem
    ui: 0.9375rem
    body: 1rem
    lead: 1.125rem
    group: 1.25rem
    section: 1.5rem
    wordmark: 1.625rem
    display: "clamp(1.75rem, 1rem + 2.2vw, 2.5rem)"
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
    backgroundColor: "{colors.light.btn}"
    textColor: "{colors.light.btn-ink}"
    rounded: "{rounded.control}"
    height: 44px
  button-quiet:
    backgroundColor: "{colors.light.paper}"
    textColor: "{colors.light.soot}"
    rounded: "{rounded.control}"
    height: 44px
  band:
    backgroundColor: "{colors.light.band}"
    textColor: "{colors.light.band-ink}"
  strip:
    backgroundColor: "{colors.light.strip-bg}"
    textColor: "{colors.light.strip-ink}"
  badge-person:
    backgroundColor: "{colors.light.soot}"
    textColor: "{colors.light.paper}"
    rounded: "{rounded.pill}"
  tag-replaced:
    backgroundColor: "{colors.light.brick}"
    textColor: "{colors.light.on-brick}"
    rounded: "{rounded.tag}"
  button-primary-dark:
    backgroundColor: "{colors.dark.btn}"
    textColor: "{colors.dark.btn-ink}"
    rounded: "{rounded.control}"
    height: 44px
  button-quiet-dark:
    backgroundColor: "{colors.dark.paper}"
    textColor: "{colors.dark.soot}"
    rounded: "{rounded.control}"
    height: 44px
  band-dark:
    backgroundColor: "{colors.dark.band}"
    textColor: "{colors.dark.band-ink}"
  strip-dark:
    backgroundColor: "{colors.dark.strip-bg}"
    textColor: "{colors.dark.strip-ink}"
  badge-person-dark:
    backgroundColor: "{colors.dark.soot}"
    textColor: "{colors.dark.paper}"
    rounded: "{rounded.pill}"
  tag-replaced-dark:
    backgroundColor: "{colors.dark.brick}"
    textColor: "{colors.dark.on-brick}"
    rounded: "{rounded.tag}"
  flag:
    backgroundColor: "{colors.light.lamp}"
    textColor: "{colors.light.on-lamp}"
    rounded: "{rounded.flag}"
  badge-answered:
    backgroundColor: "{colors.light.lamp}"
    textColor: "{colors.light.on-lamp}"
    rounded: "{rounded.pill}"
  highlight:
    backgroundColor: "{colors.light.hl}"
    textColor: "{colors.light.hl-ink}"
---

# The Counter: design system for sample 1 (document Q&A)

This file is the source of the look. The token test (`test/unit/design-tokens.test.ts`) fails when `public/app.css` or `public/app.js` uses a colour, a font family, a font size, a corner radius or an animation time that is not listed above. A review finding about the look changes this file in the same turn. Format: Google's DESIGN.md (alpha), checked by hand against its spec (https://github.com/google-labs-code/design.md/blob/main/docs/spec.md, read 2026-12-14); the `@google/design.md` linter was not run (an install, not approved).

## Overview

**Idea.** A trade counter with a highlighter. The first question is asked across a yellow counter; every proof is a line on a paper slip, and the one being looked at is marked in highlighter yellow, the way a technician marks a manual. The first seconds should say: this is a tool for people who fix things, and it shows its work.

**Who judges it.** A client choosing a freelancer for an AI build, in about a minute, on a laptop or a phone. They should see a designed product, not a template, and see that the answer is checked against the page.

**Differences from the other samples.** Agam is a cool grey canvas with blue; sample 2 is green; the earlier sample 1 was teal in a sidebar app. This one is yellow and soot, with a top navigation and no sidebar.

**Name.** The yellow is not a client's brand colour (Brightnook is made up). It comes from the trade habit of marking a manual with a highlighter.

## Colors

Computed contrast (WCAG 2.x, `test/unit/design-tokens.test.ts` recomputes every row on each run):

| Pair | Light | Dark | Use |
|---|---|---|---|
| soot on paper | 17.12 | 15.69 | body text |
| graphite on paper | 7.59 | 8.68 | secondary text |
| soot on butter | 15.05 | 13.34 | chips, table heads in a page's text |
| band-ink on band | 12.01 | 12.98 | the counter |
| on-lamp on lamp | 12.01 | 12.01 | flags, the "Answered" badge |
| hl-ink on hl (over paper) | 12.01 | 7.87 | the chosen quote, marked words |
| strip-ink on strip-bg | 17.12 | 12.06 | sample strip |
| btn-ink on btn | 17.12 | 12.01 | primary button, chosen theme |
| brick on paper | 6.19 | 8.74 | "Replaced", errors, missed marks |
| edge on paper (needs 3) | 17.12 | 4.13 | outlines of fields, slips and buttons |
| edge on band (needs 3) | 12.01 | 3.41 | the question box on the counter |

Rules:
- **Yellow points; it does not decorate (agreed 2026-12-22).** The first screen keeps its yellow counter. Once an answer shows, yellow is only on the number flags, the "Answered" badge and the quote being looked at: about 1% of a laptop window, where it was 8.5%.
- **Lamp yellow is a ground, never a text colour.** Text on it is always `on-lamp`, in both themes (soot turns light in the dark theme and would fail on yellow: 1.26).
- **Edge** draws every outline that must be seen: soot in the light theme, a warm brown in the dark one, where near-white outlines glared. **Line** is a divider only: it never carries meaning alone.
- **Butter** is for chips, a table's head in a page's text and the visitor's messages in the inbox. **Brick** marks a replaced document, a miss or an error, always with a word beside it.
- **Dark theme:** paper becomes warm night; the counter is a dim gold-brown; the sample strip goes dark with soft yellow words; marked words get a dim gold wash with light text. The printed page stays white (`sheet`) and its marks keep the light theme's yellow, because it is a picture of paper.
- Focus ring: 3 px soot in light, lamp in dark, 3 px offset; the answer takes the focus after a question, for screen readers, but shows no ring, because it is not a control; on the sample strip it takes the strip's own ink and sits inside the strip.
- No shadows, no green, and one gradient only: the 16 px fade above the pinned question box (paper to transparent), which tells the reader that a tall answer runs on under the box. "Met" and "Passed" are words with a tick; "Not met" and "Failed" are brick words in a brick outline with a cross.

## Typography

- **Zilla Slab** 600 and 700 for headings, the wordmark, slip titles and numbers that act as headings; **Libre Franklin** 400, 500, 700 for text. Both SIL Open Font Licence. Self-hosted from `/fonts/` (no request to another site), `font-display: swap`, with the fallback stacks above.
- Sizes are in `rem` so text size follows the browser setting (200% text is tested), and the phone's own setting on Android (`text-scale` in the head). An iPhone's text size reaches a page only through Apple's own text styles, so there the page measures the system's body style (17 px at the usual setting) and scales the whole page by the difference: unchanged at the usual size, never smaller, at most twice. Where text is so large that a line holds under 17 rem, framed boxes keep narrower sides, the waiting dots are left out and a status goes under the page number, so that no word is cut. One scale (agreed 2026-12-22): 13, 14, 15, 16, 18, 20, 24, 26 px at the normal size, plus the page heading, which runs from 28 px on a phone to 40 px on a laptop.
- What each size is for: 16 is normal text and quotes (never smaller: the US government's design guide asks for 16 in most text); 18 is the answer, the introduction line (16 on a phone) and third-level headings; 20 is a section heading; 24 and 26 are the wordmark on a phone and on a laptop; 13 to 15 are for notes, labels, buttons and tables only.
- Line height: 1.55 for text, 1.6 for the answer, 1.1 for the page heading.
- Lining, tabular figures everywhere (Zilla Slab's own default drops them below the line). Sentence case everywhere: no tracked all-caps labels, no mid-dots, no arrows on links, buttons start with a verb.
- Never set `font:` shorthand (it hides the size from the token test): write `font-family`, `font-size`, `font-weight`, `line-height`.

## Layout

- **Top navigation, no sidebar.** Below the sample strip: the wordmark on the left and the five screens on the right in one row at every laptop width (from 60 em, 960 px; agreed 2026-12-24); with larger text they wrap beside the wordmark, never over it. Each has a small icon and a word. The theme choice lives in the footer on a laptop and in the drawer on a phone. Below 60 em (960 px at normal text size, sooner at larger text) the nav is a drawer behind a Menu button.
- **One left edge.** The wordmark, the heading, the content and the footer of every screen start at the same place: a centred column of 72 rem with 24 px side padding (16 px on a phone). Prose inside it stops at 42 rem, so a line stays readable without moving its start, and opening a page beside an answer does not move the answer. `main` itself is the full window width so the counter can run edge to edge.
- **Ask, first screen:** the counter holds the heading, one line of help and the question box (one row, with Ask beside it). On a 1440 by 790 window the question box and all six examples show without scrolling.
- **A phone held sideways** (wide and under 30 em tall): the top bar goes with the page instead of staying, and the pinned question box is one line with its note beside it, so the answer keeps most of the screen.
- **Ask, after an answer:** the counter leaves (its heading stays for screen readers) and the question box becomes a quiet white bar pinned to the bottom. The answer sits on the left and its sources on the right from the point where that column is 56 rem wide (two equal columns, 32 px apart), so a 1024 by 768 laptop shows them together; from 62 rem the answer takes 36 rem and the gap is 48 px. Below that, and on a phone, the sources follow the answer. "Not what you needed?" with Talk to a person sits under the answer. A saved answer's note with "Ask this live" comes after that. On a laptop the button alone stands in the question's row of every saved example, so it is in sight however long the reply is (at the row's end over the sources; beside the badge where there are none); on a phone and a narrow window it stays with its note, last, each button under its words.
- **The first view is in the page itself (2026-12-30).** The strip, the navigation, the heading and the question box are in `index.html`, at the exact places the finished screen gives them, so nothing jumps when `app.js` arrives; the theme choice and the status line appear only once they are in the footer. Other screens say "Loading". With scripts off, one line under the heading bar says so and links to the case study.
- **Ask, after a reload:** the last answer is still there; a question that was still waiting is back in the box, with a plain outlined message: "The answer did not arrive. Your question is back in the box." Opening the address afresh starts afresh. Each example has its own address.
- **Ask, while it searches:** the question shows at once ("You asked"), in the place it keeps when the answer arrives, with the working dots under it. Every step is a real event, never a clock: "Searching the documents", then the documents and pages found, then each point as soon as its quote is checked. A point once shown stays, in its place, word for word; the dots stand under the last one until the answer is complete. "Usually under 10 seconds." stands there until the first point.
- **Page view:** beside the answer on a wide laptop (75 em and up; 44 rem or 48% of the window, whichever is less), a full-screen sheet below that. The head names the document, the page and its status; from 37 em up to a laptop's width (a phone held sideways, a tablet) it takes one line, the title between the two buttons. On a laptop the printed page comes first, its blank margins cropped so that its words are larger, with the quoted rows marked; the same page as text follows. On a phone the text comes first. Previous, the page number and Next stay in view below, except on a phone at 150% text and up, where the whole sheet scrolls so that there is room to read. Below 22.4 rem of width (large text on a phone, or a very narrow phone) the cells of a table row go under each other and the page number sits above Previous and Next: no table leaves its box and no word is cut.
- **The whole page at its own size:** "Enlarge the page" opens the full sheet (816 px wide) in a full-screen dialog that scrolls both ways, with the marked rows scrolled into view and a Close button, on every device.
- **Test report:** the pass marks show both models side by side, the paid one first, each result beside its own figure and all results in one column (under the figure below 68 em, where the columns are too narrow for both). This table stays a table from 48 em (768 px); a phone gets a list. The table of questions is a list below 60 em. The page opens with which version was scored (until the app's own is) and three lines in 18 px: right answers, rightly unanswered and quotes off their page, with the newest run's misses in a sentence; "Met" and "Not met" stand in the table only. The table has three marks; the small line under it (14 px) says what cost, speed and log entries were (2027-01-02). "How to read these scores" is folded under that line: what counts as correct, how the run was made, how cost and speed were measured, how often the questions were run, what was measured across models, the cost, and which questions were corrected. On a phone the 40 questions open on a tap ("Show all 40 questions", or "Failed only"). Cost is always for 1,000 questions. Each question also carries the other model's result. Every question shows its whole answer, links to the pages it cited and, for a miss, the reason.
- Spacing: 4 px unit; steps 4, 8, 12, 16, 24, 32, 48. Spacing is not checked by the token test (documented here, judged by eye).
- Print: navigation, the question box and the page view are hidden.
- **Designed for the finished product, not for today's data (agreed 2026-12-14, requirement B10).** Every screen is laid out for the real release run (40 questions run three times, both models side by side, a run history), many more documents than 14 (rows stack and scroll; a filter field joins the list when a client's set is large), longer answers with more sources, and a client's own documents, model and branding swapped in through tokens. A screen must not need a caveat to look right: a table that works with 6 rows works with 60, and no layout depends on the current stand-in values. Which features the live pages list is a launch check, not a design limit.

## Elevation & Depth

None. No shadows and no blur. Depth is a 2 px outline in `edge`. The stapled look is a 26 × 7 px tab in the same colour at the top of a slip.

## Shapes

Controls 10 px, slips and panels 12 px (all four corners, one value), tags 4 px, chips and pills fully round, the citation flag 4 px on its left and 11 px on its right (a flag shape), the wordmark highlight square on the right edge. Nothing else.

## Motion

Only in answer to the user: a 150 ms colour change on flags, example links and buttons; the menu drawer slides in 200 ms; the "working" dots pulse once the user has asked (1.2 s loop, stops when the answer arrives). Nothing moves on load, no skeleton shimmer, no parallax. Every animation and transition sits inside `prefers-reduced-motion: no-preference`; with reduced motion the dots are static and the drawer appears at once.

## Voice & Content Strategy

Plain trade words, short sentences, no jargon, no exclamation marks. Names agreed: "Sources", "Not found in the documents" (it was "Not in the documents" until 2026-12-30), "Answer held back", "For 2025 repairs", "Talk to a person", "Staff inbox (demo)", "Ask this live". One line for each reason a person is needed, in the server's words; the demo note is said once. Danger comes first, in the company's own words. A saved answer says who answered and when ("Saved example, answered by Claude Sonnet 5.5 on 17 December 2026."); one written by hand says "Example answer written for this demo."; a typed one says "Answered live by Claude Sonnet 5.6.", or "Live reply from" when nothing was answered. A button that spends something says so ("Ask this live (uses 1 of your 5)"). When nothing was found, the reply says what the documents are about and asks for other words, never for a detail that may make no sense. Test marks and question types read as plain words, never as code names. Every page carries "Sample project with made-up data." and "Brightnook Home Services is not a real company." (on a phone the second sentence is at the top of the menu). Dates read "17 December 2026". No contact details anywhere (a rule of this sample).

## Components

- **Sample strip.** One line on a dark bar in both themes, white words in the light theme and soft yellow in the dark one, with the link to the case study on the site. It is a labelled landmark ("About this demo") on every screen.
- **Wordmark.** "Bright" on a lamp-yellow block with no padding on its right edge, then "nook" in soot: one word in both themes.
- **Nav item.** Icon, word, a 4 px bottom rule: transparent at rest, `line` on hover, lamp when it is the current screen (word turns bold). A page opened from an answer keeps "Ask" marked; a page opened from Documents marks "Documents".
- **Room inside a control (strict rule, 2026-12-23).** No text, icon or count touches or crowds the edge of its button, field, label or box, and no control shows the browser's own dropdown arrow. `e2e/room.spec.ts` measures it on screenshot pixels, on every button, field, dropdown, label, number flag and box in 33 states, light and dark, from 320 to 1920 px, and fails when a box around one cuts it off; the least room for each kind is in that file. A link or a row with no edge of its own is not measured.
- **Disclosure arrow.** Drawn with two borders; its left edge stays put when it turns, level with the words beside it.
- **Button.** Primary: soot with a white label in the light theme, lamp with a night label in the dark one; hover turns it lamp. Quiet: paper ground, 2 px `edge` outline. At least 44 px high (40 px for "Ask this live" beside its note on a laptop). Labels start with a verb. A disabled control is graphite and never dashed.
- **Counter (band).** Full width, no border, the page heading, one help line and the question box (white field, 2 px `edge` outline). First screen only. The box grows with the question, and Ask keeps its size at the box's lower edge. Text over 300 characters is never cut: a line says how many to take out, and Ask waits. In the pinned bar it stops at five lines and scrolls, so the answer stays in sight; below 60 em, or with a page open beside, the number of questions left has its own row under the box.
- **Status badge.** Three looks that differ in ground, outline and icon: "Answered, with sources" is lamp with a tick; "Partly answered", "Main point not confirmed", "Not found in the documents" and "Answer held back" are an outline with a question mark, because none gives a whole answer; "Passed to a person" is soot with a person (it says what happened, so it is not mistaken for the button "Talk to a person"). A danger message has the same soot look with a warning triangle and says "Safety first", since the box under it may say that nobody has been told. The same badge stands over the safety box when no live question is left; nothing there says who was told, because nothing was sent.
- **Safety box (agreed 2026-12-30).** The company's own safety line, word for word, above everything else in the reply: a 4 px `brick` outline (the only 4 px outline in the app), the heading "First, get safe", the line at 18 px and a link to its page when a page prints it. A question in one of nine other languages gets the same first step in that language under the line, at the same size. Who was told stands in the same box, under a `line` rule: one box, one instruction (2026-12-31). A text too long to ask has the box too while it stands in the question box: right above the answer, or under the counter (2027-01-02).
- **Short safety line (agreed 2026-12-30).** One sentence of the company's own and a link to its page, at 14 px. In normal weight, with no box and no red: under the message of a question box at rest, and as the last line under a reply without an answer, because most of those questions are harmless. It stands above the answer when a text was typed meanwhile (or is too long to ask) and the check for danger failed or gave no reply in three seconds (2027-01-02). On the screen once, never twice.
- **Nearest pages.** Under "I couldn't find this" (and "The pages" under an answer held back): up to three links, each with one line from its page that shows why it is there (a page with no such line is not listed), in a plain list between a `line` rule and the button, 44 px high on a phone.
- **Not-confirmed line.** When the answer itself failed its check twice and only points beside it are left, the first line says so in bold with the question-mark icon, over a `line` rule: "I couldn't confirm the amount I worked out, so I'm not showing it. The figures and quotes below are checked, not the meaning." It names what is missing (the amount, the date, the length of time, the figure, or the main point) and is never repeated in the left-out line, not even when a second point about the same thing was left out. The rule it comes from is the first point under it, with its quote.
- **Left-out line.** The last line of an answer, under a `line` rule with the question-mark icon: what was left out because it could not be confirmed, or that the pages do not cover the whole question. A point left out is named by its document and page, or by what was worked out; more than three kinds become a number.
- **Question box at rest.** When no live question can be asked, one message takes the place of the box and Ask, and says why and when they are back, in the visitor's own time. Four reasons: the visitor's five, everyone's forty, the month's money, a country where Claude is not offered, or a fault at the model's side (tried again every few minutes). When nobody knows when they are back, the line promises no day. That line stays in sight under an answer too, at every width; "Ask this live" is hidden; the examples stay open. The box wakes by itself. When the limit met a question while something else stood in the box, "You asked: ..." stands above the message (at most three lines under an answer, the rest scrolls), so that the question is not lost (2027-01-02).
- **Tab icon (agreed 2026-12-30).** `public/icon.svg`: a lamp-yellow block, corners 7 of 32, with a soot slab B drawn as a shape (no font). It keeps its yellow ground on light and dark tabs. On a phone's home screen the yellow fills the square and the phone rounds it; the name under it is "Brightnook". `scripts/make-icons.ts` makes the PNGs from it.
- **Flag (citation number).** Lamp block with the plain number, flag-shaped, 24 px, with a 10 px invisible pad on all sides so the tap target is 44 px. The same flag marks the quote in the source list, so the two are matched by eye. Pressing it marks the quote.
- **Slip (one per document).** Sources are listed in the order of their numbers, so a new slip starts wherever the document changes (a document met again later gets a second slip). One line of one page has one number, however much of it is quoted. Where the sources follow the answer (a narrow window) they appear when the answer is complete, so that nothing moves under a finger. Paper, 2 px `edge` outline, 12 px radius, the tab on top. Head: the document's title and its tag ("Current", "Replaced", or the document's own, "For 2025 repairs"). Then one ruled row per quote: flag, the quote, "Page 3". A quote from a table keeps one line per row, its cells as printed, set apart by a thin `line` rule, because a sign the page does not print makes the quote untrue. A quote that starts mid-sentence opens with an ellipsis. The chosen quote alone gets the highlighter.
- **Highlighter.** In text: `hl` with a slightly soft left end, cloned across line breaks. On a printed page: a lamp block over the real rows with `mix-blend-mode: multiply` (the printed words keep their darkness) and a 5 px dark bar on its left edge, left out on a line where other words stand before the quote.
- **Printed page.** The picture is made at twice its shown size so that it stays sharp. `sheet` white in both themes, an `edge` outline.
- **Zoom dialog.** A modal `dialog` filling the window: the page title and a Close button (44 px), then a scroll area holding the whole sheet at 816 px on butter. Escape closes it and focus returns to the Enlarge button.
- **Two misses in a row.** One message with one offer and one button: "That is two questions in a row without an answer. Would you like me to pass this one to a person?", "Yes, pass it to a person".
- **Inbox conversation.** The visitor on butter, the assistant on paper with a `line` outline, both at reading width (42 rem).
- **Rows (Documents, run history).** A list ruled with `line` under an `edge` top rule, not boxes; hover underlines the title in lamp. Documents are grouped for customers and for staff; the one whose page is open has a butter ground and the word "Open". The line under a title says "Current" or, on a replaced one, "Newer: version 3 (2026)".
- **Tables.** Paper, `edge` outline, `line` dividers; where the window is too narrow (the pass marks below 48 em, the questions below 60 em) each row stacks, its values labelled by column. A missed question carries its reason beside a brick rule; so does one that passed on an older answer key and would fail on today's.
- **Worked-out line.** Under a point that rests on a sum, in `graphite` at 16 px: "Worked out: 50% of $119 = $59.50". A sum is never shown unless the code got the same result. When the visitor wrote a day, a time or an amount in words that the code cannot be sure of, the line ends with how it was read ("taking “christmas eve 2025” as 24 December 2025"), so that they can put it right.
- **Tags.** "Current" soot ground, paper text; "Replaced" brick ground with `on-brick` text; a document's own tag ("For 2025 repairs") on butter, because a version that still holds for some is no fault; "Example" on butter.
- **Message, notice.** Paper, 2 px outline; an error's outline is brick and its words say what happened and what to do. A greeting is answered in a notice without a badge. When the examples do not load, the error stands in their place with "Try again". When "Talk to a person" fails, the error stands by that button and the answer stays (2027-01-02).
- **Waiting.** While an answer is made, its badge has its place already (12.5 rem, empty), so the first point does not move when the badge comes. Ask looks at rest and can still be reached (`aria-disabled`): a danger typed meanwhile is answered at once.
- **Open inbox card.** The ground of an open card's head has square lower corners; the "Example" tag keeps a paper ground while the head is butter.
- **Figures.** No figure is split over two lines: a table column is never narrower than a figure in it.
- **Footer.** On a laptop the byline, the daily self-check line and the theme choice sit below the screen; on a phone they sit at the end of the menu drawer.

## Do's and Don'ts

Do
- Put the proof first: the quoted line, marked, with its page, within one tap.
- Keep yellow behind dark text only, and keep one yellow idea per screen: the counter, or the marks.
- Mark the current screen and the person's way back.
- Keep each table quote as one line per row, in the page's own words and signs.
- Use the real page picture whenever a page is shown.

Don't
- No cream-and-serif-and-terracotta, no near-black with an acid accent, no card kit with shadows, no gradient hero, no purple.
- No yellow text, no yellow outline on white as the only signal, no colour-only meaning.
- No tracked all-caps labels, mid-dots, arrows on links, emoji or icon-only buttons.
- No dashed outlines: they read as a place to drop a file.
- No colour, font, font size, radius or animation time that is not in this file; no `font:` shorthand; no inline styles.
- No new green or red "traffic light" colours; no shadows; nothing that moves on load.
