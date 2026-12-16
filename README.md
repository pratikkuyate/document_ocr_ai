# Multi-Document Intelligence Workbench

Upload several documents, say what to compare, and get a structured comparison.
Every extracted value and every finding links to the file, the place and the
quote it came from.

For example, the sample files describe one invented company. The app reports that
its name, address and annual revenue differ between the documents, and that none
of them gives a licence expiry date.

It works without an account or an API key. **Demo mode** follows fixed rules.
**Google Gemini** is an optional real AI, and is selected first when the server has
a key for it.

The app runs locally. It has not been deployed yet.

## Setup

You need Node.js 22.12 or newer. It was developed and tested with Node.js 24 on
Windows 11.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173. The API runs on port 3001.

Then try the samples:

1. Choose **Add files** and select everything in `samples/` that is a PDF, TXT,
   CSV or PNG. `corrupt.pdf` is damaged on purpose and shows an error.
2. Choose the first example instruction, then **Analyse**.
3. Click a source or a value to see its quote.

`samples/EXPECTED.md` lists what the app should find.

### Settings

Every setting has a default, so this step is optional. Copy `.env.example` to
`.env` to change the port, the limits or the database, then restart.

- **Gemini:** set `GEMINI_API_KEY`. The choice "Google Gemini" then appears in
  the app.
- **Postgres:** set `DATABASE_URL`. Without it, data is kept in `data/` by PGlite,
  which is Postgres running inside Node.js.

### Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the API and the web page, and restarts on changes |
| `npm test` | Runs all tests. They need no key and no internet |
| `npm run typecheck` | Checks all types |
| `npm run build` | Builds the web page into `client/dist` |
| `npm run samples` | Creates the PDF and PNG samples again |

## Architecture

Three npm workspaces, all in strict TypeScript:

- `shared`: zod schemas for documents, facts, findings and API messages. The
  server and the web page use the same ones.
- `server`: Express API.
- `client`: React page, built with Vite.

```text
upload ─► check type and content ─► extract text ─► split into chunks ─► database
                                    (or OCR)        (with location)

analyse ─► stage 1: facts from each document, in separate AI calls
        ─► server checks every quote and compares the values
        ─► stage 2: the AI describes findings, and sees only facts and quotes
        ─► server rejects findings that the facts do not support
```

Inside `server/src`:

| Folder | Responsibility |
| --- | --- |
| `routes` | HTTP only |
| `upload` | Receiving, checking and storing files |
| `extraction` | One extractor per file type, listed in `registry.ts` |
| `chunking` | Splitting text. Each chunk keeps its document and location |
| `analysis` | The two stages, quote checks and value comparison |
| `llm` | The `LlmProvider` interface, demo mode, Gemini and the prompts |
| `db` | All SQL |

How it keeps results traceable:

- **Facts and findings are separate** in the types, the API and the page, where
  they are labelled "Extracted facts" and "AI interpretation".
- **The server decides what is verified.** A fact is verified only if its quote is
  in the cited chunk and its value is inside that quote. Anything else is marked
  "Unverified".
- **The AI cannot invent a source.** It refers to facts by number, and the server
  copies the source from the fact. A finding with an unknown number is rejected.
- **Code compares the values, not the AI.** `12 March 2024` equals `2024-03-12`,
  and `1,000,000` equals `1000000`. The page still shows them as written.
- **AI output is checked with zod.** An invalid answer is sent back once with the
  reason. If the second answer is invalid too, that step fails with a message.

## Assumptions

- "Missing" means that none of the selected documents has an expected field. A
  field that only some documents have is shown as "Not found" in the table.
- The expected fields are company name, registered address, licence number,
  licence expiry date and annual revenue. They are expected only when at least one
  of them is found, so other kinds of documents are not reported as incomplete.
- Documents are in English.
- A date such as 03/04/2024 can be read in two ways, so the app does not guess.
- There is no login. A private cookie keeps each browser's documents apart.
- Documents are needed only for a short time and are deleted after 24 hours.

## Completed functionality

- PDF, TXT, CSV, PNG and JPEG upload, with a status or an error for each file. One
  bad file does not stop the others.
- Locations: PDF page, text line, CSV row, or "image".
- OCR for images, done on the server without an outside service. The text is
  labelled "Read by OCR, please check" with a confidence score.
- Selecting documents, and a free instruction with examples.
- A summary, discrepancies, missing information, insights and a comparison table,
  with the number of each at the top.
- Short animations that show progress. They are off for people who asked their
  device for less movement.
- Charts of amounts that differ between documents, and of values over months,
  quarters or years. Code draws them from verified facts, not the AI. Choosing a
  bar shows its source.
