# Expected findings

These documents are synthetic. The company, people, addresses and numbers are
invented, and the mistakes are deliberate.

| File | What it is |
| --- | --- |
| `application-form.pdf` | Two-page application form |
| `trade-licence.txt` | Trade licence |
| `revenue-2024.csv` | Monthly revenue with an annual total on the last row |
| `corrupt.pdf` | Starts like a PDF but cannot be opened |
| `utility-bill.png` | Picture of a utility bill, read with OCR |

The findings below are for the first three files analysed together.

## Discrepancies

The app must report these three.

| Field | Application form | Trade licence | Revenue sheet |
| --- | --- | --- | --- |
| `company_name` | Bluefern Harbour Trading Ltd (page 1) | Bluefern Harbour General Trading Ltd (line 9) | Bluefern Harbour Trading Ltd (row 2) |
| `registered_address` | 14 Quayside Road, Port Ellery, PE4 2QT (page 1) | 41 Quayside Road, Port Ellery, PE4 2QT (line 10) | Not found |
| `annual_revenue` | 5,000,000 (page 2) | Not found | 4650000 (row 14) |

The application form and the revenue sheet agree on the company name. Only the
trade licence differs. The revenue sheet repeats the name on every row, so the
first one is cited.

## Missing information

The app must report this one.

| Field | Documents checked |
| --- | --- |
| `licence_expiry_date` | Application form, trade licence, revenue sheet |

A field is reported as missing only when none of the selected documents has it.
The "Not found" cells above are gaps in one document, so they are not findings.

## Must not be reported

These values match. Two of them are written differently on purpose.

| Field | Application form | Trade licence |
| --- | --- | --- |
| `licence_number` | TL-482913 (page 1) | TL-482913 (line 4) |
| `licence_issue_date` | 12 March 2024 (page 1) | 2024-03-12 (line 5) |
| `share_capital` | 1,000,000 (page 2) | 1000000 (line 11) |

## Image

`utility-bill.png` has these values. The whole image is one location.

| Field | Utility bill |
| --- | --- |
| `company_name` | Bluefern Harbour Trading Ltd (image) |
| `registered_address` | 14 Quayside Road, Port Ellery, PE4 2QT (image) |

Both match the application form, so adding the image to the analysis adds no
discrepancy and `licence_expiry_date` is still missing. The app must show that
the text was read by OCR and needs checking, with a confidence score.

## Corrupt file

`corrupt.pdf` must show a clear error. It must not stop the other files from
being uploaded or analysed.

## Locations

Text lines and CSV rows are counted from 1. The CSV header is row 1.
