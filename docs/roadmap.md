# Roadmap

## Done

| Area | Status |
|---|---|
| Repository, backend and frontend scaffolds | Done |
| PostgreSQL connection, versioned migrations | Done, 8 migrations |
| Field inventory: 85 fields plus the bills table | Done |
| Database schema: documents, submissions, staging fields, extraction runs, audit log, final table | Done |
| Claim ID generation (`CLM-00000001`) | Done |
| Upload API: type check from bytes, size limit, SHA-256 duplicate block, transactional insert, local storage | Done |
| Layered backend and central error handling | Done |
| Gemini extractor with per-section JSON schema, retries and value cleaning | Done |
| Extraction API with staging save and review flags | Done |
| Review API, read side: list, detail, scan file | Done |
| Review API, write side: correct/confirm fields with audit trail | Done |
| Approval API: validate review state and write final claim row transactionally | Done |
| React submissions page: upload, filter, paginate and start extraction | Done |
| React review page: view scan, edit/confirm fields and approve | Done |
| Extraction accuracy test script and a first set of results | Done, see [extraction-testing.md](extraction-testing.md) |

## Next, in order

### 1. Dashboard and export

- Summary figures: total records, waiting for review, failed, recent volume.
- Records table from `insurance_claim_details` with server-side pagination, sorting, multi-column search and filters (date range, status, TPA ID, policy number).
- Record detail with the scan.
- CSV and Excel export of the filtered view.

### 2. Access control

- Login and roles. Restrict view, edit, approve, export and scan access.
- Fill `uploaded_by`, `reviewed_by` and `approved_by`.
- Mask personal data in logs.

### 3. Extraction quality

- Test on more forms, with different handwriting and photo quality.
- Rerun with a larger model when it is available.
- Try the crop test, a second model on ticks, or OpenCV tick detection.
- Add cross-field checks as review signals.
- Convert TIFF input to PNG or JPEG before extraction.

### 4. Intake and production hardening

- Bulk file upload.
- Poll an explicitly configured incoming folder for new files; do not treat the stored `uploads/` folder as the intake source.
- Detect amended/resubmitted forms while preserving history. Admission/discharge dates can help identify candidates, but should be combined with claim or patient identifiers and reviewed before an older submission is superseded.
- Job queue with retries and timeouts, so extraction does not run inside the HTTP request and a restart cannot leave a submission in `processing`.
- S3 storage with pre-signed URLs, encryption and lifecycle rules.
- Logging with a correlation id, metrics (upload count, extraction failures, review backlog), health checks and alerts.
- Automated tests. Docker Compose for PostgreSQL. A basic CI run.
- Streaming uploads for large batches.

## Open questions for the reviewer

| Question | Current assumption |
|---|---|
| Can a form have more than four bills? Asked, not answered. | Four. A form with more should be flagged. |
| What validation rules apply to each field? Deferred by the reviewer. | None. Values are stored as text. |
| How should the same claim scanned twice be detected? Candidate key: policy number plus admission date. | Only identical files are detected. |
| What does "Others (code)" in the expense section contain, an amount only or a code too? | Amount only |
| Can more than one injury cause be ticked? | Yes, stored as a list |
| Are real inputs phone photos or flatbed scans? | Both |
| Does the system also handle Part B of the form, the hospital's part? | No, Part A only |

## Known limitations

- Extraction runs inside the request and takes 20 to 45 seconds.
- Tick fields are the least reliable and are always highlighted.
- No authentication.
- A server stop during extraction leaves the submission in `processing`. Manual reset steps are in [setup.md](setup.md).
- TIFF is accepted at upload but not extractable yet.
