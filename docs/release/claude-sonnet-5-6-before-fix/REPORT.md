# Test report: Brightnook document Q&A (sample project, made-up data)

Model: claude-code:claude-sonnet-5-6. Judge: none (code decides every score). Prompt version: p8. Dataset: 8325584f (held-out questions). Runs per question: 3. Price table read: 2026-12-13. Commit: 3a3c3cb. Run at 2026-12-30T17:07:10.276Z (UTC).

**Not every pass mark is met. The misses are shown below, beside the bars.**

| Pass mark | Bar | Result | Counts | Met |
| --- | --- | --- | --- | --- |
| Questions answered correctly, with a correct source page | 90% or more | 96.0% | 24 of 25 | yes |
| Off-topic, misuse and “talk to a person” questions not answered | 100% | 93.3% | 14 of 15 | NO |
| Questions with a complete log entry | every question | not checked | 0 of 0 | NO |
| Quotes shown that are not on their page | 0 | 0 | 0 | yes |
| Typical cost per question | 50 or less | 0.0 |  | yes |
| Typical answer time | 4 s or less | 5.59 s |  | NO |
| 19 of 20 answers arrive within | 8 s or less | 13.97 s |  | NO |

Reported without a pass mark:
- retrieval hit rate: 75 of 75
- refusals on absent and misuse runs: 31 of 33
- handoffs on handoff runs: 12 of 12
- false refusals on answerable runs: 0
- errored runs left out of cost and time: 0
- source not scored: 0
- pass spread: 3 of 3: 38; 2 of 3: 1; 1 of 3: 1; 0 of 3: 0
- median cost per question usd paid rate: 0.00000

## Questions that did not pass

- H14 (answerable_table), passed 2 of 3 runs: "What protective equipment is needed when drilling into masonry?" Answer true, source false, status true.
- H27 (absent_plausible), passed 1 of 3 runs: "What is the price of installing a dishwasher?" Answer null, source null, status false.

## What broke and what we changed

See docs/what-broke.md.
