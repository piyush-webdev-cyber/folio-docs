# Folio architecture

## Runtime

The browser runs a React and TypeScript single-page application built by Vite.
Vite serves it during development with `npm run dev`. In production, Vercel
serves the generated `dist` directory and rewrites application routes to
`index.html`. The browser connects directly to Supabase Auth, PostgREST,
Storage, and Realtime using the public project key and the user's session.
PostgreSQL policies and RPCs enforce access.

By default, Yjs updates and awareness messages travel over private Supabase
Realtime Broadcast channels. Tiptap binds the editor to the local Yjs document.
Clients debounce saves for one second, and the save RPC checks the expected
version. On conflict, clients merge the stored Yjs state and retry. The
structured document and encoded Yjs state are stored together in the content
column. The database checks the caller's role for saves and sharing.

An optional Hocuspocus Node service runs separately with `npm run collab`.
Setting `VITE_COLLAB_URL` directs the browser to that service. It requires
server-only Supabase credentials and a persistent TLS WebSocket host in
production. Its Yjs state uses the separate `y_state` column. Avoid switching
transports for documents with active collaboration sessions.

## Main files

| Location | Purpose |
| --- | --- |
| `src/main.tsx` | Application entry, routes, auth gating, theme and lazy page loading |
| `src/pages/Dashboard.tsx` | Library, search, import, trash and document actions |
| `src/pages/EditorPage.tsx` | Editor workspace, formatting toolbar, presence and save indicators |
| `src/pages/AuthPage.tsx` | Google sign-in and existing email/password sign-in |
| `src/components/ui.tsx` | Shared dialogs, buttons, logo, avatars and notifications |
| `src/components/ShareModal.tsx` | Multi-recipient sharing and permission management |
| `src/components/AccountMenu.tsx` | Theme and sign-out controls |
| `src/lib/documents.ts` | Typed Supabase document and sharing operations |
| `src/lib/useRealtimeCollaboration.ts` | Yjs synchronization, presence, conflict merging and debounced persistence |
| `src/lib/useAutosave.ts` | Save status types and unsaved-navigation guard |
| `src/lib/editorExtensions.ts` | Shared Tiptap schema and formatting extensions |
| `src/lib/auth.tsx` and `src/lib/supabase.ts` | Session lifecycle and Supabase client configuration |
| `src/lib/importDocument.ts` | File validation, conversion and private storage |
| `src/styles.css` | Shared styling, responsive layouts and themes |
| `server/index.ts` | Optional authenticated Hocuspocus WebSocket service |
| `supabase/migrations` | Schema, RLS, RPCs, storage and Realtime authorization |
| `supabase/tests` | PostgreSQL permission tests |
| `tests` | Vitest tests for persistence helpers, imports and Yjs merging |
| `vite.config.ts` and `vercel.json` | Build and deployment routing |

## Security and operations

Owners manage access and permanent deletion. Editors can save and viewers can
read. The private Realtime policies authorize channel reads and writes.
Realtime caches authorization on an existing channel until token refresh or
reconnection, so revocation can be delayed. Broadcast identity and content
originate from clients. Use a trusted collaboration service when immediate
revocation, authoritative presence or server-side validation is required.

The browser must receive only the public Supabase key. Keep the service-role
key on the optional server. Apply every migration in order before deploying.
The import bucket stores original files separately from document records.

## Scaling priorities

For larger libraries, add server-side search, cursor pagination and a
summary endpoint with bounded preview text. The current dashboard fetches
summaries for the accessible library and filters locally.

For large documents, move encoded state out of the JSON body, use incremental
updates with periodic compaction, and measure Realtime message size and save
traffic. Add durable reconnect recovery, structured telemetry and load tests.
The optional WebSocket service currently supports one instance. Horizontal
scaling requires shared room coordination and ordered durable persistence.

Before production, verify deployed RLS and migrations with local database tests,
exercise multi-user editing and revocation, configure backups and monitoring,
and rotate any credentials that have been disclosed.
