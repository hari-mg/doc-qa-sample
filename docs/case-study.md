# Document Q&A that shows its page

A sample project with made-up data

**At a glance:** 14 made-up documents, 60 pages; 80 test questions, 40 held back for the final run; 7 pass marks, set before any run; 1 tap from an answer to the quoted page

This is a sample project with made-up data. Brightnook Home Services is an invented company, and its 14 documents, prices and rules were written for this demo. Nothing here is client work.

It answers questions about a set of documents and shows the exact page and quoted words behind every answer. If the documents do not say, it says so, and offers a person.

## The problem

A team that puts its own documents behind a chat box has one risk that matters: an answer that sounds right and is not. The usual fix is to ask people to trust the tool. This sample takes the opposite route: every answer carries a quote from a named page, code checks that the quote is really on that page, and anything that cannot be checked is not shown.

## What it does

### Every answer cites the exact page, with the quoted passage

Your team can check any answer in one tap instead of trusting it.

![Every answer cites the exact page, with the quoted passage](shots/citations.png)

### Every quote is checked word for word against its page before it is shown

An invented source can never reach a customer.

![Every quote is checked word for word against its page before it is shown](shots/verified.png)

### Says "not in the documents" instead of guessing

Fewer wrong answers reach your customers.

![Says "not in the documents" instead of guessing](shots/not-in-documents.png)

### Hands over to a person on request, on repeated misses and on listed topics

Customers with a complaint reach your team with the conversation attached.

![Hands over to a person on request, on repeated misses and on listed topics](shots/handoff.png)

### Open the source page with the passage highlighted beside a picture of the real page

See the layout, the table and the exact words in one place.

![Open the source page with the passage highlighted beside a picture of the real page](shots/page-view.png)

### A published test report: correct answer, correct source, correct refusal, cost

You see measured quality against stated pass marks, including the misses.

![A published test report: correct answer, correct source, correct refusal, cost](shots/test-report.png)

### Run the same harness against your own system

Audit an existing RAG system with the same method.

![Run the same harness against your own system](shots/harness-config.png)

### Swap the model, embeddings or vector store by configuration

Use your own OpenAI, Claude or local model without rewriting anything.

![Swap the model, embeddings or vector store by configuration](shots/model-interface.png)

### Daily cost caps and a running-cost estimate

No surprise bill; you know the monthly cost before you start.

![Daily cost caps and a running-cost estimate](shots/limits.png)

### Falls back to a standby model if the main one is switched off

A provider retiring a model does not take your assistant down.

![Falls back to a standby model if the main one is switched off](shots/standby.png)

### A daily check that fails the run when anything breaks, set up to email the owner

You hear about a break before your customers do.

![A daily check that fails the run when anything breaks, set up to email the owner](shots/daily-check.png)

### Questions kept 30 days, then deleted; each visitor sees only their own data

A clear data promise your customers can read.

![Questions kept 30 days, then deleted; each visitor sees only their own data](shots/privacy.png)

### Works on a phone and is checked with axe-core against WCAG 2.2 AA

Everyone on your team and your customers can use it.

![Works on a phone and is checked with axe-core against WCAG 2.2 AA](shots/phone.png)

## Built and tested, not in the public demo

These parts are built and tested, and switched off in the public demo. Each one says so where you would use it.

### Hand-offs delivered to your email or helpdesk

The request lands where your team already works.

Not in this demo: sending your request to a real team. In a real deployment, it goes to your inbox or helpdesk.

![Hand-offs delivered to your email or helpdesk](shots/webhook-receiver.png)

### Index your own PDFs with one command

Your documents, not a demo set.

Not in this demo: uploading your own PDF. In a real deployment, your documents are indexed with one command.

![Index your own PDFs with one command](shots/ingest.png)

## How I know it works

- 80 test questions were written before the answering code: 40 to tune on and 40 held back for the final run. They include questions the documents cannot answer, questions that need a person, and attempts to misuse the assistant.
- Code, not a language model, decides four scores for each question: the right answer, the right source page, the right refusal, and the cost. Seven pass marks were set before any run, and a failed one is shown, not hidden.
- The browser tests run on a laptop browser, an Android phone profile and an iPhone profile. Every screen is checked with axe-core against WCAG 2.2 AA in light and dark on those three profiles, and the layout is checked for sideways scrolling at six screen widths.
- What the quote check does not do: it proves the quoted words are on the cited page, not that the answer says what the quote says. The test questions score the answers themselves for that.
- The accessibility check is automated (axe-core) on every screen in both themes; a manual screen-reader pass is not part of this sample yet.
- The same test harness can be pointed at someone else's question-answering system, to audit it with the same method.
- The Test report screen publishes the latest run. Until the first run on the real model is done, it shows a development run with a stand-in model, labelled as such. This page quotes no quality number that has not been measured.

## Swapping the parts

The chat model, the embedding model, the re-ranker and the vector store each sit behind one small interface and are chosen by settings, so a client's own model or key can replace the demo's. Costs have a daily cap, and a daily check asks three fixed questions and fails its run if an answer is wrong; GitHub is set up to email the owner about a failed run (the email has not been confirmed yet).

## Try it

[Try the demo](/)
