# hanziNotes

A handwriting-first notebook and flashcard app, built incrementally. This first milestone provides notebooks, pages, typed notes, and offline browser persistence. The handwriting canvas and cloud sync are not implemented yet.

## Develop

Use Node 22.12+ (or a supported newer LTS) and npm.

```sh
npm ci
npm run dev
npm run format:check
npm run typecheck
npm test
npm run build
npm run preview
```

## Architecture

React + strict TypeScript + Vite + Tailwind. `src/model.ts` defines notebook/page records and the repository interface; `src/repository.ts` implements versioned IndexedDB persistence with `idb`. UI components do not access IndexedDB directly. Page edits are queued immediately and serialized, including across page switches. Failed drafts remain in memory with an explicit retry action. They cannot survive a tab close until successfully saved.

Each page will host its own infinite canvas. Future strokes will use stable IDs and document-space coordinates with pressure samples, independently of Konva nodes. Typed notes remain a separate section. Viewport pan/zoom will not modify stroke coordinates.

Data currently belongs to this browser/origin. Clearing site data removes notes. This release is intended for single-tab editing; concurrent tabs and cloud conflict handling are future work. Browser storage is not a cloud backup.

## PWA and deployment

The production build includes an app manifest and an offline app-shell service worker. First load requires a network connection; subsequent visits can open cached pages offline. Updates prompt before reload and wait for pending saves. Service workers are disabled during normal development; test offline behavior using the production preview.

Import this repository into Vercel, select Vite, use `npm run build` and output directory `dist`. No environment variables are required. `vercel.json` handles notebook/page deep links. GitHub Actions checks types, persistence behavior, and the production build.

Never add secrets to `VITE_*` variables: these are bundled into the frontend. The future Supabase integration will use a publishable key with authentication and Row Level Security. Service-role keys must remain server-side.

## Validation checklist

- Create and rename notebooks and pages; type Chinese using an IME; switch pages and reload.
- Test desktop and iPad portrait/landscape layouts and keyboard navigation.
- In the production build, load online, then go offline and reopen a page.
- Simulate a storage failure; confirm failed status and retry without clearing the draft.
- Verify updates do not reload while changes are pending.

## Next milestones

1. Infinite handwriting canvas with React Konva and Perfect Freehand; pressure, stroke eraser, undo/redo, and local persistence. Validate on real Pencil hardware.
2. Supabase accounts and iPad/computer sync, preserving conflicting versions.
3. Lasso question and answer into image flashcards with source-page references.
4. Deck practice and end-to-end Vercel deployment.

No OCR, AI extraction, or spaced repetition in the initial workflow. New dependencies should have commercially usable licenses and retain required notices.

## Code style

Run `npm run format` before committing. Keep comments focused on intent and non-obvious behavior, rather than restating the code. CI checks formatting.
