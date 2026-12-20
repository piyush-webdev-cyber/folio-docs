# Folio submission

## Overview

Folio is a Google Docs-inspired workspace for creating, organizing, and collaboratively editing documents.

## Features

- Google OAuth and existing email/password sign-in
- Searchable document library, rename, trash, restore, and permanent deletion
- Tiptap rich-text formatting, word and character counts, and autosave
- Markdown download and browser print-to-PDF export
- Owner-managed viewer and editor access enforced by Supabase
- Yjs collaboration through private Supabase Realtime channels, with an optional authenticated Hocuspocus service
- Private TXT and Markdown imports
- Responsive layouts, dark mode, loading and empty states, and notifications

## Stack

React, TypeScript, Vite, Tailwind CSS, Radix UI, Lucide, Tiptap, Supabase, Yjs, Hocuspocus, Zod, and Vercel.

## Deployment

- Live deployment URL — Not deployed
- GitHub repository URL — Not provided

## Verification and limitations

The production build and 12 Vitest tests pass. Database permission tests and live authenticated collaboration should be verified against the deployed Supabase configuration before release.

The available screenshot is [the sign-in screen](screenshots/sign-in.jpg).

Supabase credentials and all migrations are required for deployment. The optional WebSocket service supports one instance. Realtime authorization can remain cached until token refresh or reconnection. PDF export uses the browser print dialog. Comments are outside this implementation.

See README.md for setup and ARCHITECTURE.md for authorization and persistence details.
