# Folio

**Live demo:** [https://folio-docs-one.vercel.app/](https://folio-docs-one.vercel.app/)

Folio is a collaborative document workspace built with React, TypeScript, Tiptap, Supabase, and Yjs. It includes a document library, rich-text editing, sharing, private imports, and a separately deployable WebSocket service.

## Live Demo

**Application:** https://folio-docs-one.vercel.app/

**Test accounts:**
- User 1: Email: flickpicks378@gmail.com, Password: India@321
- User 2: Email: vinket08@gmail.com, Password: India@321

Use these accounts to test document sharing
and collaboration.


## Requirements

- Node.js 22.12 or newer and npm
- A Supabase project, or Docker Desktop and the Supabase CLI for local development

## Setup

1. Install dependencies with `npm ci`.
2. Copy `.env.example` to `.env.local` and fill in the public Supabase URL and publishable or anon key.
3. Apply every file in `supabase/migrations` in filename order in the Supabase SQL editor, or run `supabase db push` after linking the CLI to your project. This includes the Realtime authorization and permanent deletion migrations.
4. Configure the Auth site URL and allowed redirect URLs for your local or deployed frontend. Enable email/password authentication. If email confirmation is enabled, confirm the signup email before signing in.
5. Run `npm run dev` and open [localhost:5173](http://localhost:5173).

For a local Supabase stack, run `supabase start` and use the local URL and keys shown by `supabase status`. The migration is applied during startup. To run the database permission tests, use `supabase test db`.

### Google sign-in

Configure the Google provider in Supabase Auth with the Google OAuth client ID and secret. Use the callback URL shown by Supabase as the authorized redirect URI in Google Cloud. Add the application origin to Supabase Auth’s redirect allowlist.

Folio offers email/password and Google authentication at `/login` and `/signup`. Email signup requires at least eight characters. If email confirmation is enabled in Supabase, users must confirm their email before signing in. Keep the Google client secret in Supabase Auth and allow the application origin and document redirect URLs in the Auth configuration.

### Real-time collaboration

Folio uses Supabase Realtime private Broadcast channels to exchange Yjs updates by default. Apply
`supabase/migrations/202612200002_realtime_collaboration.sql` after the base migration.
Both collaborators must reload Folio after applying it. Editors and owners can broadcast;
viewers can receive updates. The client saves a Yjs snapshot alongside the JSON content and
merges concurrent versions using the existing version-checked save RPC.

Realtime authorization is evaluated when a channel joins or refreshes its token. An already
connected user whose access is revoked may retain channel access until that authorization
is refreshed. For deployments requiring immediate revocation, use the dedicated server below.
Broadcast message size is subject to the Supabase project's Realtime limits.

### Dedicated collaboration server

Set `VITE_COLLAB_URL` to use Hocuspocus instead of Supabase Realtime. Documents claimed by that service require it for further editing. Avoid switching transports for documents with active collaboration sessions.

1. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `PORT` in the server environment. Never expose the service-role key to the browser.
2. Run `npm run collab` locally. Set `VITE_COLLAB_URL=ws://localhost:1234` in `.env.local` and restart Vite.
3. For production, deploy the Node service to a host supporting persistent WebSockets and TLS, such as a container host. Set the frontend URL to its public `wss://` endpoint. Vercel hosts the frontend only.

The server reads environment variables from the process or a root `.env` file. It verifies access against Supabase on connection and before incoming messages. A single service instance is supported. Multiple instances require shared coordination and a distributed persistence design.

### Deployment

Import the repository into Vercel using the Vite preset. Use `npm run build` as the build command and `dist` as the output directory. Set the public `VITE_` variables in Vercel and configure the production Auth redirect URL. The included rewrite supports direct document links. Deploy the WebSocket service separately and configure its server-only secrets on that host.

## Verification

```sh
npm run build
npm test
supabase test db
```

The Vitest suite covers document persistence calls, version conflict propagation, import validation, and text utilities. The SQL tests exercise real RLS and save authorization against a local Supabase database. See [ARCHITECTURE.md](ARCHITECTURE.md) for the security and persistence model.

With the local collaboration service running and its local Supabase credentials in `.env`, run `npx tsx scripts/smoke-collaboration.ts` to exercise live synchronization, persistence, and viewer restrictions. This test creates and removes its own local accounts and document. It rejects non-local endpoints.

## Usage

Create a document from the library or import a `.docx`, `.txt`, or `.md` file up to 2 MB. DOCX imports convert text and supported formatting into an editable Folio document. Word images and page layout are omitted. Use the toolbar to format text. Changes save automatically. Owners can share with registered users by email, change access, or remove access. Viewers can read documents and copy links. Deleted documents can be restored or permanently deleted from Trash.

Use **Export** in the editor to download Markdown or open the browser print dialog for PDF. Choose **Save as PDF** in the print dialog. Exports use the current editor content. Markdown preserves headings, lists, links and common text formatting. Font family, size and color may be lost in Markdown.

## Project layout

- `src/components` contains shared interface components and dialogs.
- `src/pages` contains authentication, dashboard, and editor screens.
- `src/lib` contains Supabase access, validation, editor configuration, and autosave.
- `server` contains the authenticated Hocuspocus service.
- `supabase/migrations` and `supabase/tests` contain database setup and permission tests.
