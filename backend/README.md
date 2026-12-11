# MySQL Backend Setup

The portal API uses Express and MySQL. Configure a local or hosted MySQL server before starting the API.

## Requirements

- Node.js 20 or newer
- npm

## Install and start

From the project root, install the backend dependencies once and start the API with:

```powershell
npm install --prefix backend
npm run dev
```

Set MySQL connection values in `backend/.env` using `MYSQL_URL` or the `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_DATABASE` fields shown in `.env.example`. The root command reuses an already healthy API on the configured port. If another process owns that port but is not this API, startup reports the conflict and leaves the process untouched. You can also run `npm.cmd run dev` from this `backend` directory. The API listens on port `5000` by default; `PORT` can override it. If you override the port, set `window.YOP_API_BASE_URL` to `http://localhost:<port>` before the frontend API scripts load. Open `http://localhost:5000/api/health`; a healthy response is `{"success":true,"data":{"status":"ok"}}`. Serve the website from an allowed local origin such as `http://localhost:5500` or `http://127.0.0.1:5500`.

The MySQL schema in `db/schema.mysql.sql` is initialized when the API starts. This does not import data from the old ignored SQLite database; preserve that file as a backup and migrate any needed records separately. The API does not seed sample or fallback opportunities.

The public endpoint returns only verified, published listings with a confirmed future closing date or an explicitly confirmed no-fixed-date setting. Existing SQLite accounts and opportunities are not imported automatically; users and administrators must be provisioned in MySQL, and existing password hashes are not imported by the application.

## Deployment

The existing architecture is a static frontend plus a separate Express/MySQL API. Render is the recommended deployment platform because the repository's `render.yaml` provisions both services: the API web service uses `backend/` and the static service runs `npm run build:render`.

Configure `MYSQL_URL` or the five `MYSQL_*` connection values, plus the required SMTP values, as private environment variables on the API service. Set `FRONTEND_ORIGIN` to the exact frontend origin(s), separated by commas. `https://sinawo09.github.io` is allowed by the CORS policy by default.

The static build reads `YOP_API_BASE_URL` and injects it into `dist/js/config.js`. On Render, `render.yaml` obtains the API hostname from the API service. For Vercel, deploy only the static frontend using the root `vercel.json`, set `YOP_API_BASE_URL` to the separate Render API HTTPS base URL, and set `FRONTEND_ORIGIN` on the API service to the Vercel frontend origin. Do not configure Vercel to run `backend/server.js` as a standard Node entrypoint; the backend remains a separate API service.

The frontend deliberately does not fall back to `localhost` on a public origin. Until the API URL is configured in the static build environment, database-backed features cannot work on a deployed frontend.

## First administrator

1. Register a normal account at `http://localhost:5500/account.html`.
2. From this `backend` directory, promote that account using the trusted operator command:

   ```powershell
   npm.cmd run admin:promote -- user@example.com
   ```

For other trusted role assignments (including support team provisioning), use:

```powershell
npm.cmd run role:set -- existing-account@example.com staff named.member@teammember.co.za
```

The optional fourth argument lets the operator assign a reserved `@teammember.co.za` address to an existing account atomically with its staff role; password and sessions are preserved. These are operator-only CLI workflows, not dashboard/API capabilities. `staff` requires an `@teammember.co.za` address. Public registration always creates a youth account and rejects that reserved domain.

## Security and behavior

