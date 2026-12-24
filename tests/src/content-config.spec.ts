import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.doMock('astro:content', () => ({
  defineCollection: <T,>(config: T): T => config,
}));

const contentConfigUrl = pathToFileURL(path.join(process.cwd(), 'src', 'content.config.ts')).href;

describe('word content schema', () => {
  it('rejects blank words and invalid calendar dates', async () => {
    vi.stubGlobal('__WORD_DATA_PATH__', path.join(process.cwd(), 'data', 'demo', 'words'));
    const { collections } = await import(contentConfigUrl);
    const schema = collections.words.schema;
    const entry = {
      word: 'valid',
      date: '20250121',
      adapter: 'wordnik',
      data: [{ text: 'A definition', partOfSpeech: 'noun' }],
    };

    expect(schema.safeParse({ ...entry, word: '   ' }).success).toBe(false);
    expect(schema.safeParse({ ...entry, date: '20250230' }).success).toBe(false);
    expect(schema.safeParse({ ...entry, date: 'Jan 21, 2025' }).success).toBe(false);
    expect(schema.safeParse(entry).success).toBe(true);
  });
});

describe('word content loader', () => {
  const ctx = { root: '' };

  afterEach(() => {
    fs.rmSync(ctx.root, { recursive: true, force: true });
  });

  // Astro's own entry ID is 2025/a for both files, and it kept one of the two
  // words with a warning, so no page or check ever saw the other
  it('keeps the word of every file, also of two that differ only by an index', async () => {
    ctx.root = fs.mkdtempSync(path.join(os.tmpdir(), 'wotd-content-loader-'));
    fs.mkdirSync(path.join(ctx.root, '2025', 'a'), { recursive: true });
    fs.writeFileSync(path.join(ctx.root, '2025', 'a.json'), '{"word":"caf\u00e9"}');
    fs.writeFileSync(path.join(ctx.root, '2025', 'a', 'index.json'), '{"word":"r\u00f4le"}');
    vi.resetModules();
    vi.stubGlobal('__WORD_DATA_PATH__', ctx.root);
    const { collections } = await import(contentConfigUrl);
    const store = new Map<string, { data: { word: string } }>();
    const root = pathToFileURL(`${ctx.root}/`);

    await collections.words.loader.load({
      config: { root, srcDir: root },
      collection: 'words',
      logger: { warn: vi.fn(), error: vi.fn() },
      store: {
        keys: () => store.keys(),
        get: (id: string) => store.get(id),
        delete: (id: string) => store.delete(id),
        set: (entry: { id: string; data: { word: string } }) => store.set(entry.id, entry),
      },
      parseData: async ({ data }: { data: unknown }) => data,
      generateDigest: (contents: string) => contents,
      entryTypes: new Map([['.json', {
        getEntryInfo: async ({ contents }: { contents: string }) => ({ data: JSON.parse(contents) }),
      }]]),
    });

    expect([...store.values()].map(entry => entry.data.word).toSorted()).toEqual(['caf\u00e9', 'r\u00f4le']);
  });
});
