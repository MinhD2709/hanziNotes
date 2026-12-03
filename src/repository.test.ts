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
