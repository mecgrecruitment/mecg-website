# T3 Astra · company review contract

Read only selected public company passages. Use a new private astra.psv file. Each decision has eight fields on a single line separated by pipes. No header unless prefixed by #. Blank fields are allowed. Never invent an identity, event, demand, achieved result or email. The evidence establishes what a publisher said.

1. Use the exact input domain and zero-based page index. Identify the organization, operating unit, product, date, and whether the news is an announcement, forecast or completed event.
2. Copy a contiguous passage of 20 characters to 25 words from that page. Keep the source language and punctuation. Record the publication date as YYYY-MM-DD only if unambiguous. Leave it blank for background. Check for contradictory or newer sources, attribution problems, redirects, subsidiaries, stale figures and excluded industries. When unresolved use a dash as the index and put the reason in the caution field.
3. Write one short fact a human can check against that passage. Put ambiguity, assumptions and any competing evidence into the caution. Assign no cause, result or operational need without evidence.
4. Propose one bounded semester deliverable and the relevant function only when justified. Use a potential project as a question for discovery, never as a claim that the company has a problem. Keep named individuals and contact details out. Record any newly discovered related domains separately. Ask a person to assess relevance and authority before contact research.

Field order is domain | page index | exact passage | publication date | fact | caution | project hypothesis | function. Omit spaces around delimiters. No target email text is generated. Do not treat a quote match, a model assessment or a source confirmation as permission to send.

## Private supplements

The original eight fields above remain unchanged. The optional assessments file used with `--assessments` contains those eight fields followed by the service and evidence type. Service is Product, Data, Automation, Operations or Strategy. Type is Announcement, Publication, Background or Hold. A hold uses a dash for the page and leaves only the domain and caution populated before the type. Never overwrite an earlier restriction. Dated claims need an actual publication date and an exact quote.

Use UTF-8, one row per domain and no header for these additional files.

- `discovery.psv` contains the domain and one question ending in a question mark.
- `outside.psv` contains the domain, page index, short passage, service, team, project, question and reason. An unsupported project stays empty. A screen cannot create a qualified opportunity.
- `flags.psv` contains the domain, original next step, page index, evidence digest, warning category and specific note. A changed digest requires a new check.

The other inputs, checks and regeneration steps are in [PRIVATE-REVIEW.md](PRIVATE-REVIEW.md). Keep public facts separate from hypotheses and board judgments. Never enter contacts, email text or outcomes in these notes.
