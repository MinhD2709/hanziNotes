# hanziNotes

A handwriting-first notebook and flashcard app, built incrementally. The app provides notebooks, typed notes, an infinite handwriting canvas, and offline browser persistence. Cloud sync and flashcards are the next milestones.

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

Each page hosts its own infinite canvas. `src/handwriting` separates the pointer input controller, geometry, undo history, rendering, and editor UI. Strokes use stable IDs, document-space coordinates, pressure samples, pen settings, and cached bounds, independently of Konva nodes. Perfect Freehand renders the stored points into filled outlines. Typed notes remain a separate section. Viewport pan/zoom never modifies stroke coordinates.

IndexedDB version 2 migrates existing typed pages in place by adding an empty stroke array and upgrading their content schema. A completed drawing or erasing gesture is one persisted edit. Pointer cancellation discards unfinished gestures. Undo/redo stores up to 50 edits while the page editor remains open; it resets on page switches or reloads. The resulting strokes, including undo/redo changes, are persisted.

React Konva, Konva, and Perfect Freehand use MIT licenses. The writing tools load separately from the notebook shell. All build chunks are precached for offline use. Rendering uses a viewport-sized canvas, bounds-based culling, memoized completed strokes, a separate active-stroke layer, and animation-frame previews. This is an initial implementation, not a measured large-notebook performance guarantee.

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

1. Validate pressure, palm handling, and latency on real Pencil hardware.
2. Supabase accounts and iPad/computer sync, preserving conflicting versions.
3. Lasso question and answer into image flashcards with source-page references.
4. Deck practice and end-to-end Vercel deployment.

No OCR, AI extraction, or spaced repetition in the initial workflow. New dependencies should have commercially usable licenses and retain required notices.

## Code style

Run `npm run format` before committing. Keep comments focused on intent and non-obvious behavior, rather than restating the code. CI checks formatting.

## Handwriting controls and device validation

- Pencil/pen or left mouse button draws. Select ink colour and fine/medium/bold width.
- Touch pans by default. Enable **Finger drawing** explicitly to draw with touch. Two fingers pan/zoom; starting a pinch discards unfinished finger ink. Touch input is ignored while a pen gesture is active. This minimises accidental drawing but is not OS-level palm rejection.
- Select **Pan** to drag with a mouse or pen. Scroll pans; Ctrl/Command + scroll zooms at the pointer. Zoom buttons and **Fit content** help recover off-screen notes.
- **Stroke eraser** removes whole intersected strokes. Each gesture is one undo step; cancellation restores its preview.
- Use Undo/Redo buttons or Ctrl/Command+Z, Shift+Ctrl/Command+Z, and Ctrl/Command+Y while the drawing surface is focused. Text fields retain normal text undo.
- Real iPad Safari/PWA acceptance: check light/heavy pressure, dots, fast curves, palm placement, two-finger navigation, orientation changes, interrupted gestures, reload persistence, and visible ink lag on a long page. Automated input tests cannot establish actual Pencil latency or device palm behaviour.
