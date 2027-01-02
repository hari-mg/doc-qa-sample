# Document Q&A with page citations: a sample project

Sample project, made-up data. Brightnook Home Services is a fictional appliance repair company. This is a working sample, not client work.

A visitor asks a question about the company's documents. The answer comes back with the exact words it rests on. Before it is shown, code checks that each quote is on the page it names and that every figure in the sentence is in its quotes, or is worked out from them by a sum that the code does again. A figure that the visitor typed may only be denied, said back as theirs or used in a sum. A date, a year or whom a rule is for ("older than 15 years") may stand elsewhere in the same document. Nothing in the code proves that the sentence says what its quote says: that is Claude's judgment, and `docs/what-broke.md` lists what the check cannot see. When the documents do not say, the app says so and offers to hand the question to a person, instead of guessing.

Live demo: https://doc-qa.hariharanmohan.com (a capped web version, answered by Claude Sonnet 5.6).

The code was written with Claude Code. The author decided what it must do, set the tests and read the results.

## How well it works

The scores below are for the code here: Claude Sonnet 5.6 with prompt p15, 2 January 2027. Two marks are missed: 22 of 25 where 23 are needed, and 14 of 15 where all are.

The test set is 40 questions that development did not use to begin with: 25 the documents can answer and 15 the app should not answer itself (the documents are silent, the question rests on a false premise, it is off topic or misuse, or the visitor asks for a person). Each is asked three times, so a run is 120 answers, and a question passes only when all three do. The set has been run and scored twelve times, and asked once more to try a simpler search. Four changes to the app followed a miss in it, the last one just before the run of 2 January, so it is no longer a fully independent test. These runs ask Claude through Claude Code, with the app's own instructions and checks; the live demo calls Claude through Anthropic's API. The runs of January searched on a Mac with a local search model and without the re-ranker, the step that puts the best passages first; the earlier ones used the demo's own search. The first run, before any correction, scored 18 of 25.

| Run | Model | Answerable, correct with a correct source | Not-answerable, not answered |
| --- | --- | --- | --- |
| 2 January 2027, prompt p15 with a rule about prices | Claude Sonnet 5.6 | 22 of 25 | 14 of 15 |
| 2 January 2027, prompt p15 before that rule | Claude Sonnet 5.6 | 22 of 25 | 14 of 15 |
| 30 December 2026, prompt p8 | Claude Sonnet 5.6 | 25 of 25 | 15 of 15 |
| 30 December 2026, prompt p8 before a fix | Claude Sonnet 5.6 | 24 of 25 | 14 of 15 |
| 17 December 2026, prompt p4 | Claude Sonnet 5.5 | 24 of 25 | 15 of 15 |
| 18 December 2026, prompt p4, the free model that ran the demo then | Gemma 4 on Cloudflare Workers AI | 21 of 25 | 15 of 15 |

The newest run missed four questions. For three of them every answer holds every expected fact, and some also cite a further page that the answer key does not accept. The fourth asks for the price of installing a dishwasher, which the documents do not give: two of three answers say so, and one says that it cannot give a price and adds the call-out fee. The same question was missed on 30 December and on 2 January before the rule; each time a rule in the code was changed and tried with other questions of the same kind.

A full score does not mean that it never slips either. The version just before the full score of 30 December was also asked 70 other questions (those answers are not published): it gave no wrong answer, but it passed four on to a person, and once said it found nothing, when the documents had the answer.

**How often does the check remove a right answer?** On 31 December 2026, 49 new questions, most of them about sums and dates, were asked three times each, and the check took the main point out of 5 of 147 answers. After that was fixed, 50 more new questions lost none of 147 (the other 3 of their 150 answers went to a person), and none of them showed a wrong figure, as Claude Code read them against the documents. Every answer of both sets is in `docs/release/new-questions.json`.

No unverified citation was shown in any of these runs. On 255 other questions, known from development and asked through Claude Code on a Mac, 1,000 questions cost about US$22 (the tokens at Anthropic's price), a typical answer took 4.5 seconds and 19 of 20 arrived within 10.1 (Claude's own time, without the search). The marks for cost (US$0.55) and speed (4 and 8 seconds) are not met. Their rows, and the row on log entries (80 of 80 complete on 31 December 2026, on the version before this one), were taken out of the Test report's table on 2 January 2027; the line under the table says so. All marks were set before any run; the cost mark was set while a free model ran the demo, and a paid one costs more. Most of the slow answers needed a second call. The free model missed the 90% bar, and too often found no answer to a broad question, so the demo no longer uses it. Six of the held-out questions were corrected after the first run, and since 31 December one of them (H15) also needs the amount to pay, which only the runs of January were scored on. The same day one sentence of the made-up price list was made clearer, because a test showed two readings; no question or expected answer was changed for it. `docs/what-broke.md` lists that and every other change, with before and after, and the mistakes made on the way. The full numbers and each miss are in `docs/release/`.

