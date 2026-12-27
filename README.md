# we good?

A private space to reflect on everyday life and what matters to you.

The questionnaire runs in the browser. Refreshing or closing clears the session.
Visitors can download their PDF without sharing anything. An unchecked option
before the first question lets testers opt into saving answers as they go and
sending their PDF when they finish. They can stop future sharing during the
questionnaire. Answers already saved remain available to the owner. Visitors
who start privately can still choose to send a report at the end. The separate
note to self stays in the browser.

Run `npm ci`, `npm test`, and `npm run build`. The build copies public assets
to `dist/`. Netlify deploys the report and progress endpoints as functions. The
MVP sends a `noindex` header to discourage search indexing.

## Owner access to reports

With your Netlify project selected, open Blobs and look for `wegood-reports`.
Each reference identifies a ZIP with `answers.json` and `WeGood_Report.pdf`.
For opted-in sessions, `wegood-progress` contains the latest saved answers under
the same reference as a JSON file, including for people who left before finishing.
The site has no public report-reading route. You can also retrieve a bundle from
an authenticated Netlify CLI linked to this project:

```text
netlify blobs:list wegood-reports
netlify blobs:get wegood-reports <reference>.zip --output <reference>.zip
netlify blobs:list wegood-progress
```

Open attachments only from testers you trust. Keep any downloaded reports
private and delete reports you no longer need from the Netlify project. Reports
are retained until deleted.
