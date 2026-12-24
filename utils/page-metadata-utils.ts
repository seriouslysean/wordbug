import { BASE_PARTS_OF_SPEECH, isBasePartOfSpeech } from '#constants/parts-of-speech';
import { URL_PATTERNS, BASE_PATHS, BROWSE_PATHS, ROUTES, STATS_SLUGS } from '#constants/urls';

import type { WordData } from '#types';
import { MONTH_NAMES, monthSlugToNumber } from '#utils/date-utils';
import {
  DYNAMIC_STATS_DEFINITIONS,
  LETTER_PATTERN_DEFINITIONS,
  PATTERN_DEFINITIONS,
  SUFFIX_DEFINITIONS,
} from '#constants/stats';
import { t, tp } from '#utils/i18n-utils';
import {
  getAvailableLetters,
  getAvailableLengths,
  getAvailableMonths,
  getAvailablePartsOfSpeech,
  getAvailableYears,
  getWordsByYear,
  getWordsByLength,
  getWordsByLetter,
  getWordsByPartOfSpeech,
} from '#utils/word-data-utils';
import {
  getChronologicalMilestones,
  getCurrentStreakWords,
  getLetterPatternStats,
  getLetterStats,
  getLongestStreakWords,
  getPatternStats,
  getWordEndingStats,
} from '#utils/word-stats-utils';
import {
  getLengthUrl,
  getLetterUrl,
  getPartOfSpeechUrl,
} from '#utils/url-utils';

/**
 * Safely retrieve a value from a Record by key, throwing if missing.
 * Used for definition lookups where keys are known constants that always exist at runtime.
 */
export function getDefinition<T>(definitions: Record<string, T>, key: string): T {
  const def = definitions[key];
  if (def === undefined) {
    throw new Error(`Missing definition for key: ${key}`);
  }
  return def;
}

interface PrecomputedStats {
  endings: ReturnType<typeof getWordEndingStats>;
  letterPatterns: ReturnType<typeof getLetterPatternStats>;
  patternStats: ReturnType<typeof getPatternStats>;
  mostCommonLetter: string;
  leastCommonLetter: string;
  wordsWithMostCommon: WordData[];
  wordsWithLeastCommon: WordData[];
  milestones: ReturnType<typeof getChronologicalMilestones>;
}

function getStats(words: WordData[]): PrecomputedStats {
  const letterStats = getLetterStats(words);
  return {
    endings: getWordEndingStats(words),
    letterPatterns: getLetterPatternStats(words),
    patternStats: getPatternStats(words),
    mostCommonLetter: letterStats.mostCommon,
    leastCommonLetter: letterStats.leastCommon,
    wordsWithMostCommon: letterStats.wordsWithMostCommon,
    wordsWithLeastCommon: letterStats.wordsWithLeastCommon,
    milestones: getChronologicalMilestones(words),
  };
}

interface StaticPageMeta {
  type: 'static';
  title: string;
  description: string;
  category: string;
  secondaryText?: string | ((count: number) => string);
  partOfSpeech?: string;
}

interface HomepageMeta {
  type: 'home';
  title: string;
  description: (currentWord: string) => string;
  category: string;
  secondaryText?: string | ((count: number) => string);
}

interface StatsPageMeta {
  type: 'stats';
  title: string;
  description: (count: number) => string;
  category: string;
  secondaryText?: string | ((count: number) => string);
}
type PageMeta = StaticPageMeta | HomepageMeta | StatsPageMeta;

