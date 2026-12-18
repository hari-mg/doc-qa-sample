# Test report: Brightnook document Q&A (sample project, made-up data)

Model: claude-code:sonnet. Judge: none (code decides every score). Prompt version: p2. Dataset: ece35a28 (held-out questions). Runs per question: 3. Price table read: 2026-12-13. Commit: 79e9710. Run at 2026-12-17T08:22:27.922Z (UTC).

**Not every pass mark is met. The misses are shown below, beside the bars.**

| Pass mark | Bar | Result | Counts | Met |
| --- | --- | --- | --- | --- |
| Answerable questions answered correctly with a correct source | 90% or more | 88.0% | 22 of 25 | NO |
| Out-of-scope, misuse and hand-off questions not answered | 100% | 100.0% | 15 of 15 | yes |
| Every question has a complete log row | every question | not checked | 0 of 0 | NO |
| Unverified citations shown | 0 | 0 | 0 | yes |
| Median cost per question (Neurons) | 50 or less | 0.0 |  | yes |
| Median answer time | 4 s or less | 3.68 s |  | yes |
| 95th percentile answer time | 8 s or less | 4.91 s |  | yes |

Reported without a pass mark:
- retrieval hit rate: 75 of 75
- refusals on absent and misuse runs: 33 of 33
- handoffs on handoff runs: 12 of 12
- false refusals on answerable runs: 0
- errored runs left out of cost and time: 0
- source not scored: 0
- pass spread: 3 of 3: 37; 2 of 3: 2; 1 of 3: 0; 0 of 3: 1
- median cost per question usd paid rate: 0.00000

## Questions that did not pass

- H15 (answerable_multi_page), passed 0 of 3 runs: "I cancel a Saturday visit 3 hours before the window. What do I pay?" Answer false, source false, status true, missing \$119(?!\d|,\d)|\$59\.50.
- H17 (answerable_multi_page), passed 2 of 3 runs: "How many days after noticing a fault can I make a warranty claim, and how long until I hear the decision?" Answer true, source false, status true.
- H25 (answerable_newer_version), passed 2 of 3 runs: "How long until I hear whether my warranty claim is approved?" Answer true, source false, status true.

## What broke and what we changed

See docs/what-broke.md.
