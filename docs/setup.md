# Setup

## Prerequisites

| Tool | Version | Why |
|---|---|---|
| Node.js | 20.11 or later | Required by `node-pg-migrate` |
| PostgreSQL | 16 or later | Uses `gen_random_uuid()` |
| pgAdmin (optional) | any | Visual database tool |
| Gemini API key | | From Google AI Studio |

## 1. Create the database

In pgAdmin, right-click **Databases**, then **Create**, then **Database**, and name it `project_x`. Or in `psql`:

```sql
CREATE DATABASE project_x;
```

Note the port. A second PostgreSQL install on the same machine usually takes `5433` instead of `5432`.

## 2. Install the backend

```bash
cd Backend
npm install
```

## 3. Configure environment variables

Copy `Backend/.env.example` to `Backend/.env` and fill it in:

```
DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/project_x
PORT=3000
GEMINI_API_KEY=your_key
GEMINI_MODEL=model_name_from_google
```

- Change the port in `DATABASE_URL` if your PostgreSQL does not use `5432`.
- If the password contains special characters such as `@` or `#`, URL-encode them.
- Pick a current Flash-class model from Google's models page. Model names change, so it is a setting and not hard-coded.
- Never commit `.env`. It is listed in `.gitignore`.

## 4. Create the tables

```bash
npm run migrate:up
```

This runs every file in `Backend/migrations/` in timestamp order. Other useful commands:

| Command | Effect |
|---|---|
| `npm run migrate:create <name>` | Create a new empty SQL migration |
| `npm run migrate:down` | Undo the most recent migration |

Never edit a migration that has already run. Create a new one instead.

## 5. Start the server

```bash
npm run dev
```

Check `http://localhost:3000/health/db`. It should return `{"ok":true,"time":"..."}`.

## 6. Try the pipeline

Use a fake form image. On Windows PowerShell, write `curl.exe`, because plain `curl` is a different command.

```powershell
# 1. Upload. Note the submission_id in the reply.
curl.exe -F "file=@test-data/form1.jpg" -F "source_channel=scan" http://localhost:3000/api/documents

# 2. Extract. Takes about 20 to 45 seconds.
curl.exe -X POST http://localhost:3000/api/submissions/SUBMISSION_ID/extract

# 3. Read the result
curl.exe http://localhost:3000/api/submissions/SUBMISSION_ID
```

Open `http://localhost:3000/api/submissions/SUBMISSION_ID/file` in a browser to see the stored scan.

## 7. Run the extraction accuracy test (no database needed)

```bash
node scripts/test-extract.js test-data/form1.jpg test-data/form1.answers.json
```

See [extraction-testing.md](extraction-testing.md) for the answers file format.

## 8. Frontend

Start the backend in a separate terminal first, then:

```bash
cd Frontend/my-react-app
npm install
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`). The Vite development server proxies `/api` requests to `http://localhost:3000`, so CORS is not needed for this local setup.

The current frontend includes a submissions page (upload, filter, paginate and start extraction) and a review page (view the scan, correct or confirm extracted fields, and approve). The dashboard and export are not implemented yet.

## Git-ignored folders

| Folder | Contents |
|---|---|
| `Backend/uploads/` | Stored scans |
| `Backend/test-data/` | Test forms and answer files |
| `Backend/.env` | Secrets |

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| `DATABASE_URL is missing` on start | `.env` missing or in the wrong folder. It belongs in `Backend/`. |
| Connection refused | PostgreSQL service is stopped, or the port in `DATABASE_URL` is wrong |
| `relation ... does not exist` | `npm run migrate:up` has not been run, or a migration is out of timestamp order |
| `409 Duplicate file` on upload | The same file (by SHA-256) was uploaded before |
| `409 Submission is already ...` on extract | Extraction already ran. Only `uploaded` and `failed` submissions can be extracted. |
| `502 Extraction failed` | Gemini error, often a temporary 503 or a bad key. Check `failure_reason` in `claim_submissions`, fix the cause, run extract again. |
| Submission stuck in `processing` | The server stopped mid-extraction. Reset it: `UPDATE claim_submissions SET status = 'failed' WHERE id = '...';` |