- Passwords are stored as salted `scrypt` hashes, never as plain text.
- New youth accounts must verify their email before login or protected API access. Staff and admins are not subject to email verification. Verification links are single-use and expire after one hour; only unverified youth can receive replacement links. Existing accounts are grandfathered as verified by the email-verification migration.
- Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and `FRONTEND_URL` in the backend environment to deliver verification emails. Do not commit credentials.
- Access and refresh tokens are random opaque values; MySQL stores only their SHA-256 hashes. Access tokens expire after 15 minutes; rotated refresh tokens expire after 30 days.
- Foreign keys, unique email/application constraints, and owner/role checks are enforced in MySQL and Express.
- Support staff accounts must use an `@teammember.co.za` email address. Public signup rejects that domain. Roles are read-only in the admin dashboard and role mutation requests return HTTP 403 for every authenticated caller. Use the operator CLI above for intentional provisioning.
- Support staff can search/filter requests, assign requests to support staff, set priority and status, add public updates or internal notes, record a resolution, and inspect the audit history. Public updates and the resolution are visible to the request owner; internal notes and request history are staff/admin-only.
- Opportunity workflow actions are authenticated and admin-only. `verification_status` is Draft, Pending verification, Verified, or Rejected; `publication_status` is Private, Published, or Archived. Only verified records that pass link, listing-type, category, deadline, and persisted administrator checklist checks can be published. `deadline_status` distinguishes confirmed dates, dates requiring verification, and no fixed date. The shared `js/opportunity-categories.js` config normalizes supported categories and legacy aliases. Editing any record, including an archived one, returns it to a private Draft; it never republishes automatically. Archived records can be restored as private drafts; permanent deletion is refused while applications or saved references exist.
- `backend/supabase/migrations/` contains no schema, and the application has no Supabase client or project URL/key configuration. Do not put a Supabase service-role key in frontend code.
- Use HTTPS and protect MySQL credentials. The SQLite adapter is available only to the isolated automated test suite; application startup always uses MySQL.

## Manual Opportunity Verification

There is no automated opportunity collector in this project. The official pages checked for this update did not expose a public API or RSS/Atom feed suitable for importing listings. Review each notice manually; do not copy an organisation homepage into a specific-opportunity source/application field unless its official instructions explicitly direct applicants there. Classify ongoing programmes and discovery platforms separately from specific opportunities.

1. Select Specific opportunity, Ongoing programme, or Opportunity platform. For a specific opportunity, open its specific official announcement and confirm the title, organisation, location, closing date or lack of a fixed date, eligibility, qualification, and instructions.
2. Open the direct application destination and confirm it matches the official source. Do not add expired or sign-in-gated listings as active. Never infer a missing destination or deadline.
3. Add the record in `admin/opportunities.html`. Missing URLs and unconfirmed dates can be saved as a private draft and are flagged for administrator review.
4. Choose **Submit for review** to move the private draft to Pending verification.
5. Open **Review opportunity**, complete and save every checklist item, and record any notes. Approval is blocked until required checks are complete.
6. Choose **Approve** to record verification. This records the checked timestamp and keeps the listing private.
7. Choose **Publish** as a separate action to make the verified listing visible to youth. Editing any record clears its verification and returns it to a private Draft.
8. Use **Expire** when a published listing closes early, or let the dated record fall out of public results automatically. Use **Archive** to make a record inactive without deleting saved/application references. Restore archived records to private drafts; permanent deletion is allowed only if no saved/application references exist.

Official pages checked on 22 October 2026:

