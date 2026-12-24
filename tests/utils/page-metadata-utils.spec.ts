import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { SUFFIX_DEFINITIONS } from '#constants/stats';
import type { WordData } from '#types';
import {
  createPageMetadataLookup,
  getAllPageMetadata,
  getDefinition,
  getPageMetadata,
  getPageTitle,
} from '#utils/page-metadata-utils';
import { t, tp } from '#utils/i18n-utils';
import { getLetterStats } from '#utils/word-stats-utils';

declare const mockEnv: Record<string, string | boolean | undefined>;

vi.mock('#utils/word-stats-utils', async importOriginal => {
  const actual = await importOriginal<typeof import('#utils/word-stats-utils')>();
  return {
    ...actual,
    getChronologicalMilestones: vi.fn(actual.getChronologicalMilestones),
    getLetterPatternStats: vi.fn(actual.getLetterPatternStats),
    getLetterStats: vi.fn(actual.getLetterStats),
    getPatternStats: vi.fn(actual.getPatternStats),
    getWordEndingStats: vi.fn(actual.getWordEndingStats),
  };
});

// The suite-wide setup swaps the locale for a small fixture; page titles and
// descriptions are the real locale's, so this file reads the real one.
vi.mock('#locales/en.json', async importOriginal => importOriginal());

// Test data
const makeWord = (word: string, date: string): WordData => ({
  word,
  date,
  adapter: 'test',
  data: [{ text: 'definition' }],
});

const mockWords = [
  makeWord('test', '20240101'),
  makeWord('example', '20240102'),
  makeWord('sample', '20240103'),
];

