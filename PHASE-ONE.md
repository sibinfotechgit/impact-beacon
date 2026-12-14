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

Use a staging database, a random `SESSION_SECRET`, `COOKIE_SECURE=true`, and the HTTPS `PORTAL_ORIGIN`. Configure the contact address, SMTP settings and sender in `.env.example`. Sign-in codes are sent immediately. Run `npm.cmd run mail:send` from the staging environment to dispatch supported queued messages. Review the queue and sender domain configuration before running it. There is no scheduled worker installed by this repository.

Pre-fill extracts readable text from PDF and DOCX uploads and proposes a summary and available introductory details. Staff can review it in the registry. Scanned PDFs need OCR outside this flow. Sample client files are needed to validate extraction.
