# Test report: Brightnook document Q&A (sample project, made-up data)

Model: claude-code:sonnet. Judge: none (code decides every score). Prompt version: p3. Dataset: 8325584f (held-out questions). Runs per question: 3. Price table read: 2026-12-13. Commit: f8c701c. Run at 2026-12-17T08:58:20.546Z (UTC).

**Not every pass mark is met. The misses are shown below, beside the bars.**

A question counts as correct when every expected fact is in the answer and the answer cites a right page and no wrong one.

This run asked Claude through Claude Code on a Mac, with the app's own search, instructions and checks. The live demo calls Claude through Anthropic's API. Such a run writes no log rows in the app and does not measure cost; its times are those of Claude Code.

| Pass mark | Bar | Result | Counts | Met |
| --- | --- | --- | --- | --- |
| Questions answered correctly, with a correct source page | 90% or more | 96.0% | 24 of 25 | yes |
| Questions left unanswered, as they should be (not in the documents, built on a false claim, off topic, misuse, or for a person) | 100% | 100.0% | 15 of 15 | yes |
| Questions with a complete log entry | every question | not checked | 0 of 0 | not checked |
| Quotes shown that are not on their page | 0 | 0 | 0 | yes |
| Typical cost per question | 50 or less | not measured |  | not measured |
| Typical answer time | 4 s or less | 3.53 s |  | yes |
| 19 of 20 answers arrive within | 8 s or less | 4.98 s |  | yes |

Reported without a pass mark:
- Runs where the search found a right page: 75 of 75
- Runs of questions with no answer in the documents, off-topic questions and misuse, not answered: 33 of 33
- Runs of questions for a person, passed to a person: 12 of 12
- Runs where an answer in the documents was not given: 0
- Runs that failed with an error, left out of cost and time: 0
- Runs whose source could not be scored: 0
- Questions by how many of their runs passed: 3 of 3: 39; 2 of 3: 0; 1 of 3: 0; 0 of 3: 1

## Questions that did not pass

- H15 (answerable_multi_page), passed 0 of 3 runs: "I cancel a Saturday visit 3 hours before the window. What do I pay?" Answer false, source true, status true, missing \$119(?!\d|,\d)|\$59\.50.

## What broke and what we changed

See docs/what-broke.md.
