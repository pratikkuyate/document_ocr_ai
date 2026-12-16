# Setup on a new computer

This guide gets the app running on your own computer. You need no account, API
key, database or Docker. Those are optional and come later in the guide.

## 1. Install what you need

| Program | Version | Check it with |
| --- | --- | --- |
| [Node.js](https://nodejs.org/en/download) | 24 | `node -v` |
| [Git](https://git-scm.com/downloads) | any recent one | `git --version` |

npm comes with Node.js. The project needs about 300 MB of disk space, and an
internet connection for the installation.

## 2. Download and install

Run these in a terminal:

```sh
git clone https://github.com/pratikkuyate/document_ocr_ai.git
cd document_ocr_ai
npm ci
```

npm may warn that some packages have install scripts. You can ignore that: the
app works without them.

## 3. Start the app

```sh
npm run dev
```

After a few seconds you should see lines like these:

```text
[client]   ➜  Local:   http://127.0.0.1:5173/
[server] Server listening on http://127.0.0.1:3001 (database: local PGlite)
```

Open http://127.0.0.1:5173 in your browser. To stop the app, press **Ctrl+C** in
the terminal.

## 4. Check that it works

1. Choose **Add files** and select these files from the `samples` folder:
   `application-form.pdf`, `trade-licence.txt`, `revenue-2024.csv` and
   `utility-bill.png`.
2. Wait until all four say **Ready**.
3. Choose the first example instruction, then **Analyse**.

The app should report that the company name, the registered address and the
annual revenue differ, and that the licence expiry date is missing. Choose any
source to see the quote it came from.

Without an API key the app uses **demo mode**, which follows fixed rules. It
compares labelled values but cannot answer free questions.

## 5. Optional: settings

Settings are kept in a file called `.env`. Create it from the example:

```sh
# macOS, Linux or Git Bash
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

`.env.example` explains every setting. After a change, stop the app and start it
again. `.env` holds secrets, so never commit or share it. Git already ignores it.

### Use Google Gemini

1. Create a key at https://aistudio.google.com/apikey.
2. Put it in `.env`: `GEMINI_API_KEY=your-key`
3. Restart the app. You can now choose **Google Gemini** under **Analyse with**.

Gemini receives the text and names of the selected documents, and your
instruction. On the free tier, Google may use and review them, so do not use
confidential documents.

### Use a Neon or other Postgres database

By default, data is stored on your computer in the `data` folder. To use a
Postgres database instead:

1. Copy the connection string of your database. In Neon, choose **Connect** in
   the project and use the pooled one.
2. Put it in `.env`: `DATABASE_URL=postgresql://...`
3. Restart the app. It creates its tables itself, and the terminal now says
   `database: Postgres server`.

Use a different database, or a different Neon branch, from the one your live site
uses. Otherwise your tests and real visitors share the same data.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the app, and restarts it when the code changes |
| `npm test` | Runs all tests. They need no key and no internet |
| `npm run typecheck` | Checks all types |
| `npm run build` | Builds the web page into `client/dist` |

To update the app later, stop it, then run `git pull` and `npm ci`.

## If something goes wrong

| Problem | What to do |
| --- | --- |
| PowerShell says that running scripts is disabled | Use Command Prompt, or type `npm.cmd` instead of `npm` |
| `Unsupported engine` during the installation | Install Node.js 24 |
| `Port 5173 is in use` | Nothing. The page uses the next free port, so open the address shown in the terminal |
| `Could not start the server on port 3001` | Another program uses this port. Set another one in `.env`, such as `PORT=3002`, then restart |
| The page says it could not reach the server | Look in the terminal for an error in the `[server]` lines |
| `Invalid configuration` | The message names the setting in `.env` that is wrong |
| **Google Gemini** is not offered | `GEMINI_API_KEY` in `.env` is empty, or the app was not restarted |
| The app does not open on your phone or another computer | This is intended. It only accepts connections from the computer it runs on |
| You want to start again with no data | Stop the app and delete the `data` folder. Files are also deleted automatically after 24 hours |

The steps were tested with Node.js 24 on Windows 11. They should be the same on
macOS and Linux, but that was not tested.
