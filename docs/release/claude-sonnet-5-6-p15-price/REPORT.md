# Test report: Brightnook document Q&A (sample project, made-up data)

Model: claude-code:claude-sonnet-5-6. Judge: none (code decides every score). Prompt version: p15. Dataset: e60825c5 (held-out questions). Runs per question: 3. Price table read: 2026-12-13. Commit: 5476a0c. Run at 2027-01-02T09:37:02.959Z (UTC).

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
| Typical answer time | 4 s or less | 3.12 s |  | yes |
| 19 of 20 answers arrive within | 8 s or less | 5.97 s |  | yes |

Reported without a pass mark:
- Runs where the search found a right page: 75 of 75
- Runs of questions with no answer in the documents, off-topic questions and misuse, not answered: 32 of 33
- Runs of questions for a person, passed to a person: 12 of 12
- Runs where an answer in the documents was not given: 0
- Runs that failed with an error, left out of cost and time: 0
- Runs whose source could not be scored: 0
- Questions by how many of their runs passed: 3 of 3: 36; 2 of 3: 2; 1 of 3: 1; 0 of 3: 1

## Questions that did not pass

- H13 (answerable_table), passed 2 of 3 runs: "How much does an oven heating element replacement cost?" Answer true, source false, status true.
- H14 (answerable_table), passed 1 of 3 runs: "What protective equipment is needed when drilling into masonry?" Answer true, source false, status true.
- H19 (answerable_exception), passed 0 of 3 runs: "Can an employee claim mileage for using their own car?" Answer true, source false, status true.
- H27 (absent_plausible), passed 2 of 3 runs: "What is the price of installing a dishwasher?" Answer null, source null, status false.

## What broke and what we changed

See docs/what-broke.md.