describe('page-metadata-utils', () => {
  it('reuses corpus stats for a lookup while custom datasets stay fresh', () => {
    const words = [makeWord('test', '20240101')];
    const lookup = createPageMetadataLookup(words);

    lookup('/stats');
    lookup('/stats/word-facts');

    expect(vi.mocked(getLetterStats)).toHaveBeenCalledTimes(1);
    const customWords = [makeWord('one', '20240101')];
    expect(getPageMetadata('/word', customWords).secondaryText).toBe(tp('common.words', 1));
    customWords.push(makeWord('two', '20240102'));
    expect(getPageMetadata('/word', customWords).secondaryText).toBe(tp('common.words', 2));
  });

  it('computes a dataset\'s stats once however many stats pages are looked up', () => {
    vi.mocked(getLetterStats).mockClear();
    const lookup = createPageMetadataLookup(mockWords);

    lookup('/stats/palindromes');
    lookup('/stats/double-letters');
    lookup('/stats/most-common-letter');

    expect(vi.mocked(getLetterStats)).toHaveBeenCalledTimes(1);

    vi.mocked(getLetterStats).mockClear();
    getAllPageMetadata(mockWords);

    expect(vi.mocked(getLetterStats)).toHaveBeenCalledTimes(1);
  });

  describe('getPageMetadata', () => {
    it('titles the most common letter page with the letter the page lists', () => {
      // 'i' has the most occurrences; 'a' is in the most words, and the page
      // lists words containing its letter, so the title must say "A".
      const disagreeing = [
        makeWord('mississippi', '20240101'),
        makeWord('bat', '20240102'),
        makeWord('cat', '20240103'),
      ];

      const metadata = getPageMetadata('/stats/most-common-letter', disagreeing);

      expect(metadata.title).toBe('Words with "A" (Most Common Letter)');
    });

    it('returns metadata for static pages', () => {
      const metadata = getPageMetadata('/word', mockWords);
      expect(metadata).toEqual({
        title: t('words.heading'),
        description: t('words.description'),
        category: 'pages',
        secondaryText: tp('common.words', 3),
      });
    });

    it('returns metadata for stats page', () => {
      const metadata = getPageMetadata('/stats', mockWords);
      expect(metadata).toEqual({
        title: t('stats.heading'),
        description: t('stats.description'),
        category: 'pages',
        secondaryText: t('stats.subheading'),
      });
    });

    it('returns metadata for the parts of speech stats page', () => {
      const metadata = getPageMetadata('/stats/parts-of-speech', mockWords);
      expect(metadata).toEqual({
        title: t('stats.parts_of_speech_heading'),
        description: t('stats.parts_of_speech_description'),
        category: 'pages',
      });
    });

    it('returns dynamic metadata for stats pages with counts', () => {
      const metadata = getPageMetadata('/stats/words-ending-ly', mockWords);
      expect(metadata.title).toBe(SUFFIX_DEFINITIONS.ly.title);
      expect(metadata.category).toBe('stats');
      expect(metadata.description).toBe(SUFFIX_DEFINITIONS.ly.metaDescription(0));
      expect(metadata.secondaryText).toBe(tp('common.words', 0));
    });

    it('returns metadata for dynamic year pages', () => {
      const metadata = getPageMetadata('/browse/2024', mockWords);
      expect(metadata).toHaveProperty('title', '2024');
      expect(metadata).toHaveProperty('category', 'pages');
      expect(metadata).toHaveProperty('description');
      expect(metadata.description).toContain('2024');
      expect(typeof metadata.description).toBe('string');
    });

    it('returns metadata for dynamic month pages', () => {
      const metadata = getPageMetadata('/browse/2024/january', mockWords);
      expect(metadata).toEqual({
        title: 'January 2024',
        description: 'Words from January 2024.',
        category: 'pages',
        secondaryText: 'Words in',
      });
    });

    it('returns metadata for length index page', () => {
      const metadata = getPageMetadata('/browse/length', mockWords);
      expect(metadata).toEqual({
        title: t('words.by_length_heading'),
        description: t('words.by_length_description'),
        category: 'pages',
        secondaryText: tp('common.words', 3),
      });
    });

    it('returns metadata for individual length pages', () => {
      const metadata = getPageMetadata('/browse/length/8', mockWords);
      expect(metadata).toEqual({
        title: '8-Letter Words',
        description: 'Words containing exactly 8 letters.',
        category: 'pages',
        secondaryText: tp('common.words', 0),
      });
    });

    it('returns metadata for dynamic length pages', () => {
      const metadata = getPageMetadata('/browse/length/4', mockWords);
      expect(metadata).toEqual({
        title: '4-Letter Words',
        description: 'Words containing exactly 4 letters.',
        category: 'pages',
        secondaryText: tp('common.words', 1),
      });
    });

    it('returns metadata for 404 page', () => {
      const metadata = getPageMetadata('/404', mockWords);
      expect(metadata).toEqual({
        title: t('error.heading'),
        description: t('error.description'),
        category: 'pages',
        secondaryText: undefined,
        partOfSpeech: 'noun',
      });
    });

    it('returns fallback metadata for unknown paths', () => {
      const metadata = getPageMetadata('unknown-path', mockWords);
      expect(metadata).toEqual({
        title: 'Unknown Page',
        description: '',
        category: 'unknown',
        secondaryText: undefined,
      });
    });

    it('throws error for undefined pathname', () => {
      // @ts-expect-error undefined is a deliberate invalid runtime input.
      expect(() => getPageMetadata()).toThrow('getPageMetadata: path is required');
    });
  });

  describe('getAllPageMetadata', () => {
    it('returns all static and dynamic pages', () => {
      const allPages = getAllPageMetadata(mockWords);

      expect(Array.isArray(allPages)).toBe(true);
      expect(allPages.length).toBeGreaterThan(0);

      // Should include static pages
      const wordsPage = allPages.find(page => page.path === '/word');
      expect(wordsPage).toBeDefined();
      expect(wordsPage?.title).toBe(t('words.heading'));
    });

    it('excludes root path from results', () => {
      const allPages = getAllPageMetadata(mockWords);
      const rootPage = allPages.find(page => page.path === '');
      expect(rootPage).toBeUndefined();
    });

    it('ensures all pages have required properties', () => {
      const allPages = getAllPageMetadata(mockWords);

      allPages.forEach(page => {
        expect(page).toHaveProperty('path');
        expect(page).toHaveProperty('title');
        expect(page).toHaveProperty('description');
        expect(page).toHaveProperty('category');
        expect(page).toHaveProperty('secondaryText');
        expect(['pages', 'stats'].includes(page.category)).toBe(true);
      });
    });

    it('includes year and length pages', () => {
      const allPages = getAllPageMetadata(mockWords);
      expect(allPages.find(page => page.path === '/browse/2024')).toBeDefined();
      expect(allPages.find(page => page.path === '/browse/length')).toBeDefined();
      expect(allPages.find(page => page.path === '/browse/length/4')).toBeDefined();
    });
  });

  describe('getPageMetadata wrapper', () => {
    it('handles BASE_PATH prefixes', async () => {
      mockEnv.BASE_PATH = '/vocab';
      // Reset modules so the wrapper re-reads BASE_PATH instead of a value
      // cached by an earlier test file (the suite runs files in parallel).
      vi.resetModules();
      const { getPageMetadata: getPageMetadataWrapper } = await import(
        '#astro-utils/page-metadata'
      );
      const metadata = getPageMetadataWrapper('/vocab/stats');
      expect(metadata).toEqual({
        title: t('stats.heading'),
        description: t('stats.description'),
        category: 'pages',
        secondaryText: t('stats.subheading'),
      });
    });

    it('handles BASE_PATH with different case and trailing slash', async () => {
      mockEnv.BASE_PATH = '/Vocab/';
      vi.resetModules();
      const { getPageMetadata: getPageMetadataWrapper } = await import(
        '#astro-utils/page-metadata'
      );
      const metadata = getPageMetadataWrapper('/Vocab/stats');
      expect(metadata).toEqual({
        title: t('stats.heading'),
        description: t('stats.description'),
        category: 'pages',
        secondaryText: t('stats.subheading'),
      });
    });
  });

  describe('getDefinition', () => {
    it('returns the value for an existing key', () => {
      expect(getDefinition({ a: 1, b: 2 }, 'b')).toBe(2);
    });

    it('throws for a missing key', () => {
      expect(() => getDefinition({ a: 1 }, 'missing')).toThrow(
        'Missing definition for key: missing',
      );
    });
  });

  describe('getPageTitle', () => {
    it.each([
      ['an empty path', '', 'Unknown Page'],
      ['a known static path', '/word', t('words.heading')],
      ['the parts of speech stats path', '/stats/parts-of-speech', t('stats.parts_of_speech_heading')],
      ['a word-detail path', '/word/example', 'example'],
      ['a year path', '/browse/2024', '2024'],
      ['a month path (capitalized)', '/browse/2024/january', 'January'],
      ['a length path', '/browse/length/5', '5-Letter Words'],
      ['a letter path (uppercased)', '/browse/letter/a', 'A'],
      ['a part-of-speech path', '/browse/part-of-speech/noun', 'Noun'],
      ['a month path with an unknown month slug', '/browse/2024/notamonth', 'Unknown Page'],
      ['an unrecognized path', '/totally/unknown', 'Unknown Page'],
    ])('titles %s', (_label, path, title) => {
      expect(getPageTitle(path)).toBe(title);
    });

    it('returns Unknown Page for an unsupported part of speech', () => {
      expect(getPageTitle('/browse/part-of-speech/idiom')).toBe('Unknown Page');
      expect(getPageMetadata('/browse/part-of-speech/idiom', mockWords)).toEqual({
        title: 'Unknown Page',
        description: '',
        category: 'unknown',
        secondaryText: undefined,
      });
    });
  });

  describe('getPageMetadata dynamic paths', () => {
    it('returns metadata for a word-detail page', () => {
      expect(getPageMetadata('/word/example', mockWords)).toEqual({
        title: 'example',
        description: 'Definition and meaning of example.',
        category: 'pages',
      });
    });

    it('describes the abbreviation page as a lexical label, not a sentence role', () => {
      const metadata = getPageMetadata('/browse/part-of-speech/abbreviation', mockWords);
      expect(metadata.description).toBe(t('words.abbreviation_words_description'));
    });

    it('returns metadata for a part-of-speech page', () => {
      const metadata = getPageMetadata('/browse/part-of-speech/noun', mockWords);
      expect(metadata.title).toBe('Noun');
      expect(metadata.category).toBe('pages');
      expect(metadata.description).toContain('noun');
      expect(metadata.secondaryText).toBe(tp('common.words', 0));
    });

    it('returns home metadata for the root path', () => {
      const metadata = getPageMetadata('/', mockWords);
      expect(metadata.title).toBe(t('home.heading'));
      expect(metadata.category).toBe('pages');
      expect(metadata.secondaryText).toBeUndefined();
    });

    it('names the current word in the home description', () => {
      const currentWord = makeWord('pb&j', '20240103');
      expect(getPageMetadata('/', mockWords, currentWord).description).toBe('Today\'s word is "pb&j".');
      expect(createPageMetadataLookup(mockWords)('/', currentWord).description).toBe('Today\'s word is "pb&j".');
    });

    it('leaves the home description empty when there is no current word', () => {
      expect(getPageMetadata('/', mockWords).description).toBe('');
      expect(getPageMetadata('/', [], null).description).toBe('');
    });

    it('falls back to Unknown Page for a month path with an unknown month slug', () => {
      expect(getPageMetadata('/browse/2024/notamonth', mockWords)).toEqual({
        title: 'Unknown Page',
        description: '',
        category: 'unknown',
        secondaryText: undefined,
      });
    });
  });
});
