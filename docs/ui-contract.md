# UI contract for the browser tests

The Playwright specs in `e2e/` find things only through the names below, so the build and the tests meet at one place. Routes are real paths served by the Worker (no `#` routing), so deep links work. Words in quotes are the agreed names (SPEC layer O, `INTERVIEW.md` batch 3) and are checked as text.

| Route | Screen | Nav label |
| --- | --- | --- |
| `/` | Ask | Ask |
| `/documents`, `/documents/<doc>/<page>?hl=<quote>` | Documents and the page view | Documents |
| `/report`, `/report/<run id>` | Test report | Test report |
| `/inbox` | Staff inbox (demo) | Staff inbox (demo) |
| `/how-it-works` | How it works | How it works |
| `/case-study` | Case study | A short pointer with one button to the case study on the site; in the nav |

| `data-testid` | What it is |
| --- | --- |
| `app-root` | The outermost element of every screen. The browser tests first look for it; without it they fail as "the screens are not built yet" |
| `nav-item` | Each sidebar or menu entry, five of them; holds an element `[data-testid=nav-icon]` and its text label |
| `sample-banner` | "Sample project with made-up data", a link to the case study on the site (`https://hariharanmohan.com/samples/doc-qa/`), on every screen |
| `help` | One line of help on each screen |
| `theme-switch` | A labelled control with System, Light and Dark; the choice persists |
| `status-block` | The sidebar's status label and line together; hidden until a first daily check has run (paused and standby show it at once) |
| `status-line` | The sidebar's "Checked 6 h ago: working", "Paused" or "Standby model" |
| `status-label` | The link above it: "Daily self-check" (or "Demo status" for paused and standby), to How it works |
| `question-input`, `ask-button`, `one-question-hint`, `privacy-line`, `live-left` | The question box and its lines |
| `example` (with `data-group`) | One tap target per example, in three labelled groups |
| `ask-live`, `saved-note` | In a saved answer: its note, and "Ask this live" beside it |
| `cite-mark`, `source` (`data-active`) | The [n] chips in an answer, and the source cards (the one tapped or open is `data-active="true"`) |
| `page-progress`, `drawer-close` | "Page 3 of 6" between Previous and Next; the close button of the phone drawer |
| `flow-stage`, `flow-check`, `built-with` | How it works: the five stages, the Check stage, the "Built with" line |
| `results-table`, `run-summary`, `neurons-note` | Test report: the per-question table, the one-line run summary, the plain sentence on Neurons (`run-meta` is now a "Run details" toggle) |
| `card-why`, `card-visitor`, `card-assistant`, `card-pages`, `inbox-empty-hint`, `inbox-privacy` | Staff inbox: a card's detail and the two quiet lines |
| `step-text` | "Searching the documents", then "Writing the answer" |
| `answer` | The answer, inside the conversation live region (`aria-live=polite`); text only, never HTML from the model |
| `answer-status` | `answered`, `not_in_documents` or `handoff` as a data attribute `data-status` |
| `source` | One per citation, with `source-doc`, `source-page`, `source-quote` and a real link `a[data-testid=source-link]` to the page view |
| `offer-person`, `offer-accept` | The offer of a person shown after two misses in a row (not after one), and its accept button |
| `not-in-docs`, `handoff-card`, `limit-message`, `standby-banner`, `offline-message`, `error-message`, `retry` | State messages |
| `page-view`, `page-image`, `page-text`, `page-prev`, `page-next`, `page-back`, `open-pdf` | The page view; `mark` elements inside `page-text` hold the highlighted passage |
| `doc-row` | One per document on the Documents screen |
| `marks-table`, `mark-row`, `result-row`, `failed-only`, `download-json`, `run-meta`, `no-runs` | The Test report |
| `inbox-card`, `example-label` | The Staff inbox (demo) |
| `not-in-demo` | A "Not in this demo: ... In a real deployment, ..." line |

## API shapes the tests rely on (beyond SPEC section 5)

- `POST /api/ask` body `{ question, session_id, live, from_example? }`; the answer carries `live_left` (live questions left today for this visitor). Saved examples come from `GET /api/examples` and spend nothing.
- `POST /api/handoff` body `{ session_id }`: accepts the offer of a person. 200 and a card with reason `repeated_not_found` after two misses in a row in that session; 409 otherwise. A direct request for a person or a listed topic hands off inside `POST /api/ask` (reasons `asked`, `listed_topic`). **Batch 3:** the same route also takes `{ session_id, example_id }` for the two saved hand-off examples (`ex-talk-person`, `ex-floor-damage`): no model call, no Neurons, a card with reason `asked` or `listed_topic`; a missing or malformed session id, a non-hand-off example or an unknown example id is a 409 and writes nothing; more than 10 cards for one session is a 429. **Audit fixes:** the route also takes `{ session_id, question }` (1 to 300 characters, 400 otherwise): the visitor's own typed question handed to a person, card reason `asked` with their words. Cards are capped at 10 a day per session id and 20 a day per visitor (the keyed hash used for live questions), each counted by one atomic statement; over either cap is a 429.
- `GET /api/handoffs?session_id=` returns `{ own, examples }` (SPEC 3.3). `examples` is an array of `{ label: "Example", card }`.
- `POST /api/ask` answers `{ request_id, status, parts, message?, model, usage, neurons, latency_ms, dropped, live_left }` (visitors; `retrieved` instead of `live_left` for the harness key). A refused or failed call answers `{ message }` with 429 (visitor limit), 503 `{ paused: true, reason }` (demo cap, shared pool, account allowance), 409 (a question is already running), 400 (empty or over 300 characters) or 502 (model failed twice).
- `GET /api/status` answers `{ state: "ok" | "standby" | "paused", standby_since, checked_at, check_ok, live_left }`; `POST /api/check-result` (harness key) takes `{ ok, at }`. **Batch 3:** `live_left` is this visitor's live questions left today (read only, nothing written).
- `POST /api/admin/purge` (harness key): deletes answer-log rows and hand-offs older than 30 days and returns `{ answerLog, handOffs }`; writes nothing when there is nothing to delete. The GitHub daily check calls it; there is no cron.
- A harness call refused for the shared pool is `503 { paused: true, reason: "pool_low", message }`; the harness treats it as "paused", not as a failed question.