## What is in here

| Folder | What it is |
| --- | --- |
| `src/` | The Worker: retrieval, the answer prompt, citation checking, caps, hand-offs. |
| `public/` | The screens (plain HTML, CSS and JavaScript, no framework). |
| `corpus/` | The 14 made-up documents, as source text and the script that builds the PDFs. |
| `cases/` and `harness/` | The development and held-out questions, and the harness that asks them and scores the answers. |
| `docs/` | The release report, what broke, the feature list, the pictures. |
| `migrations/`, `config/` | The database schema and the model price table. |
| `test/`, `e2e/` | Unit and Worker tests, and browser tests at phone and laptop widths. |
| `DESIGN.md` | The design system the screens follow; a test fails on any colour, font or size it does not list. |

## Try it on your own computer

Needs Node (the author used v26). `npm ci` installs everything into this folder; nothing below needs an account or a key.

**The screens and the saved examples,** with a stand-in model that never answers a typed question:

```bash
npm ci && npm run e2e:server
```

Then open http://127.0.0.1:8788.

**Real answers from a model on your own machine,** through [Ollama](https://ollama.com) (about 21 GB of models, and a computer with the memory to run them):

```bash
ollama pull gemma4:26b && ollama pull qwen3-embedding:8b
```

```bash
npm run dev:ollama
```

Then open http://127.0.0.1:8790. The first page takes about half a minute, while the 60 pages are indexed.

## Use it with your own documents

Put your PDFs in one folder. The folder is the whole set: new files are added, changed files replaced, and files you took out are removed. With the app running (`npm run dev:ollama`):

```bash
npm run ingest -- path/to/your/folder --dry-run
```

lists what would happen; without `--dry-run` it does it, and says what it did. The local app then restarts itself, so give it a second before you ask. Then:

- **Your company's name and first words** are in `config/company.json`. The command writes them, and the document counts, into the page.
- **Your safety line.** A visitor whose question has a danger word in it sees it before the answer. Put your own there, word for word from one of your pages; the command warns when it is not on that page. `safety_short` is one sentence of your own, shown under every reply without an answer and while no question can be asked; leave it out to show none. It links to the page of the danger line only when that page prints it. `src/danger.ts` holds the words that trigger it, in English and, for the common ones, German, Spanish, French, Portuguese, Italian, Malay, Indonesian, Hindi, Tamil and Chinese. A plain report is passed on at once; any other danger word shows the line above the ordinary answer. The model can add a danger the list does not know. A report in unusual words can still be missed by both.
- **Your phone numbers and addresses.** An answer passes on only the ones listed under `contacts` in `config/company.json`, so that a planted number never reaches a customer. The command names the ones it finds in your PDFs that are not listed.
- **Titles, readers and versions** come from the file names, or from a `manifest.json` in your folder (`title`, `audience`, `version`, `superseded_by`, `pdf_path`; `public/docs/manifest.json` shows the form).
- **Whom a document is for.** When its rules hold for one case only, say so in `manifest.json`: `applies_to` in words ("the DW-400 dishwasher", "repairs completed in 2025"). A policy that has versions can also carry `applies_from` and `applies_until`, as days (2025-01-01). Every passage then carries those words to the model, and the model chooses the version that fits the question. The search brings both versions of a rule when it finds one. The two days are a record for you; the app does not read them. `tag` is what stands beside its title ("For 2025 repairs") instead of "Replaced", when an older version still holds for some.
- **Limits.** A PDF needs text in it: a scan is left out, with a note. Your pages are shown as text beside the PDF, without the page pictures the demo has.
- **A copy on the internet:** set `LOAD_DOCUMENTS` to `on` and a `HARNESS_KEY` there, run the command with `--to https://your-address`, then deploy, so that the PDFs are served too. The command changes the files in `public/`, so work in your own copy of this repository.
- **Deleting after 30 days.** The app deletes old questions and hand-offs when its clean-up runs. Give your copy a daily timer for it in `wrangler.jsonc`: `"triggers": { "crons": ["17 3 * * *"] }`. The demo has no timer; its daily check starts the same clean-up. (`test/unit/deploy-guard.test.ts` pins the demo's own address and settings: change it with your `wrangler.jsonc`.)
- **The demo's own words** go away with `"made_up": false` in `config/company.json`: the line at the top, "(sample project)" in the tab, "This is a demo, so nobody has been told". The saved examples, the test report, How it works, "(demo)" beside Staff inbox and the name in the footer describe this sample: write your own in `config/` and `public/`. `covers` there says what your documents are about, for a visitor whose question found nothing.

## Change the model

The answering model and the search model are settings, in `wrangler.jsonc` or as secrets:

| Setting | What it takes |
| --- | --- |
| `CHAT_PROVIDER`, `CHAT_MODEL` | `workers-ai` (Cloudflare), `anthropic` (Claude), or `openai-compatible` (OpenAI, or a model on your own computer) and the model's name |
| `CHAT_BASE_URL`, `CHAT_API_KEY` | The address (for `openai-compatible`) and the key |
| `CHAT_REASONING_EFFORT` | How hard the model works on an answer, in the service's own words. The demo runs Claude at `low` |
| `LIVE_DAILY_QUESTIONS` | The most typed questions a day from all visitors together (the demo: 40). Set it for every paid model: without it the app counts such a model in Cloudflare's units, which says nothing about its price |
| `CHAT_STANDBY_MODEL` | The backup. On another service it needs its own `CHAT_STANDBY_PROVIDER` and `CHAT_STANDBY_API_KEY`, and `CHAT_STANDBY_BASE_URL` for `openai-compatible`; the main key is never sent there |
| `EMBED_PROVIDER`, `EMBED_MODEL`, `EMBED_BASE_URL`, `EMBED_API_KEY` | The search model, with its own address and key. After a change, make a new, empty index and load every document again: `npm run ingest -- <folder> --all` |
| `SECOND_CHECK` | `on`: a second, short model call reads every point beside its quote before it is shown, and a point it refuses is written again or left out. It catches what code cannot see, a true quote under a false sentence, though not always, and adds about 500 tokens and a second or so to an answer |
| `CHAT_TIMEOUT_MS`, `SEARCH_TIMEOUT_MS` | How long one call to the answering model (25,000; the demo: 15,000) and one search (4,000) may take, in milliseconds |
| `QUESTION_TIMEOUT_MS` | How long one whole question may take, its searches and every call included. Not set, it is twice `CHAT_TIMEOUT_MS`. The page itself gives up after 60 seconds (`LONGEST_WAIT_MS` in `public/app.js`): raise it with this one |

Two more belong in secrets on a copy that others can reach: `HARNESS_KEY` (for loading documents and the tests) and `VISITOR_SECRET` (any long random text; it turns visitors' addresses into codes before they are counted).

**Before you use a paid key, set a spending limit at the provider.** One question can take several calls, so a number of questions bounds the cost only roughly. When the provider says that the money is used up, the app stops asking it, the question box rests and the examples go on working. From 15 minutes later the next visit makes it try again, so the box opens by itself once there is money.

**Claude is offered only in certain countries.** With `CHAT_PROVIDER` set to `anthropic`, a visitor from anywhere else gets the examples, the safety line and hand-offs, but no live answer. The list is in `src/served.ts`, from Anthropic's policy as read on 27 December 2026: check it when you deploy.

The Claude and OpenAI connections follow those services' documentation as of 30 December 2026. The one for OpenAI is tested with recorded replies only, not with a paid key.

## Send hand-offs to your team

`HANDOFF_OUTLETS` says where a request for a person goes: `inbox` (the screen in the demo), `webhook` (`HANDOFF_WEBHOOK_URL`) or `email`, or several with commas. Email uses [Cloudflare Email Sending](https://developers.cloudflare.com/email-service/): add the binding below, set `HANDOFF_EMAIL_FROM` to an address on your domain and `HANDOFF_EMAIL_TO` to your team's. Cloudflare's free plan sends only to addresses you have confirmed with it.

```jsonc
"send_email": [{ "name": "EMAIL" }]
```

**Daily limits.** With "Talk to a person", one browser session can leave 10 hand-offs a day, one visitor 20 and all visitors together 200 (`HANDOFF_DAILY_CAP`; the first two are constants in `src/app.ts`). Danger that the app spots by its words has three counters of its own, with the same numbers, so ordinary requests cannot use them up. A question that the model itself passes on counts only as a question. Past the danger limit the visitor still sees the safety line, but your team is not told, and the screen does not claim that it was. Many made-up reports in one day could reach that limit: raise it if your team must hear of every report.

## Who may see what

The demo answers every visitor from all 14 documents, the five staff ones included, so that you can try both kinds. It has no sign-in. For a real client, customers and staff get separate assistants, each with its own documents and its own index, so a staff paper is never in the one customers use.

## Run the tests

```bash
npm run typecheck && npm test && npm run test:worker
```

The browser tests need Playwright's browsers and a local Worker (`npm run test:e2e`). Some tests check files that only the author's private repository has; in this copy they are skipped.

## Licence

No licence is granted. You can read and run the code to see how it works; all rights are reserved.