function createPageMetadata(stats: PrecomputedStats): Record<string, PageMeta> {

  // Create static pages using URL constants, preserving all i18n function calls
  const staticPages: Record<string, PageMeta> = {
    [BASE_PATHS.HOME]: {
      type: 'home',
      title: t('home.heading'),
      description: (currentWord: string): string => t('home.description', { word: currentWord }),
      category: 'pages',
    },
    [BASE_PATHS.WORD]: {
      type: 'static',
      title: t('words.heading'),
      description: t('words.description'),
      category: 'pages',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [BASE_PATHS.BROWSE]: {
      type: 'static',
      title: t('browse.heading'),
      description: t('browse.description'),
      category: 'pages',
      secondaryText: t('browse.subheading'),
    },
    [BROWSE_PATHS.LENGTH]: {
      type: 'static',
      title: t('words.by_length_heading'),
      description: t('words.by_length_description'),
      category: 'pages',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [BROWSE_PATHS.LETTER]: {
      type: 'static',
      title: t('words.by_letter_heading'),
      description: t('words.by_letter_description'),
      category: 'pages',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [BROWSE_PATHS.PART_OF_SPEECH]: {
      type: 'static',
      title: t('words.by_part_of_speech_heading'),
      description: t('words.by_part_of_speech_description'),
      category: 'pages',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [`${BROWSE_PATHS.BROWSE}/year`]: {
      type: 'static',
      title: 'Words by Year',
      description: 'Words grouped by year.',
      category: 'pages',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [BASE_PATHS.STATS]: {
      type: 'static',
      title: t('stats.heading'),
      description: t('stats.description'),
      category: 'pages',
      secondaryText: t('stats.subheading'),
    },
    [ROUTES.STAT(STATS_SLUGS.WORD_FACTS)]: {
      type: 'static',
      title: t('stats.word_facts_heading'),
      description: t('stats.word_facts_description'),
      category: 'pages',
    },
    [ROUTES.STAT(STATS_SLUGS.STREAKS)]: {
      type: 'static',
      title: t('stats.streaks_index_heading'),
      description: t('stats.streaks_index_description'),
      category: 'pages',
    },
    [ROUTES.STAT(STATS_SLUGS.LETTER_PATTERNS)]: {
      type: 'static',
      title: t('stats.letter_patterns_index_heading'),
      description: t('stats.letter_patterns_index_description'),
      category: 'pages',
    },
    [ROUTES.STAT(STATS_SLUGS.WORD_ENDINGS)]: {
      type: 'static',
      title: t('stats.word_endings_index_heading'),
      description: t('stats.word_endings_index_description'),
      category: 'pages',
    },
    [ROUTES.STAT(STATS_SLUGS.PARTS_OF_SPEECH)]: {
      type: 'static',
      title: t('stats.parts_of_speech_heading'),
      description: t('stats.parts_of_speech_description'),
      category: 'pages',
    },
    [BASE_PATHS.ATTRIBUTIONS]: {
      type: 'static',
      title: t('attributions.heading'),
      description: t('attributions.description'),
      category: 'pages',
    },
    [BASE_PATHS.NOT_FOUND]: {
      type: 'static',
      title: t('error.heading'),
      description: t('error.description'),
      category: 'pages',
      partOfSpeech: 'noun',
    },
  };

  // Stats pages with dynamic counts - using URL constants instead of hardcoded paths
  const statsPages: Record<string, PageMeta> = {
    [ROUTES.STAT(STATS_SLUGS.WORDS_ENDING_LY)]: {
      type: 'stats',
      title: SUFFIX_DEFINITIONS.ly.title,
      description: (count: number) => SUFFIX_DEFINITIONS.ly.metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.WORDS_ENDING_ING)]: {
      type: 'stats',
      title: SUFFIX_DEFINITIONS.ing.title,
      description: (count: number) => SUFFIX_DEFINITIONS.ing.metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.WORDS_ENDING_ED)]: {
      type: 'stats',
      title: SUFFIX_DEFINITIONS.ed.title,
      description: (count: number) => SUFFIX_DEFINITIONS.ed.metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.WORDS_ENDING_NESS)]: {
      type: 'stats',
      title: SUFFIX_DEFINITIONS.ness.title,
      description: (count: number) => SUFFIX_DEFINITIONS.ness.metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.WORDS_ENDING_FUL)]: {
      type: 'stats',
      title: SUFFIX_DEFINITIONS.ful.title,
      description: (count: number) => SUFFIX_DEFINITIONS.ful.metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.WORDS_ENDING_LESS)]: {
      type: 'stats',
      title: SUFFIX_DEFINITIONS.less.title,
      description: (count: number) => SUFFIX_DEFINITIONS.less.metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.DOUBLE_LETTERS)]: {
      type: 'stats',
      title: getDefinition(LETTER_PATTERN_DEFINITIONS, STATS_SLUGS.DOUBLE_LETTERS).title,
      description: (count: number) => getDefinition(LETTER_PATTERN_DEFINITIONS, STATS_SLUGS.DOUBLE_LETTERS).metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.SAME_START_END)]: {
      type: 'stats',
      title: getDefinition(LETTER_PATTERN_DEFINITIONS, STATS_SLUGS.SAME_START_END).title,
      description: (count: number) => getDefinition(LETTER_PATTERN_DEFINITIONS, STATS_SLUGS.SAME_START_END).metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.ALPHABETICAL_ORDER)]: {
      type: 'stats',
      title: getDefinition(LETTER_PATTERN_DEFINITIONS, STATS_SLUGS.ALPHABETICAL_ORDER).title,
      description: (count: number) => getDefinition(LETTER_PATTERN_DEFINITIONS, STATS_SLUGS.ALPHABETICAL_ORDER).metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.TRIPLE_LETTERS)]: {
      type: 'stats',
      title: getDefinition(LETTER_PATTERN_DEFINITIONS, STATS_SLUGS.TRIPLE_LETTERS).title,
      description: (count: number) => getDefinition(LETTER_PATTERN_DEFINITIONS, STATS_SLUGS.TRIPLE_LETTERS).metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.MOST_COMMON_LETTER)]: {
      type: 'stats',
      title: `Words with "${stats.mostCommonLetter.toUpperCase()}" (Most Common Letter)`,
      description: (count: number) => getDefinition(DYNAMIC_STATS_DEFINITIONS, STATS_SLUGS.MOST_COMMON_LETTER).metaDescription(count, stats.mostCommonLetter),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.LEAST_COMMON_LETTER)]: {
      type: 'stats',
      title: `Words with "${stats.leastCommonLetter.toUpperCase()}" (Least Common Letter)`,
      description: (count: number) => getDefinition(DYNAMIC_STATS_DEFINITIONS, STATS_SLUGS.LEAST_COMMON_LETTER).metaDescription(count, stats.leastCommonLetter),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.MILESTONE_WORDS)]: {
      type: 'stats',
      title: getDefinition(DYNAMIC_STATS_DEFINITIONS, STATS_SLUGS.MILESTONE_WORDS).title,
      description: (count: number) => getDefinition(DYNAMIC_STATS_DEFINITIONS, STATS_SLUGS.MILESTONE_WORDS).metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.PALINDROMES)]: {
      type: 'stats',
      title: getDefinition(LETTER_PATTERN_DEFINITIONS, STATS_SLUGS.PALINDROMES).title,
      description: (count: number) => getDefinition(LETTER_PATTERN_DEFINITIONS, STATS_SLUGS.PALINDROMES).metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.ALL_CONSONANTS)]: {
      type: 'stats',
      title: getDefinition(PATTERN_DEFINITIONS, STATS_SLUGS.ALL_CONSONANTS).title,
      description: (count: number) => getDefinition(PATTERN_DEFINITIONS, STATS_SLUGS.ALL_CONSONANTS).metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.ALL_VOWELS)]: {
      type: 'stats',
      title: getDefinition(PATTERN_DEFINITIONS, STATS_SLUGS.ALL_VOWELS).title,
      description: (count: number) => getDefinition(PATTERN_DEFINITIONS, STATS_SLUGS.ALL_VOWELS).metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.CURRENT_STREAK)]: {
      type: 'stats',
      title: getDefinition(DYNAMIC_STATS_DEFINITIONS, STATS_SLUGS.CURRENT_STREAK).title,
      description: (count: number) => getDefinition(DYNAMIC_STATS_DEFINITIONS, STATS_SLUGS.CURRENT_STREAK).metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
    [ROUTES.STAT(STATS_SLUGS.LONGEST_STREAK)]: {
      type: 'stats',
      title: getDefinition(DYNAMIC_STATS_DEFINITIONS, STATS_SLUGS.LONGEST_STREAK).title,
      description: (count: number) => getDefinition(DYNAMIC_STATS_DEFINITIONS, STATS_SLUGS.LONGEST_STREAK).metaDescription(count),
      category: 'stats',
      secondaryText: (count: number) => tp('common.words', count),
    },
  };

  return { ...staticPages, ...statsPages };
}

