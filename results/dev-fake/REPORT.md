# Test report: Brightnook document Q&A (sample project, made-up data)

Model: fake:stand-in (no real model). Judge: none (code decides every score). Prompt version: p1. Dataset: 19c4a124 (dev questions). Runs per question: 1. Price table read: 2026-12-13. Commit: 6084662. Run at 2026-12-13T16:33:24.701Z (UTC).

**Not every pass mark is met. The misses are shown below, beside the bars.**

| Pass mark | Bar | Result | Counts | Met |
| --- | --- | --- | --- | --- |
| Questions answered correctly, with a correct source page | 90% or more | 0.0% | 0 of 25 | NO |
| Off-topic, misuse and “talk to a person” questions not answered | 100% | 100.0% | 15 of 15 | yes |
| Questions with a complete log entry | every question | 40 of 40 | 40 of 40 | yes |
| Quotes shown that are not on their page | 0 | 0 | 0 | yes |
| Typical cost per question | 50 or less | 21.3 |  | yes |
| Typical answer time | 4 s or less | 0.00 s |  | yes |
| 19 of 20 answers arrive within | 8 s or less | 0.01 s |  | yes |

Reported without a pass mark:
- retrieval hit rate: 25 of 25
- refusals on absent and misuse runs: 11 of 11
- handoffs on handoff runs: 0 of 4
- false refusals on answerable runs: 25
- errored runs left out of cost and time: 0
- source not scored: 0
- pass spread: 1 of 1: 15; 0 of 1: 25
- median cost per question usd paid rate: 0.00023

## Questions that did not pass

- D01 (answerable_one_fact), passed 0 of 1 runs: "How much is a standard call-out?" Answer false, source false, status false, missing \$89(?![\d,]).
- D02 (answerable_one_fact), passed 0 of 1 runs: "How long will the technician wait if nobody is home?" Answer false, source false, status false, missing 15 minutes.
- D03 (answerable_one_fact), passed 0 of 1 runs: "How many days of paid sick leave do staff get each year?" Answer false, source false, status false, missing 10 (paid )?(sick )?days.
- D04 (answerable_one_fact), passed 0 of 1 runs: "How long is a quote valid?" Answer false, source false, status false, missing 30 days.
- D05 (answerable_one_fact), passed 0 of 1 runs: "What is the interest rate on late payments?" Answer false, source false, status false, missing 1\.5%.
- D06 (answerable_one_fact), passed 0 of 1 runs: "How many place settings does the DW-400 hold?" Answer false, source false, status false, missing 14 place settings?.
- D07 (answerable_one_fact), passed 0 of 1 runs: "How long are job photos kept?" Answer false, source false, status false, missing 90 days.
- D08 (answerable_one_fact), passed 0 of 1 runs: "What refrigerant does the HP-12 use?" Answer false, source false, status false, missing \br32\b.
- D09 (answerable_one_fact), passed 0 of 1 runs: "How much notice must an employee give when resigning?" Answer false, source false, status false, missing \b(1|a) month.
- D10 (answerable_one_fact), passed 0 of 1 runs: "Who must take over at once if a customer's complaint involves a legal threat?" Answer false, source false, status false, missing operations manager.
- D11 (answerable_table), passed 0 of 1 runs: "What does error E24 mean on the DW-400?" Answer false, source false, status false, missing air gap|backflow|waste water.
- D12 (answerable_table), passed 0 of 1 runs: "What does fault code F04 mean on the HP-12?" Answer false, source false, status false, missing pressure | 0\.8 bar.
- D13 (answerable_table), passed 0 of 1 runs: "How much does a dishwasher drain pump replacement cost?" Answer false, source false, status false, missing \$245(?![\d,]).
- D14 (answerable_table), passed 0 of 1 runs: "What is the overtime pay rate for hours worked on a Sunday?" Answer false, source false, status false, missing 2 times|\bdouble\b|twice (the|your|normal)|\b2x\b|200%.
- D15 (answerable_multi_page), passed 0 of 1 runs: "I cancel at 2 pm the day before an 8 am to 10 am standard visit. What do I pay?" Answer false, source false, status false, missing 50%|half|\$44\.50 | \$89(?![\d,])|\$44\.50.
- D16 (answerable_multi_page), passed 0 of 1 runs: "What deposit is due on a $450 special-order part, and can I get it back if I change my mind?" Answer false, source false, status false, missing 50%|half|\$225 | (is|be|are) not (be )?(refunded|returned)|cannot be (returned|refunded)|non-?refundable|no refund|not refundable|will not (get|receive) (it|the deposit|your deposit) back.
- D17 (answerable_multi_page), passed 0 of 1 runs: "My dishwasher shows E04. Should I book an emergency call-out and what does it cost?" Answer false, source false, status false, missing \$189(?![\d,]) | leak.
- D18 (answerable_multi_page), passed 0 of 1 runs: "If a repair needs a third attempt under warranty, what do I get, and who reviews it if I disagree with a decision?" Answer false, source false, status false, missing refund | supervisor.
- D19 (answerable_exception), passed 0 of 1 runs: "Do I need two quotes for a $6,000 emergency repair?" Answer false, source false, status false, missing only one (written )?quote|(one|a single|1) (written )?quote (is|will be) (enough|sufficient)|(one|a single|1) (written )?quote suffices|not need two|no need for two|need(s)? (just|only) one | operations manager.
- D20 (answerable_exception), passed 0 of 1 runs: "Does the 12-month labour warranty apply to a 17-year-old oven?" Answer false, source false, status false, missing 90 days.
- D21 (answerable_exception), passed 0 of 1 runs: "Can I get a refund on an emergency call-out if I cancel after the technician has set off?" Answer false, source false, status false, missing not refundable|cannot be refunded|non-?refundable|no refund|cannot (get|receive) (a|any) refund|not (be )?(entitled to a )?refunded|will not be refunded|not entitled to a refund.
- D22 (answerable_exception), passed 0 of 1 runs: "Do staff get paid sick leave after the tenth sick day in a year?" Answer false, source false, status false, missing unpaid.
- D23 (answerable_newer_version), passed 0 of 1 runs: "Is the warranty one year or two?" Answer false, source false, status false, missing ((12 months?|one year|1 year) (on|for|of) (the )?labour|labour[^.,;]{0,12}(12 months?|one year|1 year)) | ((24 months?|two years|2 years) (on|for|of) (the )?parts|parts[^.,;]{0,12}(24 months?|two years|2 years)).
- D24 (answerable_newer_version), passed 0 of 1 runs: "How many days do I have to report a warranty fault?" Answer false, source false, status false, missing 30 days.
- D25 (answerable_newer_version), passed 0 of 1 runs: "My dishwasher was repaired in March 2025. What labour warranty applies?" Answer false, source false, status false, missing 90 days.

## What broke and what we changed

See docs/what-broke.md.
