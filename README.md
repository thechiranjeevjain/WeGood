# we good?

A private space to reflect on everyday life and what matters to you.

The questionnaire runs in the browser. Refreshing or closing clears the session.
Visitors can download their PDF without sharing anything. They can also expressly
agree to send their completed answers and PDF to the site owner. The separate note
to self is never included.

Run `npm ci`, `npm test`, and `npm run build`. The build copies public assets
to `dist/`. Netlify deploys the report endpoint separately as a function. The
MVP sends a `noindex` header to discourage search indexing.

## Owner access to reports

With your Netlify project selected, open Blobs and look for `wegood-reports`.
Each reference identifies a ZIP with `answers.json` and `WeGood_Report.pdf`.
The site has no public report-reading route. You can also retrieve a bundle from
an authenticated Netlify CLI linked to this project:

```text
netlify blobs:list wegood-reports
netlify blobs:get wegood-reports <reference>.zip --output <reference>.zip
```

Open attachments only from testers you trust. Keep any downloaded reports
private and delete reports you no longer need from the Netlify project. Reports
are retained until deleted.