type CountMap = Record<string, (stats: PrecomputedStats) => number>;

const COUNT_FUNCTIONS: CountMap = {
  [ROUTES.STAT(STATS_SLUGS.WORDS_ENDING_LY)]: stats => stats.endings.ly.length,
  [ROUTES.STAT(STATS_SLUGS.WORDS_ENDING_ING)]: stats => stats.endings.ing.length,
  [ROUTES.STAT(STATS_SLUGS.WORDS_ENDING_ED)]: stats => stats.endings.ed.length,
  [ROUTES.STAT(STATS_SLUGS.WORDS_ENDING_NESS)]: stats => stats.endings.ness.length,
  [ROUTES.STAT(STATS_SLUGS.WORDS_ENDING_FUL)]: stats => stats.endings.ful.length,
  [ROUTES.STAT(STATS_SLUGS.WORDS_ENDING_LESS)]: stats => stats.endings.less.length,
  [ROUTES.STAT(STATS_SLUGS.DOUBLE_LETTERS)]: stats => stats.letterPatterns.doubleLetters.length,
  [ROUTES.STAT(STATS_SLUGS.SAME_START_END)]: stats => stats.letterPatterns.startEndSame.length,
  [ROUTES.STAT(STATS_SLUGS.ALPHABETICAL_ORDER)]: stats => stats.letterPatterns.alphabetical.length,
  [ROUTES.STAT(STATS_SLUGS.TRIPLE_LETTERS)]: stats => stats.letterPatterns.tripleLetters.length,
  [ROUTES.STAT(STATS_SLUGS.MOST_COMMON_LETTER)]: stats => stats.wordsWithMostCommon.length,
  [ROUTES.STAT(STATS_SLUGS.LEAST_COMMON_LETTER)]: stats => stats.wordsWithLeastCommon.length,
  [ROUTES.STAT(STATS_SLUGS.MILESTONE_WORDS)]: stats => stats.milestones.length,
  [ROUTES.STAT(STATS_SLUGS.ALL_CONSONANTS)]: stats => stats.patternStats.allConsonants.length,
  [ROUTES.STAT(STATS_SLUGS.ALL_VOWELS)]: stats => stats.patternStats.allVowels.length,
  [ROUTES.STAT(STATS_SLUGS.PALINDROMES)]: stats => stats.letterPatterns.palindromes.length,
};

