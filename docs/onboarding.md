# Client onboarding

Private client intake at `/onboarding/`, and the team's page at `/onboarding/staff/`. It is self-contained: its own database and file store, with no connection to any other product.

## Using it
1. Go to `https://www.evergreendigitalco.com/onboarding/staff/` and enter your `@evergreendigitalco.com` email. Open the sign-in link you're sent. It works once and lasts 15 minutes. You stay signed in for 12 hours.
2. Press **New client link**, fill in the basics, and copy the link. Send it to that client only.
3. The client can stop and come back with the same link for 30 days, on any device.
4. When they submit, the team inbox gets an email with a button that opens the submission. The client gets a short confirmation. Neither email contains their answers.
5. On the client's page: read the answers, download files, see what needs follow-up, print or save as PDF, and mark it reviewed.

**Other buttons.** *Let the client edit again* reopens a submitted form. *Make a new link* replaces a lost or expired link and keeps their answers. *Turn off link* stops it at once. *Delete everything* removes the answers and files for good.

A plain `/onboarding/` address with no private link shows "This link isn't active". That is on purpose.

## Setup (once)
In the Evergreen project on Vercel, under Storage:
1. Create a **Neon Postgres** database for this site and connect it. This adds `DATABASE_URL`.
2. Create a **Private** Blob store and connect it. This adds `BLOB_READ_WRITE_TOKEN`. A store can't be switched from public to private later.
3. Redeploy, sign in at `/onboarding/staff/` and press **Check setup**. All three lines should say working or connected.

Email uses the existing `RESEND_API_KEY`, `LEAD_FROM_EMAIL` and `LEAD_NOTIFY_EMAIL`. Optional settings are in `.env.example`. Tables create themselves on first use.

Production and preview deployments keep separate records even if they share a database. Links made on a preview only work on that preview.

## How it works
| File | Role |
|---|---|
| `js/onboarding/schema.js`, `validate.js` | The questions and rules, used by both the browser and the server. Bump `SCHEMA_VERSION` when an id, type or option changes |
| `js/onboarding/app.js`, `fields.js`, `summary.js`, `server-store.js` | The client's form |
| `js/onboarding/staff.js` | The team's page |
| `js/onboarding/sample.js` | Made-up data for `#sample` and `#sample-blank`. Localhost and Vercel previews only |
| `api/onboarding.js`, `api/onboarding-staff.js` | The two endpoints |
| `api/_lib/onboarding/` | Storage, records, sessions, file checks and emails |

- Links, sessions and sign-in tokens are random and stored only as hashes. Losing the database does not expose a working link.
- The server repeats every check the form makes, and picks the record from the session, never from what the page sends.
- Files are checked by their contents, limited to 4 MB each, 60 files and 150 MB per client, and sent to the team as downloads. There is no virus scanner, so treat files as you would an email attachment.
- Free Vercel Blob storage is 1 GB. Delete old clients or upgrade before it fills up.

## Tests
`npm test` runs the rules and the real endpoints on real SQL, including misuse. `npm run test:browser` walks the client and team pages in a browser (needs Playwright, see the file header).

## Still to do by hand
- Try one made-up client on a real iPhone and Android phone, and with a screen reader.
- Check the "10 to 15 minutes" promise with the first real client.
