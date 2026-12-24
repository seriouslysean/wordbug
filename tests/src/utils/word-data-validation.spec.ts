import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WordData } from '#types';

const ctx = vi.hoisted((): { words: Array<{ id: string; data: WordData }> } => ({
  words: [{
    id: '2025/20250121',
    data: {
      word: 'occasional',
      date: '20250121',
      adapter: 'wordnik',
      data: [{
        text: 'a rest',
        partOfSpeech: 'noun',
        references: [{ start: 2, end: 9, url: 'https://example.com/rest' }],
      }],
    },
  }],
}));

vi.mock('astro:content', () => ({
  getCollection: vi.fn(() => Promise.resolve(ctx.words)),
}));

describe('word collection loading', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('fails the build with the word and source id when stored data is invalid', async () => {
    await expect(import('#astro-utils/word-data-utils')).rejects.toThrow(
      'Invalid word data for "occasional" in 2025/20250121',
    );
  });

  // Astro publishes one of the two pages and only warns about the other
  it.each([
    ['one spelt with accents', 'r\u00e9sum\u00e9', '20250102'],
    ['the same word and date in a second file', 'resume', '20250101'],
  ])('fails the build with both words and their dates when two share an address: %s', async (_case, word, date) => {
    const data: WordData['data'] = [{ text: 'a definition', partOfSpeech: 'noun' }];
    ctx.words = [
      { id: '2025/a.json', data: { word, date, adapter: 'manual', data } },
      { id: '2025/b.json', data: { word: 'resume', date: '20250101', adapter: 'manual', data } },
    ];

    await expect(import('#astro-utils/word-data-utils')).rejects.toThrow(
      `"${word}" (${date}) and "resume" (20250101) share the address /word/resume`,
    );
  });

  // The CLI tools read the stored date and name a card after it, so a page
  // dated by its file name pointed at a card that was never drawn
  it('dates a word by its record, whatever its file is called', async () => {
    const data: WordData['data'] = [{ text: 'a definition', partOfSpeech: 'noun' }];
    ctx.words = [
      { id: '2024/alpha', data: { word: 'alpha', date: '20240101', adapter: 'manual', data } },
      { id: '2024/20240105', data: { word: 'beta', date: '20240102', adapter: 'manual', data } },
    ];

    const { allWords } = await import('#astro-utils/word-data-utils');

    expect(allWords.map(({ word, date }) => [word, date])).toEqual([['beta', '20240102'], ['alpha', '20240101']]);
  });
});