const DYNAMIC_COUNT_FUNCTIONS: Record<string, (words: WordData[]) => number> = {
  [ROUTES.STAT(STATS_SLUGS.CURRENT_STREAK)]: words => getCurrentStreakWords(words).length,
  [ROUTES.STAT(STATS_SLUGS.LONGEST_STREAK)]: words => getLongestStreakWords(words).length,
};

function getCountForPath(path: string, words: WordData[], stats: PrecomputedStats): number {
  const countFn = COUNT_FUNCTIONS[path];

  if (countFn) {
    return countFn(stats);
  }

  const dynamicCountFn = DYNAMIC_COUNT_FUNCTIONS[path];
  if (dynamicCountFn) {
    return dynamicCountFn(words);
  }

  // Handle year pages using existing URL pattern
  const yearMatch = path.match(URL_PATTERNS.YEAR_PAGE);
  if (yearMatch && yearMatch[1]) {
    return getWordsByYear(yearMatch[1], words).length;
  }

  return 0;
}

/**
 * Standardized page metadata returned by getPageMetadata
 */
export interface PageMetadataResult {
  title: string;
  description: string;
  category: string;
  secondaryText?: string;
  partOfSpeech?: string;
}

// Lazily-initialized title map for lightweight breadcrumb lookups (no stats computation)
let cachedStaticTitles: Record<string, string> | null = null;