- [NYDA Opportunities Corner](https://www.nyda.gov.za/Opportunities.html) lists employer notices and links to the NYDA ERP jobs portal. It is a manually maintained directory, not a structured feed; the ERP portal requires sign-in.
- [DPSA Public Service Vacancy Circular](https://www.dpsa.gov.za/newsroom/psvc/) states that circulars are published weekly and links to PDF circulars. No public structured feed was identified in the checked page.
- The NYDA-listed [Vodacom 2027 Early Careers listing](https://vodafone.eightfold.ai/careers/job/563018696893545) resolves to the employer page, which says it is no longer accepting applications and gives a 31 August 2026 closing date.
- The NYDA-listed [SACAA internship listing](https://sacaa.mcidirecthire.com/External/Job?Ref=TEkBhDYErs0qhHgueWeCgt_yRI-cnPLR1MRk1RR6Cpou3ktpvROhSqni_BGkK6j0nLY93QeL7OBvxX6VW-hDeq5AmIloHffHR0zQpbU6v_gVoXOkheEJorgByyCNF1j2ZaJh2CSvGAQuAsKRR7KstQ) resolves to the employer site, which says the job is no longer available.
- The NYDA-listed SAHPRA advert resolves to a PDF, but its text could not be extracted in this check; do not publish it until a person verifies the actual advert and application destination.

No genuine listings were imported during this change. The current public listing count is intentionally zero until an administrator verifies open opportunities.

## Tests

```powershell
npm.cmd test
```

The tests use an isolated in-memory SQLite database and cover migrations, youth-only email verification, staff/admin access without verification, role-update denial through API/profile/database paths, trusted role provisioning, no sample fallback, registration and login, password hashing, refresh rotation, logout, owner-scoped requests, support staff access and request workflow, saved opportunities, application uniqueness, admin-only opportunity management, duplicate-source protection, explicit verification, and expiry.

## API routes

| Method and path | Access | Purpose |
|---|---|---|
| `POST /api/auth/register` | Public | Create an unverified local account and send a verification link |
| `POST /api/auth/login` | Public | Verify credentials and create a session |
| `POST /api/auth/verify-email` | Public with verification token | Verify a new account's email |
| `POST /api/auth/resend-verification` | Public | Resend an email verification link |
| `POST /api/auth/refresh` | Public with refresh token | Rotate session tokens |
| `POST /api/auth/logout` | Signed in | Revoke the current session |
| `GET /api/auth/me` | Signed in | Get the current profile |
| `PATCH /api/auth/me` | Signed in | Update full name or province |
| `GET /api/users` | Admin | List profiles |
| `PATCH /api/users/:id/role` | Signed in | Always returns HTTP 403; roles are operator-provisioned only |
| `GET /api/requests` | Signed in | Staff/admin see all matching requests; youth see only their own |
| `GET /api/requests/mine` | Signed in | List the current user's requests |
| `GET /api/requests/staff` | Staff or admin | List assignable support team members |
| `POST /api/requests` | Signed in | Create a request |
| `PATCH /api/requests/:id` | Owner, while pending | Update a request |
| `DELETE /api/requests/:id` | Owner or admin | Delete a request |
| `PATCH /api/requests/:id/review` | Staff or admin | Update request status |
| `PATCH /api/requests/:id/assignment` | Staff or admin | Assign or unassign a support team member |
| `PATCH /api/requests/:id/priority` | Staff or admin | Set request priority |
| `PATCH /api/requests/:id/resolution` | Staff or admin | Record the resolution shown to the requester |
| `POST /api/requests/:id/updates` | Staff or admin | Add an internal note or public update |
| `GET /api/requests/:id/history` | Staff or admin | View the request audit history |
| `GET /api/opportunities` | Public | List published opportunities |
| `GET /api/opportunities?include_expired=true` | Public | View published listings marked expired or past deadline |
| `GET /api/opportunities?include_all=true` | Admin | List all opportunity records for review |
| `POST /api/opportunities` | Admin | Create a private Draft |
| `POST /api/opportunities/:id/submit` | Admin | Submit a Draft for verification |
| `PATCH /api/opportunities/:id/review` | Admin | Save verification checklist and administrator notes |
| `POST /api/opportunities/:id/verify` | Admin | Approve a pending listing and stamp its checked date |
| `POST /api/opportunities/:id/publish` | Admin | Publish a verified listing separately |
| `POST /api/opportunities/:id/reject` | Admin | Reject a pending listing |
| `PATCH /api/opportunities/:id` | Admin | Edit an active record and return it to Draft |
| `POST /api/opportunities/:id/expire` | Admin | Remove an opportunity from active results |
| `POST /api/opportunities/:id/archive` | Admin | Archive an opportunity without deleting references |
| `POST /api/opportunities/:id/restore` | Admin | Restore an archived opportunity as a private Draft |
| `DELETE /api/opportunities/:id/permanent` | Admin | Permanently delete only if no saved/application records reference it |
| `POST /api/applications` | Signed in | Apply to a published opportunity |
| `GET /api/applications/me` | Signed in | List the current user's applications |
| `PATCH /api/applications/:id` | Owner | Withdraw a submitted application |
| `DELETE /api/applications/:id` | Owner or admin | Delete an application |
| `PATCH /api/applications/:id/review` | Admin | Review an application |
| `GET /api/saved-opportunities` | Signed in | List the current user's saved opportunities |
| `POST /api/saved-opportunities` | Signed in | Save a published opportunity |
| `DELETE /api/saved-opportunities/:id` | Signed in | Remove a saved opportunity |
