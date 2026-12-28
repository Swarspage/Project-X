# Architecture

## Overview

The system turns a scanned or photographed handwritten claim form into one reviewed row in a database table. AI does the reading. A person checks the result before anything is saved as final.

## Stack

| Layer | Technology |
|---|---|
| Backend | Node.js, Express 5 |
| Database | PostgreSQL, accessed with `pg`, schema managed by `node-pg-migrate` |
| AI extraction | Google Gemini through `@google/genai` |
| File storage | Local disk now, S3 planned |
| Frontend | React, Vite, Tailwind, React Router |

## Pipeline

```mermaid
flowchart LR
  A[Upload scan or photo] --> B[Check type and size<br>SHA-256 duplicate check]
  B --> C[Store file<br>documents and claim_submissions]
  C --> D[Extract with Gemini<br>6 section calls]
  D --> E[(field_extractions<br>staging with flags)]
  E --> F[Human review<br>scan beside fields]
  F --> G[Correct or confirm<br>audit changes]
  G --> H[Approve]
  H --> I[(insurance_claim_details<br>one row per form)]
  I --> J[Dashboard and export]
```

Built: upload, extraction, review APIs, corrections, approval, and basic React submissions/review pages. Planned: dashboard and export.

## Submission status lifecycle

```mermaid
stateDiagram-v2
  [*] --> uploaded
  uploaded --> processing: extract
  failed --> processing: retry
  processing --> needs_review: all sections saved
  processing --> failed: error
  needs_review --> approved: human approves
```

Moving a submission to `processing` is done with a conditional `UPDATE ... WHERE status IN ('uploaded','failed')`. Only one request can win, so two clicks cannot start two extractions.

## Core design rules

1. **Staging and final data are separate.** AI output goes to `field_extractions`. Only an approved form is copied into `insurance_claim_details`. The dashboard reads only the final table.
2. **Every form is reviewed by a person.** Flags decide what is highlighted, never what is saved. There is no auto-approve.
3. **Raw values are kept.** `raw_value` is what the model returned. A reviewer's edit goes to `corrected_value`. Nothing is overwritten, so changes can be audited.
4. **Each external dependency sits behind one module.** Gemini is used only in `geminiExtractor.js`. File storage is used only in `storageService.js`. Replacing either touches one file.
5. **All-or-nothing writes.** The upload inserts into `documents` and `claim_submissions` in one transaction. Extraction saves all six sections in one transaction.
6. **Approval is explicit.** The approval API refuses submissions that are not `needs_review` or still have unreviewed `unclear` fields. It copies the corrected value when present, otherwise the raw extraction, into the final table in a transaction.

## Backend layers

| Layer | Job | Must not |
|---|---|---|
| Route | Map a URL to a controller and attach middleware | Contain logic |
| Controller | Read the request, call a service, send the response | Run SQL |
| Service | Business rules and SQL | Touch `req` or `res` |
| Storage service | The only code that touches files | Know about the database |
| Extractor | The only code that talks to Gemini | Write to the database |
| Middleware | File upload handling, 404 and error responses | Hold business rules |

Expected errors are thrown as `AppError(status, message, extra)`. One error handler turns them into JSON. Unexpected errors return `500` and are logged.

## Folder structure

```
Backend/
  index.js                         starts the server
  migrations/                      versioned SQL schema changes
  scripts/test-extract.js          accuracy test for the extractor
  test-data/                       git-ignored test forms and answers
  uploads/                         git-ignored stored scans
  src/
    app.js                         Express setup, mounts routes and error handlers
    config/db.js                   PostgreSQL pool
    schema/
      field_inventory.json         every form field: key, label, type, options
      fields.js                    groups fields by section, flattens bill rows
    routes/                        index.js, documents.js, submissions.js
    controllers/                   documentController.js, submissionController.js
    services/
      documentService.js           upload rules and transaction
      storageService.js            local disk now, S3 later
      geminiExtractor.js           prompt, JSON schema, Gemini call, value cleaning
      extractionService.js         orchestration and saving results
      submissionService.js         list, detail and file read for review
    middleware/                    upload.js, errorHandler.js
    utils/                         AppError.js, isUuid.js
Frontend/my-react-app/
  src/api.js                       fetch wrapper for backend endpoints
  src/pages/
    SubmissionsPage.jsx            upload, filter, paginate, extract
    ReviewPage.jsx                 view scan, edit/confirm fields, approve
docs/                              this documentation
```

## Field inventory as the single source

`field_inventory.json` lists all 85 form fields plus the bills table. The schema for each Gemini call, the prompt hints, the order of fields in the review API and the database column names all come from it. A field key is the same string everywhere: inventory, `field_extractions.field_key` and the column name in `insurance_claim_details`.

Section F (bills) allows 4 rows on the form. They are flattened to columns such as `bill_1_bill_no` to `bill_4_amount`, so one form is one row.

## Extraction

For each of the six form sections (A to F) the extractor sends the image to Gemini with:

- a prompt with rules: copy exactly what is written, never guess, leave blanks empty, judge ticks only from tick marks
- a JSON schema built from the inventory, where each field returns `value` and `flag`

One call per section keeps each schema small and means a failure retries one section. Calls run one after another to avoid rate limits. A call is retried up to 3 times with a growing wait. One form takes about 20 to 45 seconds.

## Review flags

Each field gets one of three flags: `clear`, `unclear`, `empty`. The final flag combines three sources:

| Source | Rule |
|---|---|
| Model | The model reports `clear`, `unclear` or `empty` for each field |
| Code check | A `clear` field is downgraded to `unclear` if it looks impossible for its type: a date without exactly 8 digits, a choice not in its option list, a tick value other than `checked` or `unchecked`, and similar |
| Verify rule | Every tick field (`yes_no`, `checkbox`, `choice`, `multi_choice`) that the model calls `clear` is downgraded to `unclear` |

The verify rule exists because testing showed the model returning wrong tick values with a `clear` flag, the same wrong values on every run. See [extraction-testing.md](extraction-testing.md). The rule is one constant (`VERIFY_TYPES` in `extractionService.js`) and can be relaxed when more tests justify it.

## Cleaning applied to model output

| Field kind | Cleaning |
|---|---|
| IDs, pin codes, phone numbers, amounts, integers | Spaces removed. The model sometimes spaced characters, such as `5 0 0`. |
| Dates | If the digits make exactly 8, formatted as `DD/MM/YYYY`. Otherwise left as returned and flagged. |
| Blank fields | Stored as `NULL` in `raw_value` with flag `empty` |

## Known limitations

- The React UI covers submission upload/list and review/approval, but there is no dashboard or export yet.
- No authentication yet. Anyone who can reach the server can read scans or use the review APIs.
- Bulk upload and automatic polling of an incoming folder are not implemented.
- Extraction runs inside the HTTP request. A job queue is needed for batches and to survive restarts.
- A server restart during extraction leaves the submission in `processing`. Manual reset is documented in [setup.md](setup.md).
- TIFF files are accepted at upload but cannot be extracted yet. Gemini does not take TIFF as image input.
- Files are read fully into memory, with a 10 MB limit.
