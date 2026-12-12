# API reference

Base URL in development: `http://localhost:3000`

There is no authentication yet. Use fake data only.

## Conventions

- Request and response bodies are JSON, except file upload (multipart) and the file download.
- Errors always return JSON in this shape. Some errors add extra fields.

```json
{ "error": "Duplicate file", "document_id": "..." }
```

- Ids in paths (`:id`) are submission ids (UUID). A malformed id returns `400`. An unknown id returns `404`.
- Unknown URLs return `404` with `{ "error": "Not found" }`.

## Implemented endpoints

### GET /health/db

Checks that the database answers.

Response `200`:

```json
{ "ok": true, "time": "2026-12-12T10:00:00.000Z" }
```

Returns `500` with `{ "ok": false }` if the database is unreachable.

---

### POST /api/documents

Upload one scanned form. Creates a `documents` row and a `claim_submissions` row in one transaction.

Request: `multipart/form-data`

| Field | Required | Notes |
|---|---|---|
| `file` | yes | PDF, TIFF, JPEG or PNG, up to 10 MB. The type is detected from the file bytes. |
| `source_channel` | no | `scan` (default) or `manual_form` |

Example:

```bash
curl -F "file=@form.jpg" -F "source_channel=scan" http://localhost:3000/api/documents
```

Response `201`:

```json
{
  "document_id": "9c1f...",
  "submission_id": "ea69...",
  "claim_id": "CLM-00000012",
  "status": "uploaded"
}
```

Errors:

| Status | Reason |
|---|---|
| 400 | No file, wrong field name, or more than one file |
| 409 | The same file was uploaded before. The body includes the existing `document_id`. |
| 413 | File over 10 MB |
| 415 | File is not a PDF, TIFF, JPEG or PNG |

---

### POST /api/submissions/:id/extract

Runs AI extraction on an uploaded submission. The request waits until extraction finishes, usually 20 to 45 seconds.

Allowed only when the status is `uploaded` or `failed`. On success the status becomes `needs_review`.

Response `200`:

```json
{
  "submission_id": "ea69...",
  "claim_id": "CLM-00000012",
  "status": "needs_review",
  "model": "gemini-3.5-flash-lite",
  "fields": 105,
  "flags": { "clear": 78, "unclear": 25, "empty": 2 }
}
```

Errors:

| Status | Reason |
|---|---|
| 400 | Malformed id |
| 404 | Submission not found |
| 409 | Status is not `uploaded` or `failed`, for example already `needs_review`. The message names the current status. |
| 502 | Extraction failed. The status becomes `failed`, the reason is saved in `failure_reason` and returned in `reason`. Fix the cause and call extract again. |

---

### GET /api/submissions

List submissions, newest first.

Query parameters:

| Parameter | Default | Notes |
|---|---|---|
| `status` | all | One of `uploaded`, `processing`, `needs_review`, `approved`, `failed` |
| `page` | 1 | |
| `limit` | 20 | 1 to 100 |

Response `200`:

```json
{
  "items": [
    {
      "id": "ea69...",
      "claim_id": "CLM-00000012",
      "status": "needs_review",
      "created_at": "2026-12-12T09:55:00.000Z",
      "updated_at": "2026-12-12T09:56:10.000Z",
      "original_filename": "form1.jpg",
      "unclear_count": 25,
      "policy_no": "HEL237468901"
    }
  ],
  "page": 1,
  "limit": 20,
  "total": 1
}
```

`unclear_count` is the number of fields a reviewer should check. `policy_no` is `null` before extraction.

Errors: `400` for an invalid `status`.

---

### GET /api/submissions/:id

Everything the review screen needs.

Response `200`:

```json
{
  "submission": {
    "id": "ea69...",
    "claim_id": "CLM-00000012",
    "status": "needs_review",
    "failure_reason": null,
    "created_at": "...",
    "updated_at": "..."
  },
  "document": {
    "id": "9c1f...",
    "original_filename": "form1.jpg",
    "mime_type": "image/jpeg",
    "size_bytes": 482113,
    "file_url": "/api/submissions/ea69.../file"
  },
  "summary": { "clear": 78, "unclear": 25, "empty": 2 },
  "fields": [
    {
      "key": "policy_no",
      "section": "A",
      "label": "Policy No.",
      "type": "text",
      "options": null,
      "raw_value": "HEL237468901",
      "corrected_value": null,
      "flag": "clear",
      "reviewed_at": null
    },
    {
      "key": "gender",
      "section": "C",
      "label": "Gender",
      "type": "choice",
      "options": ["Male", "Female"],
      "raw_value": "Male",
      "corrected_value": null,
      "flag": "unclear",
      "reviewed_at": null
    }
  ]
}
```

`fields` is in form order (section A to F) and is empty until extraction has run. Use `options` to build dropdowns for choice fields. The value to display is `corrected_value` if present, otherwise `raw_value`.

Errors: `400`, `404`.

---

### GET /api/submissions/:id/file

Returns the stored scan, with its original content type, for display beside the fields. The response is sent inline, with `X-Content-Type-Options: nosniff` and `Cache-Control: private, max-age=300`.

Errors: `400`, `404` (unknown submission, or the file is missing from storage).

When storage moves to S3 this endpoint will redirect to a short-lived pre-signed URL. Clients should keep using `file_url` from the detail response.

## Planned endpoints

| Endpoint | Purpose |
|---|---|
| `PATCH /api/submissions/:id/fields` | Save reviewer corrections to `corrected_value` and write audit rows |
| `POST /api/submissions/:id/approve` | Copy final values into `insurance_claim_details`, convert types, set status `approved` |
| `GET /api/claims` | Dashboard table with server-side pagination, sorting, search and filters |
| `GET /api/claims/:id` | One approved record with its scan |
| `GET /api/claims/export` | CSV export of the filtered table |
| Auth endpoints | Login and role checks |
