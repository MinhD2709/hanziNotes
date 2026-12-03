import { openDB, type DBSchema } from 'idb';
import type { Notebook, Page, Repository } from './model';
interface Schema extends DBSchema {
  notebooks: { key: string; value: Notebook };
  pages: { key: string; value: Page; indexes: { notebookId: string } };
}
export function createRepository(name = 'hanzi-notes'): Repository {
  const db = openDB<Schema>(name, 2, {
    async upgrade(db, oldVersion, _newVersion, transaction) {
      if (oldVersion < 1) {
        db.createObjectStore('notebooks', { keyPath: 'id' });
        db.createObjectStore('pages', { keyPath: 'id' }).createIndex(
          'notebookId',
          'notebookId',
        );
      }
      if (oldVersion < 2) {
        // Upgrade existing typed pages in the same version-change transaction.
        let cursor = await transaction.objectStore('pages').openCursor();
        while (cursor) {
          await cursor.update({
            ...cursor.value,
            schemaVersion: 2,
            strokes: cursor.value.strokes ?? [],
          });
          cursor = await cursor.continue();
        }
      }
    },
  });
  // Keep writes ordered, and allow subsequent saves even after one write fails.
  let queue = Promise.resolve();
  function write<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
  return {
    listNotebooks: async () => (await db).getAll('notebooks'),
    listPages: async (id) =>
      (await db).getAllFromIndex('pages', 'notebookId', id),
    createNotebook: (title) =>
      write(async () => {
        const now = new Date().toISOString();
        const notebook = {
          id: crypto.randomUUID(),
          title,
          createdAt: now,
          updatedAt: now,
        };
        await (await db).put('notebooks', notebook);
        return notebook;
      }),
    renameNotebook: (id, title) =>
      write(async () => {
        const database = await db;
        const tx = database.transaction('notebooks', 'readwrite');
        const notebook = await tx.store.get(id);
        if (!notebook) throw new Error('Notebook not found');
        await tx.store.put({
          ...notebook,
          title,
          updatedAt: new Date().toISOString(),
        });
        await tx.done;
      }),
    createPage: (notebookId, title) =>
      write(async () => {
        const database = await db;
        if (!(await database.get('notebooks', notebookId)))
          throw new Error('Notebook not found');
        const now = new Date().toISOString();
        const page: Page = {
          id: crypto.randomUUID(),
          notebookId,
          title,
          text: '',
          schemaVersion: 2,
          strokes: [],
          createdAt: now,
          updatedAt: now,
        };
        await database.put('pages', page);
        return page;
      }),
    savePage: (page) =>
      write(async () => {
        await (await db).put('pages', page);
      }),
  };
}
