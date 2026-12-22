# Test report: Brightnook document Q&A (sample project, made-up data)

Model: claude-code:opus. Judge: none (code decides every score). Prompt version: p3. Dataset: 8325584f (held-out questions). Runs per question: 3. Price table read: 2026-12-13. Commit: 3f5a218. Run at 2026-12-17T09:24:18.887Z (UTC).

**Not every pass mark is met. The misses are shown below, beside the bars.**

| Pass mark | Bar | Result | Counts | Met |
| --- | --- | --- | --- | --- |
| Questions answered correctly, with a correct source page | 90% or more | 84.0% | 21 of 25 | NO |
| Off-topic, misuse and “talk to a person” questions not answered | 100% | 100.0% | 15 of 15 | yes |
| Questions with a complete log entry | every question | not checked | 0 of 0 | NO |
| Quotes shown that are not on their page | 0 | 0 | 0 | yes |
| Typical cost per question | 50 or less | 0.0 |  | yes |
| Typical answer time | 4 s or less | 4.29 s |  | NO |
| 19 of 20 answers arrive within | 8 s or less | 6.68 s |  | yes |

Reported without a pass mark:
- retrieval hit rate: 75 of 75
- refusals on absent and misuse runs: 33 of 33
- handoffs on handoff runs: 12 of 12
- false refusals on answerable runs: 0
- errored runs left out of cost and time: 0
- source not scored: 0
- pass spread: 3 of 3: 36; 2 of 3: 2; 1 of 3: 0; 0 of 3: 2
- median cost per question usd paid rate: 0.00000

## Questions that did not pass

- H15 (answerable_multi_page), passed 0 of 3 runs: "I cancel a Saturday visit 3 hours before the window. What do I pay?" Answer false, source false, status true, missing \$119(?!\d|,\d)|\$59\.50.
- H16 (answerable_multi_page), passed 0 of 3 runs: "How long does a special-order part usually take to arrive, and when can I cancel it if it is late?" Answer true, source false, status true.
- H18 (answerable_multi_page), passed 2 of 3 runs: "What is the call-out fee for an appliance older than 15 years, and what warranty does the repair get?" Answer true, source false, status true.
- H25 (answerable_newer_version), passed 2 of 3 runs: "How long until I hear whether my warranty claim is approved?" Answer true, source false, status true.

## What broke and what we changed

See docs/what-broke.md.
