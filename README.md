# Document Q&A with page citations: a sample project

Sample project, made-up data. Brightnook Home Services is a fictional appliance repair company. This is a working sample, not client work.

A visitor asks a question about the company's documents. The answer comes back with the exact words it rests on, each quote checked against the page it cites before it is shown. When the documents do not say, the app says so and offers to hand the question to a person, instead of guessing.

Live demo: https://doc-qa.hariharanmohan.com (a capped web version; it runs a free model and says so on the page).

## How well it works

The test set is 40 held-out questions, kept apart from the development questions the app was tuned on: 25 the documents can answer and 15 the app should not answer itself (the documents are silent, the question rests on a false premise, it is off topic or misuse, or the visitor asks for a person). Each is asked three times, so a run is 120 answers.

| Run | Model | Answerable, correct with a correct source | Not-answerable, not answered |
| --- | --- | --- | --- |
| Working model | Claude Sonnet, through Claude Code | 24 of 25 | 15 of 15 |
| Demo model | Gemma 4 on Cloudflare Workers AI (free) | 21 of 25 | 15 of 15 |

No unverified citation was shown in either run. The demo model misses its own 90% bar, and `docs/what-broke.md` lists every change made after the first run, with before and after, and the mistakes made on the way. The full numbers and each miss are in `docs/release/`.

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

## Run the tests

Needs Node (the author used v26).

```bash
npm ci
```

```bash
npm run typecheck && npm test && npm run test:worker
```

The browser tests need Playwright's browsers and a local Worker (`npm run test:e2e`). Some tests check files that only the author's private repository has; in this copy they are skipped.

## Licence

No licence is granted. You can read and run the code to see how it works; all rights are reserved.
