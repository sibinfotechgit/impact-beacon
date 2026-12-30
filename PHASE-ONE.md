# Impact Beacon Phase 1

Run `npm.cmd run db:migrate-phase-one` after the original database initializer, then `npm.cmd run dev`. The migration adds Phase 1 tables and copies selected profile basics. Existing RFP records remain in their original tables. Keep `ENABLE_LEGACY_RFP=false` on Phase 1 environments.

## Local acceptance checks

For a dedicated test database, supply a unique `IMPACT_BEACON_TEST_PASSWORD` (at least 12 characters) in the shell before running `npm.cmd run db:seed-test`. The smoke script reads the same variable for the test admin sign-in. Omit it during normal schema initialization to skip creating demo accounts.

Use the existing seeded staff credentials. Set `PORTAL_TEST_INBOX=true` and leave `SMTP_HOST` unset on a dedicated test environment. Use a Catalyst test address and read the most recent `phase_one_test` notification for that address in the restricted database console. Test codes expire after ten minutes. Disable this mode for deployment.

- Staff creates a category and schedules an update. A Catalyst sees it only after publication.
- A Catalyst saves profile sections and fees. Submission requires the mandatory fields and both consent boxes. Staff can approve or request changes.
- A Catalyst saves an expression of interest. Staff shares an opportunity with selected interested Catalysts. The Catalyst responds and staff updates the stage.
- A Catalyst sends feedback and sees the staff reply.
- Staff downloads CSV, PDF or Word and confirms fees are absent from those exports.

## Staging configuration

Connect a **Private Vercel Blob** store to the portal and configure `BLOB_READ_WRITE_TOKEN` for the environments that use it. Apply the Phase 1 database migration before deploying. The app uses short-lived upload tokens and saves private Blob paths in PostgreSQL. Environments that share the database need access to the same private store so both can read its file references.

**Existing files.** Run `node scripts/migrate-portal-files.cjs` to count database files. Once every deployment that shares the database is running the Blob-capable code, run it with `--apply` to move each existing file to Blob. The migration reads back and compares each Blob before removing the original bytes from PostgreSQL. Existing download links keep their IDs.

Use a staging database, a random `SESSION_SECRET`, `COOKIE_SECURE=true`, and the HTTPS `PORTAL_ORIGIN`. Configure the contact address, SMTP settings and sender in `.env.example`. Sign-in codes are sent immediately. Run `npm.cmd run mail:send` from the staging environment to dispatch supported queued messages. Review the queue and sender domain configuration before running it. There is no scheduled worker installed by this repository.

Pre-fill extracts readable text from PDF and DOCX uploads and proposes a summary and available introductory details. Staff can review it in the registry. Scanned PDFs need OCR outside this flow. Sample client files are needed to validate extraction.

## Revised contribution workflows

- Save an Expression of Interest under Case studies or Grow the Circle to open the submission form. Use the repeat submission button for additional entries.
- Staff share proposal documents with an expiry date. Each recipient can download them after confirmation and submit their inputs in the form or as a file.
- Staff share three or four Article / Blog topics with prompts and a scheduling link. A Catalyst confirms a topic and uploads an article, records a booking made through the calendar link, or uploads audio and a transcript. Staff send a final draft for approval before publishing. The portal counts weekdays for the ten-working-day deadline.
- Client call opportunities use an HTTPS scheduling link. The Catalyst records the booked slot in the portal. Automatic calendar callbacks are not configured.
- Staff can edit guidance text and video links from Contributions. Files are stored in PostgreSQL and served as authenticated downloads. Production malware scanning and cloud storage are pending.
- Run the existing mail worker regularly in an environment configured with approved SMTP. It queues expiry reminders and sends supported contribution emails. Set `PORTAL_ORIGIN` to the browser origin for multipart uploads and email links.
