import { describe, expect, it } from 'vitest';

import { getWordRedirects } from '#utils/word-addresses';

describe('getWordRedirects', () => {
  it('sends the address a word had without its accented letter to the page it has now', () => {
    const words = [{ word: 'ice cream', date: '20250101' }, { word: 'sacr\u00e9 bleu', date: '20250102' }];

    expect(getWordRedirects(words, '/blog')).toEqual({ '/word/sacr-bleu': '/blog/word/sacre-bleu/' });
  });

  it('leaves an address two words had to the word that had it first', () => {
    const words = [{ word: 'r\u00f4le', date: '20250101' }, { word: 'r\u00e2le', date: '20250102' }];

    expect(getWordRedirects(words, '/')).toEqual({ '/word/rle': '/word/role/' });
  });

  it.each([
    ['whose old address is the page of another word', ['caf\u00e9', 'caf']],
    ['that had no address but the word list\'s own', ['\u00e0']],
  ])('redirects no word %s', (_kind, words) => {
    expect(getWordRedirects(words.map(word => ({ word, date: '20250101' })), '/')).toEqual({});
  });
});
