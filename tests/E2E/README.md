# Talent Pool end-to-end tests (Playwright)

Browser tests that run the real React app against the real API and a real SQL Server database. They sign in as an admin, a recruiter and a vendor, and click through every major screen.

## What you need

- **.NET 10 SDK** and **Node 20+**
- **SQL Server** reachable from your machine, for example the local Docker container:
  `docker start sql_server_container`
- **Azurite** (Azure Blob Storage emulator), used for resume uploads:
  `docker start azurite`. To create the container the first time, see "Local development" in `docs/DEPLOYMENT-AZURE.md`. Set `E2E_RESUME_STORAGE` to use a different storage account.
- **Connection details**, found in this order:
  1. the `E2E_SQL_CONNECTION` environment variable, e.g.
     `Server=localhost,1433;User Id=sa;Password=…;TrustServerCertificate=True`;
  2. otherwise, the API's user-secrets (`ConnectionStrings:DefaultConnection`).

  Either way, the suite only ever uses its own database, **`TalentPoolE2E`**, which it **drops and recreates on every run**. Your `TalRekrut` data is never touched.

## Run

```bash
cd tests/E2E
npm install
npx playwright install chromium   # first time only

npm test                # headless, all specs (~35 s)
npm run test:headed     # watch the browser
npm run test:ui         # Playwright UI mode: pick tests, time-travel through steps
npm run report          # open the HTML report from the last run
npx playwright test specs/workflow.spec.ts        # one file
npx playwright test -g "exports only the selected" # one test by name
```

`E2E_SKIP_DB_RESET=1 npm test` reuses the existing E2E database, which is faster when iterating on one spec.

## How a run works

1. **Global setup** (`global-setup.ts`):
   - drops `TalentPoolE2E`;
   - applies the EF Core migrations (`dotnet ef database update`);
   - seeds the three roles and the first admin with SQL. This mirrors `DatabaseInitializer`, which is disabled in `Program.cs`.
2. **Web servers** (`playwright.config.ts`):
   - The API runs on **:5288**. Its database, JWT key and CORS origin are set through environment variables, so your user-secrets database and key aren't used.
   - Vite runs on **:5274**, calling that API.
   - Your dev servers on :5101 and :5173 are left alone. If the suite's servers are already running, they're reused locally.
3. **Seed step** (`specs/seed.setup.ts`): creates the shared companies, recruiter, vendor and skills through the API.
4. **Specs** run in parallel. Each one creates the jobs and candidates it needs, with unique names, through the API (`support/api.ts`), then tests the UI.

Signing in through the form is tested in `auth.spec.ts`. Every other test puts an API token in `sessionStorage` before the app loads (`support/fixtures.ts → signIn`), which is much faster.

| Account | Email | Password |
|---|---|---|
| Admin | admin@e2e.test | E2e-Admin-Pass-1 |
| Recruiter | recruiter@e2e.test | E2e-Recruiter-Pass-1 |
| Vendor (Vendorlink Pvt Ltd) | vendor@e2e.test | E2e-Vendor-Pass-1 |

These exist only in the throwaway E2E database.

## Scenarios covered (73 tests)

| Spec | What it checks |
|---|---|
| `auth` | Redirect to sign-in; form validation; wrong password; return to the requested page; sign out; deactivated users blocked |
| `access` | Navigation and route guards per role (admin, recruiter, vendor); unknown routes |
| `users` | Invite a recruiter (then sign in as them); validation; vendor requires a company; Vendor clears staff roles; edit; reset password; deactivate and reactivate; role filter |
| `companies` | Create with all fields; validation; edit; search and delete; can't delete a company with active jobs |
| `skills` | Bulk add; already-existing notice; rename; recruiters can add |
| `jobs` | Create with 3 named rounds and skills (combobox); Draft → Open; validation, including duplicate round names; quick-add rounds; edit; assign and remove a recruiter; candidate count in the list; status filter; recruiter visibility and read-only view |
| `candidates` | Add with every field and submit to a job; DOB optional; validation (age, LinkedIn); duplicate warning and link; edit; submit an existing candidate; search and stage filter; admin delete; recruiters can't delete |
| `workflow` | Full journey: screen → round 1 (schedule, reschedule, clear) → round 2 → Selected → joining date → Joined, with timeline; not shortlisted with reasons; rejection requires a reason; did not join; pipeline stage filter; admin removes from job; closed job shown on the candidate's card |
| `export` | Downloads and opens the real `.xlsx`: export all; selected only; select all and clear; stage filter; profile-created date range; reversed range blocked |
| `vendor` | Only their company's published jobs; no access to other jobs; redacted pipeline (no employer, no profile links, no export, selection or removal); can shortlist; no candidate profiles |
| `resume` | Upload a 180 KB PDF while adding a candidate, then download it and compare bytes; replace with Word, then remove with undo; files over 1 MB and wrong types refused in the browser; disguised file refused by the API |
| `dashboard-account` | Staff stat cards, outcomes and recruiter activity; vendor dashboard; change password; mismatch and wrong-current-password errors |

## Known issues found by this suite

1. **Excel file name across origins.** The API's CORS policy doesn't expose `Content-Disposition`, so a frontend on a different origin downloads `job-<id>-candidates.xlsx` instead of `JOB-2026-0001-candidates-<date>.xlsx`.
   - Same-origin hosting, such as the Azure `/app` setup, is unaffected.
   - Test: `export.spec.ts › names the file after the job code and date`, marked `test.fail`.
   - Fix: add `.WithExposedHeaders("Content-Disposition")` to the `Frontend` CORS policy, then remove the annotation.
2. **Job code race.** Job codes are "highest number + 1", read and written in two steps. Two jobs created at the same moment get the same code, and the second request fails with `409 A job with this generated code already exists`.
   - The test data helper retries on that error (`support/api.ts → createJobWithRetry`).
   - The real fix is in `JobService`, for example a database sequence or retrying inside the service.

## Troubleshooting

- **"No SQL Server connection found"**: set `E2E_SQL_CONNECTION`, or check `dotnet user-secrets list --project Src/Presentation/API`.
- **Port 5288 or 5274 in use**: set `E2E_API_PORT` or `E2E_WEB_PORT`.
- **A test fails**: `npm run report` shows the screenshot, video and a full trace for each failure.
