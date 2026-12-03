import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createRepository } from './repository';
describe('notebook persistence', () => {
  it('keeps pages scoped to their notebook and survives reopening', async () => {
    const name = crypto.randomUUID();
    const repo = createRepository(name);
    const first = await repo.createNotebook('中文');
    const second = await repo.createNotebook('Other');
    const page = await repo.createPage(first.id, 'Lesson');
    await repo.savePage({ ...page, text: '你好，世界' });
    await repo.renameNotebook(first.id, 'Chinese notes');
    const reopened = createRepository(name);
    expect((await reopened.listPages(first.id))[0].text).toBe('你好，世界');
    expect(await reopened.listPages(second.id)).toEqual([]);
    expect(
      (await reopened.listNotebooks()).find((n) => n.id === first.id)?.title,
    ).toBe('Chinese notes');
  });
  it('serializes rapid saves and recovers after a failed operation', async () => {
    const repo = createRepository(crypto.randomUUID());
    const book = await repo.createNotebook('Notes');
    const first = await repo.createPage(book.id, 'One');
    const second = await repo.createPage(book.id, 'Two');
    await expect(repo.renameNotebook('missing', 'No')).rejects.toThrow();
    await Promise.all([
      repo.savePage({ ...first, text: 'old' }),
      repo.savePage({ ...second, text: 'separate' }),
      repo.savePage({ ...first, text: 'latest' }),
    ]);
    const pages = await repo.listPages(book.id);
    expect(pages.find((p) => p.id === first.id)?.text).toBe('latest');
    expect(pages.find((p) => p.id === second.id)?.text).toBe('separate');
  });
  it('does not create orphaned pages', async () => {
    const repo = createRepository(crypto.randomUUID());
    await expect(repo.createPage('missing', 'Orphan')).rejects.toThrow(
      'Notebook not found',
    );
  });
});

describe('handwriting storage', () => {
  it('persists editable strokes, pressure and typed notes together', async () => {
    const name = crypto.randomUUID();
    const repo = createRepository(name);
    const book = await repo.createNotebook('Ink');
    const page = await repo.createPage(book.id, 'Page');
    const strokes = [
      {
        id: 'stroke-one',
        points: [{ x: -120, y: 60, pressure: 0.27 }],
        color: '#243c36',
        size: 4,
        simulatePressure: false,
        bounds: { minX: -124, minY: 56, maxX: -116, maxY: 64 },
      },
    ];
    await repo.savePage({ ...page, text: '保留', strokes });
    const [saved] = await createRepository(name).listPages(book.id);
    expect(saved.strokes).toEqual(strokes);
    expect(saved.text).toBe('保留');
    expect(saved.schemaVersion).toBe(2);
  });
  it('migrates the foundation database without losing typed content', async () => {
    const { openDB } = await import('idb');
    const name = crypto.randomUUID();
    const legacy = await openDB(name, 1, {
      upgrade(db) {
        db.createObjectStore('notebooks', { keyPath: 'id' });
        db.createObjectStore('pages', { keyPath: 'id' }).createIndex(
          'notebookId',
          'notebookId',
        );
      },
    });
    await legacy.put('notebooks', { id: 'book', title: 'Existing notebook' });
    await legacy.put('pages', {
      id: 'page',
      notebookId: 'book',
      title: 'Existing page',
      text: '你好',
      schemaVersion: 1,
      createdAt: '2026-12-04',
      updatedAt: '2026-12-04',
    });
    legacy.close();
    const [page] = await createRepository(name).listPages('book');
    expect(page).toMatchObject({
      id: 'page',
      title: 'Existing page',
      text: '你好',
      schemaVersion: 2,
      strokes: [],
    });
  });
});
