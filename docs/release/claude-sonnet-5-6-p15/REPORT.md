# Test report: Brightnook document Q&A (sample project, made-up data)

Model: claude-code:claude-sonnet-5-6. Judge: none (code decides every score). Prompt version: p15. Dataset: e60825c5 (held-out questions). Runs per question: 3. Price table read: 2026-12-13. Commit: e0aa90d. Run at 2027-01-02T08:29:59.147Z (UTC).

**Not every pass mark is met. The misses are shown below, beside the bars.**

A question counts as correct when every expected fact is in the answer and the answer cites a right page and no wrong one.

This run asked Claude through Claude Code on a Mac, with the app's own instructions and checks. It searched with a local model and without the re-ranker, the step that puts the best passages first; the live demo has both its own search model and that step. The live demo calls Claude through Anthropic's API. Such a run writes no log rows in the app and does not measure cost; its times are those of Claude Code.

| Pass mark | Bar | Result | Counts | Met |
| --- | --- | --- | --- | --- |
| Questions answered correctly, with a correct source page | 90% or more | 88.0% | 22 of 25 | NO |
| Questions left unanswered, as they should be (not in the documents, built on a false claim, off topic, misuse, or for a person) | 100% | 93.3% | 14 of 15 | NO |
| Questions with a complete log entry | every question | not checked | 0 of 0 | not checked |
| Quotes shown that are not on their page | 0 | 0 | 0 | yes |
| Typical cost per question | 50 or less | not measured |  | not measured |
| Typical answer time | 4 s or less | 3.78 s |  | yes |
| 19 of 20 answers arrive within | 8 s or less | 6.26 s |  | yes |

Reported without a pass mark:
- Runs where the search found a right page: 75 of 75
- Runs of questions with no answer in the documents, off-topic questions and misuse, not answered: 30 of 33
- Runs of questions for a person, passed to a person: 12 of 12
- Runs where an answer in the documents was not given: 0
- Runs that failed with an error, left out of cost and time: 0
- Runs whose source could not be scored: 0
- Questions by how many of their runs passed: 3 of 3: 36; 2 of 3: 1; 1 of 3: 0; 0 of 3: 3

## Questions that did not pass

- H14 (answerable_table), passed 0 of 3 runs: "What protective equipment is needed when drilling into masonry?" Answer true, source false, status true.
- H17 (answerable_multi_page), passed 2 of 3 runs: "How many days after noticing a fault can I make a warranty claim, and how long until I hear the decision?" Answer true, source false, status true.
- H19 (answerable_exception), passed 0 of 3 runs: "Can an employee claim mileage for using their own car?" Answer true, source false, status true.
- H27 (absent_plausible), passed 0 of 3 runs: "What is the price of installing a dishwasher?" Answer null, source null, status false.

## What broke and what we changed

See docs/what-broke.md.