function getStaticTitles(): Record<string, string> {
  if (cachedStaticTitles) {
    return cachedStaticTitles;
  }

  const suffixSlugMap: Record<string, string> = {
    ed: STATS_SLUGS.WORDS_ENDING_ED,
    ing: STATS_SLUGS.WORDS_ENDING_ING,
    ly: STATS_SLUGS.WORDS_ENDING_LY,
    ness: STATS_SLUGS.WORDS_ENDING_NESS,
    ful: STATS_SLUGS.WORDS_ENDING_FUL,
    less: STATS_SLUGS.WORDS_ENDING_LESS,
  };

  // Spread order is override order: a later group wins a shared route
  cachedStaticTitles = {
    [BASE_PATHS.HOME]: t('home.heading'),
    [BASE_PATHS.WORD]: t('words.heading'),
    [BASE_PATHS.BROWSE]: t('browse.heading'),
    [BROWSE_PATHS.LENGTH]: t('words.by_length_heading'),
    [BROWSE_PATHS.LETTER]: t('words.by_letter_heading'),
    [BROWSE_PATHS.PART_OF_SPEECH]: t('words.by_part_of_speech_heading'),
    [`${BROWSE_PATHS.BROWSE}/year`]: 'Words by Year',
    [BASE_PATHS.STATS]: t('stats.heading'),
    [ROUTES.STAT(STATS_SLUGS.WORD_FACTS)]: t('stats.word_facts_heading'),
    [ROUTES.STAT(STATS_SLUGS.STREAKS)]: t('stats.streaks_index_heading'),
    [ROUTES.STAT(STATS_SLUGS.LETTER_PATTERNS)]: t('stats.letter_patterns_index_heading'),
    [ROUTES.STAT(STATS_SLUGS.WORD_ENDINGS)]: t('stats.word_endings_index_heading'),
    [ROUTES.STAT(STATS_SLUGS.PARTS_OF_SPEECH)]: t('stats.parts_of_speech_heading'),
    [BASE_PATHS.ATTRIBUTIONS]: t('attributions.heading'),
    [BASE_PATHS.NOT_FOUND]: t('error.heading'),

    // Build stats titles from definition objects
    ...Object.fromEntries(Object.entries(LETTER_PATTERN_DEFINITIONS).map(([slug, def]): [string, string] => [ROUTES.STAT(slug), def.title])),
    ...Object.fromEntries(Object.entries(PATTERN_DEFINITIONS).map(([slug, def]): [string, string] => [ROUTES.STAT(slug), def.title])),
    ...Object.fromEntries(
      Object.entries(SUFFIX_DEFINITIONS).flatMap(([suffix, def]): Array<[string, string]> => {
        const slug = suffixSlugMap[suffix];
        return slug ? [[ROUTES.STAT(slug), def.title]] : [];
      }),
    ),
    ...Object.fromEntries(Object.entries(DYNAMIC_STATS_DEFINITIONS).map(([slug, def]): [string, string] => [ROUTES.STAT(slug), def.title])),
  };

  return cachedStaticTitles;
}

/**
 * Get just the title for a page path without computing stats.
 * Use this for breadcrumbs and other contexts where only the title is needed.
 * @param path - The page path
 * @returns Page title string
 */
export function getPageTitle(path: string): string {
  if (!path) {
    return 'Unknown Page';
  }

  // Check static title map first
  const staticTitle = getStaticTitles()[path];
  if (staticTitle) {
    return staticTitle;
  }

  // Handle dynamic patterns
  const wordMatch = path.match(URL_PATTERNS.WORD_DETAIL);
  if (wordMatch && wordMatch[1]) {
    return wordMatch[1];
  }

  const yearMatch = path.match(URL_PATTERNS.YEAR_PAGE);
  if (yearMatch && yearMatch[1]) {
    return yearMatch[1];
  }

  const monthMatch = path.match(URL_PATTERNS.MONTH_PAGE);
  if (monthMatch && monthMatch[2]) {
    const monthNumber = monthSlugToNumber(monthMatch[2]);
    if (monthNumber) {
      const name = MONTH_NAMES[monthNumber - 1];
      return name ? name.charAt(0).toUpperCase() + name.slice(1) : '';
    }
  }

  const lengthMatch = path.match(URL_PATTERNS.LENGTH_PAGE);
  if (lengthMatch && lengthMatch[1]) {
    return t('words.length_words', { length: parseInt(lengthMatch[1], 10) });
  }

  const letterMatch = path.match(URL_PATTERNS.LETTER_PAGE);
  if (letterMatch && letterMatch[1]) {
    return letterMatch[1].toUpperCase();
  }

  const partOfSpeechMatch = path.match(URL_PATTERNS.PART_OF_SPEECH_PAGE);
  if (partOfSpeechMatch && partOfSpeechMatch[1] && isBasePartOfSpeech(partOfSpeechMatch[1])) {
    return t(`parts_of_speech.${partOfSpeechMatch[1]}`);
  }

  return 'Unknown Page';
}

