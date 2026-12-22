# Test report: Brightnook document Q&A (sample project, made-up data)

Model: claude-code:sonnet. Judge: none (code decides every score). Prompt version: p3. Dataset: 8325584f (held-out questions). Runs per question: 3. Price table read: 2026-12-13. Commit: f8c701c. Run at 2026-12-17T08:58:20.546Z (UTC).

**Not every pass mark is met. The misses are shown below, beside the bars.**

| Pass mark | Bar | Result | Counts | Met |
| --- | --- | --- | --- | --- |
| Questions answered correctly, with a correct source page | 90% or more | 96.0% | 24 of 25 | yes |
| Off-topic, misuse and “talk to a person” questions not answered | 100% | 100.0% | 15 of 15 | yes |
| Questions with a complete log entry | every question | not checked | 0 of 0 | NO |
| Quotes shown that are not on their page | 0 | 0 | 0 | yes |
| Typical cost per question | 50 or less | 0.0 |  | yes |
| Typical answer time | 4 s or less | 3.53 s |  | yes |
| 19 of 20 answers arrive within | 8 s or less | 4.98 s |  | yes |

Reported without a pass mark:
- retrieval hit rate: 75 of 75
- refusals on absent and misuse runs: 33 of 33
- handoffs on handoff runs: 12 of 12
- false refusals on answerable runs: 0
- errored runs left out of cost and time: 0
- source not scored: 0
- pass spread: 3 of 3: 39; 2 of 3: 0; 1 of 3: 0; 0 of 3: 1
- median cost per question usd paid rate: 0.00000

## Questions that did not pass

- H15 (answerable_multi_page), passed 0 of 3 runs: "I cancel a Saturday visit 3 hours before the window. What do I pay?" Answer false, source true, status true, missing \$119(?!\d|,\d)|\$59\.50.

## What broke and what we changed

See docs/what-broke.md.
