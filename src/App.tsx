import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { createRepository } from './repository';
import type { Notebook, Page } from './model';
const HandwritingCanvas = lazy(() =>
  import('./handwriting/HandwritingCanvas').then((module) => ({
    default: module.HandwritingCanvas,
  })),
);
const repository = createRepository();
type Status = 'Saving…' | 'Saved locally' | 'Save failed';
function route() {
  const parts = location.pathname.split('/');
  return { notebook: parts[2] || '', page: parts[4] || '' };
}
export function App() {
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [pages, setPages] = useState<Page[]>([]);
  const [selection, setSelection] = useState(route);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [statuses, setStatuses] = useState<Record<string, Status>>({});
  const revisions = useRef<Record<string, number>>({});
  const drafts = useRef<Record<string, Page>>({});
  const [form, setForm] = useState<'notebook' | 'page' | 'rename' | null>(null);
  const [name, setName] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (form) dialogRef.current?.showModal();
  }, [form]);
  const [busy, setBusy] = useState(false);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  const notebook = notebooks.find((n) => n.id === selection.notebook);
  const page = pages.find(
    (p) => p.id === selection.page && p.notebookId === notebook?.id,
  );
  const notebookPages = pages.filter((p) => p.notebookId === notebook?.id);
  const pending = Object.values(statuses).some(
    (status) => status !== 'Saved locally',
  );
  async function load() {
    try {
      const books = await repository.listNotebooks();
      const loaded = (
        await Promise.all(books.map((book) => repository.listPages(book.id)))
      ).flat();
      setNotebooks(books);
      setPages(loaded);
      setReady(true);
      setError('');
    } catch {
      setError(
        'Local storage could not be opened. Please allow browser storage and retry.',
      );
    }
  }
  useEffect(() => {
    void load();
    const pop = () => setSelection(route());
    const connectivity = () => setOnline(navigator.onLine);
    addEventListener('popstate', pop);
    addEventListener('online', connectivity);
    addEventListener('offline', connectivity);
    return () => {
      removeEventListener('popstate', pop);
      removeEventListener('online', connectivity);
      removeEventListener('offline', connectivity);
    };
  }, []);
  useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [pending]);
  function navigate(notebookId: string, pageId = '') {
    history.pushState(
      null,
      '',
      `/notebooks/${notebookId}${pageId ? `/pages/${pageId}` : ''}`,
    );
    setSelection({ notebook: notebookId, page: pageId });
    setDrawer(false);
  }
  function save(updated: Page) {
    drafts.current[updated.id] = updated;
    // A completed older save must not mark a newer draft as saved.
    const revision = (revisions.current[updated.id] || 0) + 1;
    revisions.current[updated.id] = revision;
    setStatuses((s) => ({ ...s, [updated.id]: 'Saving…' }));
    void repository
      .savePage(updated)
      .then(() => {
        if (revisions.current[updated.id] === revision)
          setStatuses((s) => ({ ...s, [updated.id]: 'Saved locally' }));
      })
      .catch(() => {
        if (revisions.current[updated.id] === revision)
          setStatuses((s) => ({ ...s, [updated.id]: 'Save failed' }));
      });
  }
  function edit(patch: Partial<Pick<Page, 'title' | 'text' | 'strokes'>>) {
    if (!page) return;
    const updated = {
      ...(drafts.current[page.id] ?? page),
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    setPages((all) => all.map((p) => (p.id === updated.id ? updated : p)));
    save(updated);
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      if (form === 'notebook') {
        const book = await repository.createNotebook(name.trim());
        setNotebooks((all) => [...all, book]);
        navigate(book.id);
      } else if (form === 'page' && notebook) {
        const added = await repository.createPage(notebook.id, name.trim());
        setPages((all) => [...all, added]);
        navigate(notebook.id, added.id);
      } else if (form === 'rename' && notebook) {
        await repository.renameNotebook(notebook.id, name.trim());
        setNotebooks((all) =>
          all.map((n) =>
            n.id === notebook.id ? { ...n, title: name.trim() } : n,
          ),
        );
      }
      setForm(null);
      setName('');
      setError('');
    } catch {
      setError(
        'Could not save this change. Your existing notes are unchanged. Please retry.',
      );
    } finally {
      setBusy(false);
    }
  }
  function openForm(kind: 'notebook' | 'page' | 'rename') {
    setName(kind === 'rename' ? notebook?.title || '' : '');
    setForm(kind);
  }
  return (
    <div className="app">
      <header className="mobile-header">
        <button
          onClick={() => setDrawer(!drawer)}
          aria-expanded={drawer}
          aria-controls="navigation"
        >
          ☰ <span>Notebooks</span>
        </button>
        <strong>hanziNotes</strong>
      </header>
      {drawer && (
        <button
          className="scrim"
          aria-label="Close navigation"
          onClick={() => setDrawer(false)}
        />
      )}
      <aside id="navigation" className={`sidebar ${drawer ? 'open' : ''}`}>
        <a className="brand" href="/">
          字{' '}
          <span>
            hanziNotes<small>MAKE ROOM TO LEARN</small>
          </span>
        </a>
        <div className="section-label">YOUR LIBRARY</div>
        <div className="library-heading">
          <h2>Notebooks</h2>
          <button
            aria-label="Create notebook"
            onClick={() => openForm('notebook')}
            disabled={!ready}
          >
            +
          </button>
        </div>
        <nav aria-label="Notebooks">
          {notebooks.map((book) => (
            <button
              key={book.id}
              className={`notebook ${book.id === notebook?.id ? 'active' : ''}`}
              onClick={() => navigate(book.id)}
            >
              <span aria-hidden="true">▤</span>
              {book.title}
            </button>
          ))}
        </nav>
        {ready && !notebooks.length && (
          <p className="muted">
            Your next idea starts here. Create your first notebook.
          </p>
        )}
        <div className="sidebar-footer">
          <span className="local-badge">
            {online ? 'Local workspace' : 'Working offline'}
          </span>
          <p>
            Notes are saved in this browser.
            <br />
            Cloud sync is coming later.
          </p>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <span>
            Workspace <span className="slash">/</span>{' '}
            {notebook?.title || 'Your notebooks'}
          </span>
          <span className="pill">PERSONAL</span>
        </header>
        {error && (
          <div role="alert" className="banner">
            {error}{' '}
            {!ready && <button onClick={() => void load()}>Retry</button>}
            <button aria-label="Dismiss error" onClick={() => setError('')}>
              ×
            </button>
          </div>
        )}
        {Object.values(statuses).includes('Save failed') && (
          <div role="alert" className="banner">
            Some changes are only in memory. Keep this tab open.
            <button
              onClick={() =>
                Object.entries(statuses).forEach(([id, status]) => {
                  if (status === 'Save failed') save(drafts.current[id]);
                })
              }
            >
              Retry saves
            </button>
          </div>
        )}
        {needRefresh && (
          <div className="banner">
            An app update is ready.
            <button
              disabled={pending}
              onClick={() => void updateServiceWorker(true)}
            >
              Save and reload
            </button>
            {pending && <span>Waiting for notes to save.</span>}
          </div>
        )}
        {!ready ? (
          <div className="empty">
            <h1>Opening your workspace…</h1>
          </div>
        ) : !notebook ? (
          <div className="empty">
            <div className="empty-icon">▤</div>
            <p className="eyebrow">A SPACE FOR YOUR THINKING</p>
            <h1>Your ideas belong here.</h1>
            <p>
              Start a notebook. Capture a thought.
              <br />
              Build a little knowledge, every day.
            </p>
            <button className="primary" onClick={() => openForm('notebook')}>
              Create a notebook
            </button>
            {selection.notebook && (
              <p role="status">
                This notebook is not available in this browser.
              </p>
            )}
          </div>
        ) : (
          <div className="workspace">
            <section className="page-list" aria-label="Notebook pages">
              <div className="section-label">NOTEBOOK</div>
              <h1>{notebook.title}</h1>
              <button
                className="text-button"
                onClick={() => openForm('rename')}
              >
                Rename notebook
              </button>
              <button className="new-page" onClick={() => openForm('page')}>
                + New page
              </button>
              <div className="section-label">
                PAGES · {notebookPages.length}
              </div>
              {notebookPages.map((p) => (
                <button
                  key={p.id}
                  className={`page-item ${p.id === page?.id ? 'selected' : ''}`}
                  onClick={() => navigate(notebook.id, p.id)}
                >
                  <strong>{p.title || 'Untitled page'}</strong>
                  <span>{p.text.slice(0, 70) || 'A fresh page'}</span>
                  {statuses[p.id] === 'Save failed' && (
                    <span>Unsaved changes</span>
                  )}
                </button>
              ))}
            </section>
            {page ? (
              <section className="editor" aria-label="Page editor">
                <div className="editor-meta">
                  <span>NOTEBOOK PAGE</span>
                  <span role="status">
                    {statuses[page.id] || 'Saved locally'}
                  </span>
                </div>
                <input
                  className="page-title"
                  aria-label="Page title"
                  value={page.title}
                  maxLength={160}
                  onChange={(event) => edit({ title: event.target.value })}
                />
                <Suspense
                  fallback={<p role="status">Loading writing tools…</p>}
                >
                  <HandwritingCanvas
                    key={page.id}
                    strokes={page.strokes}
                    onChange={(strokes) => edit({ strokes })}
                  />
                </Suspense>
                <details className="typed-notes">
                  <summary>Typed notes</summary>
                  <textarea
                    aria-label="Page notes"
                    placeholder="Add a typed note alongside your handwriting…"
                    value={page.text}
                    onChange={(event) => edit({ text: event.target.value })}
                  />
                </details>
              </section>
            ) : (
              <section className="empty page-empty">
                <div className="empty-icon">＋</div>
                <h2>
                  {selection.page ? 'Page unavailable' : 'Make a fresh start.'}
                </h2>
                <p>
                  {selection.page
                    ? 'Choose a page from this notebook.'
                    : 'Add a page for your next thought, lesson, or idea.'}
                </p>
                <button className="primary" onClick={() => openForm('page')}>
                  Create a page
                </button>
              </section>
            )}
          </div>
        )}
      </main>
      {form && (
        <div className="modal-backdrop">
          <dialog
            ref={dialogRef}
            aria-labelledby="form-title"
            onCancel={() => setForm(null)}
          >
            <form onSubmit={submit}>
              <h2 id="form-title">
                {form === 'notebook'
                  ? 'Create a notebook'
                  : form === 'page'
                    ? 'Create a page'
                    : 'Rename notebook'}
              </h2>
              <label>
                Name
                <input
                  autoFocus
                  required
                  maxLength={160}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <div className="dialog-actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setForm(null)}
                >
                  Cancel
                </button>
                <button className="primary" disabled={busy || !name.trim()}>
                  {busy
                    ? 'Saving…'
                    : form === 'rename'
                      ? 'Save name'
                      : 'Create'}
                </button>
              </div>
            </form>
          </dialog>
        </div>
      )}
    </div>
  );
}