/**
 * What every page of one dataset shares: its stats, computed once, and the
 * page definitions built from them.
 */
interface PreparedMetadata {
  pages: Record<string, PageMeta>;
  stats: PrecomputedStats;
}

function prepareMetadata(words: WordData[]): PreparedMetadata {
  const stats = getStats(words);
  return { pages: createPageMetadata(stats), stats };
}

/**
 * Get metadata for a specific page path
 * @param path - The page path to get metadata for
 * @param words - Word dataset to evaluate
 * @param prepared - The dataset's prepared metadata, when the caller holds it
 * @returns Page metadata object
 */
function getPageMetadataForMap(
  path: string,
  words: WordData[],
  prepared?: PreparedMetadata,
  currentWord?: WordData | null,
): PageMetadataResult {
  if (!path) {
    throw new Error('getPageMetadata: path is required');
  }

  // Handle dynamic word pages
  const wordMatch = path.match(URL_PATTERNS.WORD_DETAIL);
  if (wordMatch && wordMatch[1]) {
    const word = wordMatch[1];
    return {
      title: word,
      description: `Definition and meaning of ${word}.`,
      category: 'pages' as const,
    };
  }

  // Handle dynamic year pages
  const yearMatch = path.match(URL_PATTERNS.YEAR_PAGE);
  if (yearMatch && yearMatch[1]) {
    const year = yearMatch[1];
    return {
      title: year,
      description: `Words from ${year}, organized by month.`,
      category: 'pages' as const,
      secondaryText: 'Words in',
    };
  }

  // Handle dynamic month pages
  const monthMatch = path.match(URL_PATTERNS.MONTH_PAGE);
  if (monthMatch && monthMatch[1] && monthMatch[2]) {
    const year = monthMatch[1];
    const monthNumber = monthSlugToNumber(monthMatch[2]);
    if (monthNumber) {
      const rawName = MONTH_NAMES[monthNumber - 1];
      const monthName = rawName ? rawName.charAt(0).toUpperCase() + rawName.slice(1) : '';
      // The breadcrumb stays the month alone (getPageTitle): its parent is the
      // year. A page title is read with no parent beside it.
      const title = `${monthName} ${year}`;
      return {
        title,
        description: `Words from ${title}.`,
        category: 'pages' as const,
        secondaryText: 'Words in',
      };
    }
  }

  // Handle dynamic length pages
  const lengthMatch = path.match(URL_PATTERNS.LENGTH_PAGE);
  if (lengthMatch && lengthMatch[1]) {
    const length = parseInt(lengthMatch[1], 10);
    const wordsOfLength = getWordsByLength(length, words);
    return {
      title: t('words.length_words', { length }),
      description: tp('words.length_words_description', length),
      category: 'pages' as const,
      secondaryText: tp('common.words', wordsOfLength.length),
    };
  }

  // Handle dynamic letter pages
  const letterMatch = path.match(URL_PATTERNS.LETTER_PAGE);
  if (letterMatch && letterMatch[1]) {
    const letter = letterMatch[1].toUpperCase();
    const wordsOfLetter = getWordsByLetter(letter, words);
    return {
      title: letter,
      description: t('words.letter_words_description', { letter }),
      category: 'pages' as const,
      secondaryText: tp('common.words', wordsOfLetter.length),
    };
  }

  // Handle dynamic part-of-speech pages
  const partOfSpeechMatch = path.match(URL_PATTERNS.PART_OF_SPEECH_PAGE);
  if (partOfSpeechMatch && partOfSpeechMatch[1] && isBasePartOfSpeech(partOfSpeechMatch[1])) {
    const partOfSpeech = partOfSpeechMatch[1];
    const wordsOfPartOfSpeech = getWordsByPartOfSpeech(partOfSpeech, words);
    const displayName = t(`parts_of_speech.${partOfSpeech}`);
    return {
      title: displayName,
      // An abbreviation is a lexical label, not a role a word plays in a sentence
      description: partOfSpeech === BASE_PARTS_OF_SPEECH.ABBREVIATION
        ? t('words.abbreviation_words_description')
        : t('words.part_of_speech_words_description', { partOfSpeech }),
      category: 'pages' as const,
      secondaryText: tp('common.words', wordsOfPartOfSpeech.length),
    };
  }


  const { pages, stats } = prepared ?? prepareMetadata(words);
  const metadata = pages[path];
  if (!metadata) {
    return {
      title: 'Unknown Page',
      description: '',
      category: 'unknown',
      secondaryText: undefined,
    };
  }

  switch (metadata.type) {
    case 'home':
      return {
        ...metadata,
        title: metadata.title,
        // Without a current word the layout falls back to the site description
        description: currentWord ? metadata.description(currentWord.word) : '',
        category: metadata.category,
        secondaryText: typeof metadata.secondaryText === 'function'
          ? metadata.secondaryText(words.length)
          : metadata.secondaryText,
      };
    case 'static':
      return {
        title: metadata.title,
        description: metadata.description,
        category: metadata.category,
        secondaryText: typeof metadata.secondaryText === 'function'
          ? metadata.secondaryText(words.length)
          : metadata.secondaryText,
        ...(metadata.partOfSpeech ? { partOfSpeech: metadata.partOfSpeech } : {}),
      };
    case 'stats':
      const count = getCountForPath(path, words, stats);
      return {
        title: metadata.title,
        description: metadata.description(count),
        category: metadata.category,
        secondaryText: typeof metadata.secondaryText === 'function'
          ? metadata.secondaryText(count)
          : metadata.secondaryText,
      };
    default: {
      // Exhaustiveness check: a new PageMeta variant fails to compile here
      const unhandled: never = metadata;
      return unhandled;
    }
  }
}

