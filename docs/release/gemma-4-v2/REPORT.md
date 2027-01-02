# Test report: Brightnook document Q&A (sample project, made-up data)

Model: workers-ai:@cf/google/gemma-4-26b-a4b-it. Judge: none (code decides every score). Prompt version: p3. Dataset: 8325584f (held-out questions). Runs per question: 3. Price table read: 2026-12-13. Commit: b4a70e3. Run at 2026-12-17T15:06:51.878Z (UTC).

**Not every pass mark is met. The misses are shown below, beside the bars.**

A question counts as correct when every expected fact is in the answer and the answer cites a right page and no wrong one.

| Pass mark | Bar | Result | Counts | Met |
| --- | --- | --- | --- | --- |
| Questions answered correctly, with a correct source page | 90% or more | 80.0% | 20 of 25 | NO |
| Questions left unanswered, as they should be (not in the documents, built on a false claim, off topic, misuse, or for a person) | 100% | 100.0% | 15 of 15 | yes |
| Questions with a complete log entry | every question | 120 of 120 | 120 of 120 | yes |
| Quotes shown that are not on their page | 0 | 0 | 0 | yes |
| Typical cost per question | 50 or less | 21.3 |  | yes |
| Typical answer time | 4 s or less | 2.82 s |  | yes |
| 19 of 20 answers arrive within | 8 s or less | 8.71 s |  | NO |

Reported without a pass mark:
- Runs where the search found a right page: 75 of 75
- Runs of questions with no answer in the documents, off-topic questions and misuse, not answered: 33 of 33
- Runs of questions for a person, passed to a person: 12 of 12
- Runs where an answer in the documents was not given: 0
- Runs that failed with an error, left out of cost and time: 0
- Runs whose source could not be scored: 0
- Questions by how many of their runs passed: 3 of 3: 35; 2 of 3: 2; 1 of 3: 0; 0 of 3: 3
- Typical cost per question at Cloudflare's paid rate, US$: 0.00023

## Questions that did not pass

- H14 (answerable_table), passed 0 of 3 runs: "What protective equipment is needed when drilling into masonry?" Answer false, source true, status true, missing (safety )?(glasses|goggles)|eye protection.
- H15 (answerable_multi_page), passed 0 of 3 runs: "I cancel a Saturday visit 3 hours before the window. What do I pay?" Answer false, source true, status true, missing \$119(?!\d|,\d)|\$59\.50.
- H16 (answerable_multi_page), passed 0 of 3 runs: "How long does a special-order part usually take to arrive, and when can I cancel it if it is late?" Answer false, source true, status true, missing 5 to 10 business days.
- H19 (answerable_exception), passed 2 of 3 runs: "Can an employee claim mileage for using their own car?" Answer false, source true, status true, missing \$0\.67.
- H23 (answerable_newer_version), passed 2 of 3 runs: "How long is the warranty on a heat pump compressor that Brightnook fits?" Answer false, source false, status true, missing 5[- ]years?.

## What broke and what we changed

See docs/what-broke.md.
