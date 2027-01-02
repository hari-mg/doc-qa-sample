# The twelve scored runs

Each folder holds one run of the 40 held-out questions: `REPORT.md` to read, `results.json` for the figures, `ledger.json` with every single answer. The same questions were also asked on 31 December 2026, once each, to try the search by words alone: 40 of 40 marked right, not a scored run (`../what-broke.md`, item 14).

| Folder | Date | Model | Prompt | Answer key | Answered right | Rightly not answered |
| --- | --- | --- | --- | --- | --- | --- |
| `claude-sonnet-run1` | 17 December 2026 | Claude Sonnet 5.5 | p2 | bbbd0a68 | 18 of 25 | 15 of 15 |
| `claude-sonnet` | 17 December 2026 | Claude Sonnet 5.5 | p2 | ece35a28 | 22 of 25 | 15 of 15 |
| `claude-sonnet-v2` | 17 December 2026 | Claude Sonnet 5.5 | p3 | 8325584f | 24 of 25 | 15 of 15 |
| `claude-opus-v2` | 17 December 2026 | Claude Opus 5.5 | p3 | 8325584f | 21 of 25 | 15 of 15 |
| `gemma-4-v2` | 17 December 2026 | Gemma 4 26B | p3 | 8325584f | 20 of 25 | 15 of 15 |
| `claude-sonnet-v3` | 17 December 2026 | Claude Sonnet 5.5 | p4 | 8325584f | 24 of 25 | 15 of 15 |
| `gemma-4-v3` | 18 December 2026 | Gemma 4 26B | p4 | 8325584f | 21 of 25 | 15 of 15 |
| `claude-sonnet-5-6-before-fix` | 30 December 2026 | Claude Sonnet 5.6 | p8 | 8325584f | 24 of 25 | 14 of 15 |
| `claude-sonnet-5-6-trial` | 30 December 2026 | Claude Sonnet 5.6 | p8 | 8325584f | 25 of 25 | 15 of 15 |
| `claude-sonnet-5-6` | 30 December 2026 | Claude Sonnet 5.6 | p8 | 8325584f | 25 of 25 | 15 of 15 |
| `claude-sonnet-5-6-p15` | 2 January 2027 | Claude Sonnet 5.6 | p15 | e60825c5 | 22 of 25 | 14 of 15 |
| `claude-sonnet-5-6-p15-price` | 2 January 2027 | Claude Sonnet 5.6 | p15, with a rule about prices | e60825c5 | 22 of 25 | 14 of 15 |

- **The answer key changed twice between these runs.** The first two were scored with earlier keys: six questions were corrected after run 1, and one scoring rule after run 2. `../what-broke.md` says which and why. Since 31 December 2026 question H15 also needs the amount, US$59.50; only the two runs of 2 January 2027 were scored with that key (H15 passed, 3 of 3 in both), and by it the answers to H15 of the run of 30 December would fail (24 of 25).
- **One sentence of a document changed after these runs.** On 31 December 2026 the price list's line on the credited call-out fee was made clearer, on its two pages, because a test showed two readings (`../what-broke.md`, item 18). No question and no expected answer was changed for it, and none turns on it. The answer to H18 in the first two runs quotes it as a side point; quotes in runs made before then show the older wording.
- **The two runs of 2 January 2027 did not use the demo's search.** They searched by meaning and by words on a Mac, with a local search model and without the re-ranker; the runs before them used the demo's own search at Cloudflare. Both missed two marks (`../what-broke.md`, items 20 and 21). The first was made on a busy Mac, so its times say nothing about speed.
- **The Claude runs went through Claude Code,** with the app's own search, instructions and checks. Such a run does not measure cost, and its times are not the demo's.
- **"claude-haiku" in the ledgers of the five December 17 Claude runs is a wrong label.** Claude Code uses a small helper model beside the one that answers and listed it first, and the harness copied the first name. The answers came from the model in the table. Later runs name the right one.
- `new-questions.json` holds 99 newer questions with all 297 answers, asked on 31 December 2026 to see how often the app's own check removes a right answer (`../what-broke.md`, item 17). It is not a scored run: Claude Code wrote the questions and read the answers.
- `release-report.json` is what the case study page reads. `saved-examples.json` holds the demo's saved answers and says how they were made.