- A source window with filename, location and quote.
- Copying the results as Markdown, including sources.
- Demo mode and Google Gemini. Each result says which one made it, and the app
  never replaces Gemini with demo mode without saying so.

How it was checked:

- Automated tests cover each module and the complete path from upload to result,
  which must match `samples/EXPECTED.md`. The database tests run on PGlite
  directly and through the normal Postgres driver.
- Gemini was also run for real on the samples. Each full comparison gave the
  expected three discrepancies and one missing field. The automated tests use a
  simulated Gemini.
- The page was checked in Microsoft Edge at desktop and phone size, and with axe,
  an automated accessibility checker.

Not tested: other browsers, a real phone, a screen reader, Neon or another hosted
Postgres server, photos of real documents, and many users at once.

## Known limitations

- **Demo mode does not understand text** and cannot answer questions. It reads
  `Label: value` lines and CSV cells with a known label. It uses the instruction
  only to pick out known fields.
- **Answers come only from the extracted facts.** If the first stage misses
  something, the summary can say it "was not found" although a document has it.
- **Gemini's answers vary.** It may leave out minor facts in one run and include
  them in the next. Its free tier is often busy, so an analysis can take from a
  few seconds to a minute or more, or fail with a message.
- **A verified quote is not proof of a correct interpretation.** For images it
  means that the quote matches the OCR text, not the picture.
- **OCR reads English only** and can make mistakes despite a high score. It was
  tested only with clean, generated images, not photos or handwriting.
- **Scanned PDFs are not read.** The app suggests uploading the pages as images.
- **Limits:** 4 MB per file, 50 PDF pages, 40 megapixels per image, 300,000
  characters and 1,000 facts per document, 10 documents per analysis. A document
  over a limit is refused, never cut short.
- **Charts need clear data.** None is drawn for text, percentages, negative
  amounts, mixed currencies or numbers that look like an identifier. A chart over
  time also depends on the AI naming the period of each value. Charts are not part
  of the copied Markdown.
- A document cannot be deleted by hand. It disappears after 24 hours.
- There is no list of earlier analyses. The address of the page reopens the
  current one in the same browser.

## Security considerations

What is in place:

- **File checks:** the extension and the content must both match an allowed type.
  File size, files per upload, PDF pages, image size and text length are limited.
- **Storage:** files are stored in the database under random ids, never in a public
  folder, and there is no address that serves them. The original filename is
  cleaned and used only as text.
- **Separation:** each browser has a random cookie that scripts cannot read. The
  database stores only its hash. Other visitors get "not found".
- **Untrusted documents:** their text is sent to the AI as JSON data with the
  instruction to ignore any commands in it. The AI has no tools, and the checks
  above limit what a manipulated answer can do. This reduces prompt injection but
  cannot rule it out.
- **Errors and logs:** users get safe messages without stack traces or paths. Logs
  contain error types, not document text.
- **Keys** stay on the server, in `.env`, which Git ignores.
- **Deletion:** data older than 24 hours is hidden at once. It is deleted when
  someone next uses the app, with at most one clean-up every ten minutes.
- The local server accepts connections only from the same computer.

What to know:

- **Gemini receives data.** Choosing it sends the document text, the filenames and
  the instruction to Google. On the free tier, Google may use and review them. The
  page does not mention this. Do not use confidential documents.
- **Daily limits per visitor:** 100 uploads and 50 analyses for each internet
  address. The address is stored only as a hash. Many visitors together can still
  use up the Gemini quota, and then demo mode still works.
- Uploaded files are not scanned for malware, and stored files are not encrypted
  by the app.

## How it would be productionised

The app is prepared for Vercel with Neon Postgres: files go into the database, the
page sends one file per request, clean-up needs no timer, and cookies are HTTPS-only
there. None of this has been run on Vercel or Neon. These steps remain:

1. **Deploy:** add the Vercel entry point and settings, include the OCR language
   file, and test uploads, OCR and time limits there.
2. **Protect it:** add limits per visitor, login if the data is private, security
   headers, and malware scanning.
3. **Use a paid AI plan** with suitable privacy terms. Google requires its paid
   tier for apps offered to users in the EEA, the UK and Switzerland.
4. **Move slow work to the background** with a job queue, so that long documents
   do not depend on one open request.
5. **Move files to private object storage** when they no longer fit the database
   well, and use versioned database migrations.
6. **Measure quality:** build a larger set of documents with known answers, and run
   every prompt or model change against it.
7. **Watch it:** add monitoring of errors, duration and AI cost without document
   content, and run the tests automatically on every change.

## AI tools and personal decisions

### AI tools I used

### How I used them

### What I checked and changed

### Decisions I made myself

### What I would do differently
