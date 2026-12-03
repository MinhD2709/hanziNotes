import type { Stroke } from './handwriting/types';

export interface Notebook {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}
export interface Page {
  id: string;
  notebookId: string;
  title: string;
  text: string;
  schemaVersion: 2;
  strokes: Stroke[];
  createdAt: string;
  updatedAt: string;
}
export interface Repository {
  listNotebooks(): Promise<Notebook[]>;
  listPages(notebookId: string): Promise<Page[]>;
  createNotebook(title: string): Promise<Notebook>;
  renameNotebook(id: string, title: string): Promise<void>;
  createPage(notebookId: string, title: string): Promise<Page>;
  savePage(page: Page): Promise<void>;
}
