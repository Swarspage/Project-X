# Extraction testing

Purpose: measure how accurately Gemini reads a handwritten claim form, and above all how often it is wrong while saying it is sure. The second number decides how the review screen must work.

## Method

1. Fill a claim form by hand with fake data. Photograph or scan it.
2. Write the correct values, exactly as written on the form, in `Backend/test-data/<name>.answers.json`. One entry per field key. Use an empty string for a blank field.
3. Run:

   ```bash
   cd Backend
   node scripts/test-extract.js test-data/form1.jpg test-data/form1.answers.json
   ```

4. The script prints every field with its value and flag, then an accuracy table per field type.

### Answers file format

| Field type | Write the answer as |
|---|---|
| text, amount, integer | Exactly as written, for example `32,500` |
| date | Digits only, for example `27112026` |
| time | As written, for example `10:30 AM` |
| yes_no | `yes` or `no` |
| checkbox | `checked` or `unchecked` |
| choice | The ticked option, for example `Twin Sharing` |
| blank field | `""` |

Dates are compared by digits only, so slashes do not matter. All other fields are compared ignoring case and spaces.

### The number that matters

**Wrong but not flagged `unclear`.** A wrong value flagged `unclear` is acceptable, because a reviewer will check it. A wrong value flagged `clear` (or `empty`) passes without anyone looking.

## Test data

All tests used fake forms. Do not use real forms.

| Form | Notes |
|---|---|
| form1 | HDFC ERGO Claim Form Part A, hand-filled, clean photo, 4 bill rows (3 used) |
| a second form | Different content. Used only to check that the pipeline and the flags behave. No answers file was written for it. |

Model used in all runs: `gemini-3.5-flash-lite`, the smallest tier. Larger models were tried and returned temporary "high demand" errors, so they have not been tested yet.

## Results on form1

### Run 1: first prompt

Compared by hand against the form image, because no answers file existed yet.

- About 100 of 105 fields correct.
- Names, numbers, addresses, amounts and blank fields were all correct.
- Four errors, all flagged `clear`:

| Field | Model said | Form shows |
|---|---|---|
| last_hospitalized_date | `80/7/2024` | `8072024` (seven digits) |
| occupation | Other | Student box ticked |
| doc_discharge_summary | checked | unticked |
| doc_doctor_request_investigation | unchecked | ticked |

- The only `unclear` flag went to a date that was junk on purpose.
- Dates came back in three different styles, with slashes invented in places.

### Run 2: after prompt rules for dashes and "Please specify" text, and a date hint

- Digits in dates were right in all 10 dates, but the formatting differed from the answers file, so the scorer counted them wrong.
- Three tick errors repeated exactly (occupation and the two checklist rows). The model makes the same mistake every time.
- Three fields that were right in run 1 (`patient_city`, `patient_state`, `patient_pin_code`) came back blank and flagged `empty`. Random misses like this would be caught by comparing two runs.
- The model sometimes spaced characters, for example `HEL 2 3 7 4 6 8 9 0 1` and `5 0 0`.

### Run 3: after code cleaning and stricter scoring

Changes: retry up to 3 times with a longer wait, a prompt rule against spaces between box characters, code that removes those spaces and formats 8-digit dates, and a scorer that compares dates by digits and counts any wrong value not flagged `unclear` as silent.

| Field type | Checked | Correct | Wrong but flagged `clear` |
|---|---|---|---|
| text | 44 | 44 | 0 |
| yes_no | 7 | 7 | 0 |
| date | 10 | 10 | 0 |
| amount | 19 | 19 | 0 |
| integer | 4 | 4 | 0 |
| multi_choice | 1 | 1 | 0 |
| time | 2 | 2 | 0 |
| choice | 5 | 4 | 1 |
| checkbox | 13 | 11 | 2 |

Remaining errors: the same three tick errors.

## Run on a second form (pipeline test)

The whole pipeline ran through the API on a different form: upload, extract, 105 rows saved, 6 extraction runs saved, status `needs_review`. 25 fields were flagged. 24 were tick fields (the verify rule). One was a date field where the model returned two dates in one field, and the digit-count check caught it.

## Findings

1. **Text, numbers, addresses, dates, amounts and blanks are read reliably.** 100 percent on form1 after cleaning.
2. **Ticks are the weak point.** Three silent errors on form1, identical on every run. A second run of the same model will not catch them.
3. **The model's own confidence is not reliable.** Every tick error carried a `clear` flag.
4. **A code check on value shape works.** It caught a seven-digit date and a double date.
5. **Temporary model overload happens.** Several runs hit 503 "high demand" errors. Retries with a wait handled them.

Limits of these results: one fully scored form, and the prompt and cleaning code were tuned while looking at that same form. The numbers are likely better than real-world performance.

## Response to the findings

The verify rule (see D9 in [decisions.md](decisions.md)): tick fields are always highlighted for the reviewer.

## Next experiments

| Experiment | Question it answers |
|---|---|
| Fill 3 or more new forms with different handwriting, a tilted photo, and unusual ticks | Do the results hold outside form1? |
| Rerun with a larger model when it is not busy | Do bigger models read ticks correctly? |
| Crop test: send only the checklist area, and only the occupation row, to the model | Is the tick problem caused by layout confusion? |
| Second model on tick fields only, disagreements go to review | Can two different models catch each other's systematic errors? |
| OpenCV tick detection on a template-aligned image | Can ticks be read without a language model? |
| Cross-field checks: the claim total equals the sum of its parts, the bills sum to the total | A cheap, deterministic signal for amounts. Form1 passes both checks. |

Remove a type from `VERIFY_TYPES` only when a test across several forms shows zero silent errors for it.
