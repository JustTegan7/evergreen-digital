# Client onboarding

Private, account-free intake at `/onboarding/`. Grove is the source of truth. This site only shows the form.

| File | Role |
|---|---|
| `js/onboarding/schema.js` | Every question, as plain data. Bump `SCHEMA_VERSION` when an id, type or option changes |
| `js/onboarding/validate.js` | Pure rules: what shows, what is required, cleaning, review flags, file checks |
| `js/onboarding/fields.js` | Builds the controls |
| `js/onboarding/app.js` | Screens, saving, uploads, review, sending |
| `js/onboarding/sample.js` | Made-up data. Loads only on localhost and `*.vercel.app` |
| `vercel.json` `/onboarding(.*)` | no-store, noindex, no-referrer and a strict content policy |

Tests: `npm test`, and `npm run test:browser` (needs Playwright, see the file header).

## Status
- **PR 1 (this):** the form, shared rules and tests. The live page always says the link isn't active.
- **PR 2:** Grove invites, saved drafts, uploads and submit, plus the Evergreen server routes.
- **PR 3:** the review screen in Grove, missing-items list, notifications and the workflow gate.

## What PR 2 plugs in
`openStore()` in `app.js` returns a store with:

| Call | Returns |
|---|---|
| `open()` | `{ ctx, draft }`. `draft` is null or `{ answers, files, step, field, reached, revision }` |
| `save({ schemaVersion, revision, answers, step, reached, field })` | `{ revision }` |
| `upload(file, category, onProgress)` | `{ id }`, only after the bytes are checked and stored |
| `updateFile(id, { kind })`, `removeFile(id)` | nothing |
| `submit({ schemaVersion, revision, answers, files })` | `{ reference }`, only after everything is stored |

`ctx` is `{ business, hasDemo, scope, plan: { status, tier, addOns }, projectContact: { name, email }, prefill }`. `scope` lists agreed features using the `FEATURES` values.

Rules for the server:
- Run `cleanAnswers()` and `validate()` again on every save and submit. Never trust the browser's result.
- Work out the workspace and business from the invite, never from anything the browser sends.
- `openStore()` already removes the invite from the address before anything else runs. Read it there.
- A stale `revision` must be refused. The form does not have a "changed in another window" message yet, so add it with the server.
- File limits mirror Grove's `packages/core/src/files.ts`. Grove also has to check the real file contents.

## Before a real client gets a link
- PR 2 and PR 3 merged and a pilot run with made-up data.
- Privacy policy updated for onboarding, storage and retention, with a business and legal review.
- Tested on a real iPhone and Android phone, and with a screen reader.
- The "10 to 15 minutes" promise checked against the pilot.