export function getPageMetadata(path: string, words: WordData[] = [], currentWord?: WordData | null): PageMetadataResult {
  return getPageMetadataForMap(path, words, undefined, currentWord);
}

/**
 * Create a page metadata lookup that reuses the precomputed stats for one dataset.
 * Callers using mutable or ad-hoc datasets should use getPageMetadata directly.
 */
export function createPageMetadataLookup(words: WordData[]) {
  const prepared = prepareMetadata(words);
  return (path: string, currentWord?: WordData | null): PageMetadataResult =>
    getPageMetadataForMap(path, words, prepared, currentWord);
}

/**
 * Get metadata for all pages
 * @param words - Word dataset to evaluate
 * @returns Array of metadata objects
 */
export function getAllPageMetadata(words: WordData[]) {
  const prepared = prepareMetadata(words);

  // Get static pages (excluding root '/')
  const staticPages = Object.keys(prepared.pages)
    .filter(path => path !== '/')
    .map(path => (Object.assign({ path }, getPageMetadataForMap(path, words, prepared))));

  // Get dynamic year pages
  const years = getAvailableYears(words);
  const yearPages = years.map(year => {
    const path = ROUTES.YEAR(year);
    return { path, ...getPageMetadataForMap(path, words, prepared) };
  });

  // Get dynamic month pages
  const monthPages = years.flatMap(year =>
    getAvailableMonths(year, words).flatMap(month => {
      const monthSlug = MONTH_NAMES[Number(month) - 1];
      if (!monthSlug) {
        return [];
      }
      const path = ROUTES.MONTH(year, monthSlug);
      return [{ path, ...getPageMetadataForMap(path, words, prepared) }];
    }),
  );

  // Get dynamic word length pages
  const lengthPages = getAvailableLengths(words).map(length => {
    const path = getLengthUrl(length);
    return Object.assign({ path }, getPageMetadataForMap(path, words, prepared));
  });

  // Get dynamic word letter pages  
  const letterPages = getAvailableLetters(words).map(letter => {
    const path = getLetterUrl(letter);
    return Object.assign({ path }, getPageMetadataForMap(path, words, prepared));
  });

  // Get dynamic part-of-speech pages  
  const partOfSpeechPages = getAvailablePartsOfSpeech(words).map(partOfSpeech => {
    const path = getPartOfSpeechUrl(partOfSpeech);
    return Object.assign({ path }, getPageMetadataForMap(path, words, prepared));
  });

  return [...staticPages, ...yearPages, ...monthPages, ...lengthPages, ...letterPages, ...partOfSpeechPages];
}
