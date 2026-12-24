import type {
  LetterStats,
  PartOfSpeechStat,
  WordData,
  WordEndingStatsResult,
  WordPatternStatsResult,
  WordStatsResult,
  WordAntiStreakStatsResult,
  WordStreakStatsResult,
} from '#types';
import { areConsecutiveDays, dateToYYYYMMDD, getCalendarDaysBetween } from '#utils/date-utils';
import { TEXT_PATTERNS, MILESTONES } from '#constants/text-patterns';
import {
  isStartEndSame,
  hasDoubleLetters,
  hasTripleLetters,
  hasAlphabeticalSequence,
  getWordEndings,
  isAllVowels,
  isAllConsonants,
  isPalindrome,
  getWordLength,
  getVowelCount,
  getConsonantCount,
} from '#utils/text-utils';
import { getSyllableCount } from '#utils/pronunciation-utils';
import { groupWordsByPartOfSpeech } from '#utils/word-data-utils';

/**
 * Analyzes words for various letter patterns
 */
export const getLetterPatternStats = (words: WordData[]): WordPatternStatsResult => {
  const patterns: WordPatternStatsResult = {
    startEndSame: [],
    doubleLetters: [],
    tripleLetters: [],
    alphabetical: [],
    palindromes: [],
  };

  for (const wordObj of words) {
    const word = wordObj.word;

    if (isPalindrome(word)) {
      patterns.palindromes.push(wordObj);
    }
    if (isStartEndSame(word)) {
      patterns.startEndSame.push(wordObj);
    }
    if (hasDoubleLetters(word)) {
      patterns.doubleLetters.push(wordObj);
    }
    if (hasTripleLetters(word)) {
      patterns.tripleLetters.push(wordObj);
    }
    if (hasAlphabeticalSequence(word)) {
      patterns.alphabetical.push(wordObj);
    }
  }

  return patterns;
};

/**
 * Analyzes words for specific ending patterns
 */
export const getWordEndingStats = (words: WordData[]): WordEndingStatsResult => {
  const endings: WordEndingStatsResult = {
    ing: [],
    ed: [],
    ly: [],
    ness: [],
    ful: [],
    less: [],
  };

  for (const wordObj of words) {
    for (const ending of getWordEndings(wordObj.word)) {
      endings[ending].push(wordObj);
    }
  }

  return endings;
};

/**
 * Counts the words under each part of speech, most words first and
 * alphabetical between equal counts. A count is the size of that part of
 * speech's group in groupWordsByPartOfSpeech, the grouping the browse pages
 * list, so the stat and the page it links to cannot disagree: a word whose own
 * definitions, the senses its page shows, span several parts of speech is
 * counted under each, and the counts can add up to more than the number of
 * words.
 */
export const getPartOfSpeechStats = (words: WordData[]): PartOfSpeechStat[] =>
  Object.entries(groupWordsByPartOfSpeech(words))
    .map(([partOfSpeech, group]) => ({ partOfSpeech, count: group?.length ?? 0 }))
    .toSorted((a, b) => b.count - a.count || a.partOfSpeech.localeCompare(b.partOfSpeech));

/**
 * Analyzes words for vowel/consonant patterns
 */
export const getPatternStats = (words: WordData[]) => {
  return {
    allVowels: words.filter(w => isAllVowels(w.word)),
    allConsonants: words.filter(w => isAllConsonants(w.word)),
    palindromes: words.filter(w => isPalindrome(w.word)),
  };
};

/**
 * The one definition of letter commonness, used for the stat value, the
 * most/least common letter pages, their titles and descriptions, and the
 * stats labels: a letter's count is the number of WORDS CONTAINING it
 * (case-insensitive, a-z only, once per word), not its total occurrences.
 * Every surface reports the count as "N words" and links to the list of those
 * words, so the ranking, the count and the list always agree.
 */
export const getLetterStats = (words: WordData[]): LetterStats => {
  const ranked = getLetterStatsFromFrequency(getWordStats(words).letterFrequency);
  const [mostCommon = '', mostCommonCount = 0] = ranked[0] ?? [];
  const [leastCommon = '', leastCommonCount = 0] = ranked.at(-1) ?? [];
  const wordsContaining = (letter: string): WordData[] =>
    letter ? words.filter(w => w.word.toLowerCase().includes(letter)) : [];

  return {
    ranked,
    mostCommon,
    leastCommon,
    mostCommonCount,
    leastCommonCount,
    wordsWithMostCommon: wordsContaining(mostCommon),
    wordsWithLeastCommon: wordsContaining(leastCommon),
  };
};


/**
 * Calculate chronological milestone words (1st, 100th, 200th, etc.) from sorted words
 */
export function getChronologicalMilestones(words: WordData[]): Array<{milestone: number, word: WordData}> {
  const firstWord = words[0];
  if (!firstWord) {
    return [];
  }

  const earlyMilestones = MILESTONES.EARLY
    .filter(m => words.length >= m)
    .reduce<Array<{milestone: number, word: WordData}>>((acc, m) => {
      const word = words[m - 1];
      if (word) {
        acc.push({ milestone: m, word });
      }
      return acc;
    }, []);

  const centuryMilestones = Array.from(
    { length: Math.floor(words.length / MILESTONES.CENTURY) },
    (_, idx) => (idx + 1) * MILESTONES.CENTURY,
  ).reduce<Array<{milestone: number, word: WordData}>>((acc, milestone) => {
    const word = words[milestone - 1];
    if (word) {
      acc.push({ milestone, word });
    }
    return acc;
  }, []);

  return [
    { milestone: MILESTONES.FIRST, word: firstWord },
    ...earlyMilestones,
    ...centuryMilestones,
  ];
}

export function getCurrentStreakWords(words: WordData[]): WordData[] {
  if (words.length === 0) {
    return [];
  }

  const sortedWords = words.toSorted((a, b) => b.date.localeCompare(a.date));
  const today = new Date();
  const todayString = dateToYYYYMMDD(today);
  const yesterdayDate = new Date(today);
  yesterdayDate.setDate(today.getDate() - 1);
  const yesterdayString = dateToYYYYMMDD(yesterdayDate);

  const mostRecentWord = sortedWords[0];
  const isActive = !!mostRecentWord && (mostRecentWord.date === todayString || mostRecentWord.date === yesterdayString);

  if (!isActive || !mostRecentWord) {
    return [];
  }

  const streakWords = [mostRecentWord];
  let lastDate = mostRecentWord.date;

  for (const word of sortedWords.slice(1)) {
    if (areConsecutiveDays(word.date, lastDate)) {
      streakWords.push(word);
      lastDate = word.date;
    } else {
      break;
    }
  }

  return streakWords;
}

export function getLongestStreakWords(words: WordData[]): WordData[] {
  if (words.length <= 1) {
    return words;
  }

  const sortedWords = words.toSorted((a, b) => b.date.localeCompare(a.date));
  const firstWord = sortedWords[0];
  if (!firstWord) {
    return [];
  }

  const { longestStreak } = sortedWords.slice(1).reduce(
    ({ longestStreak: accumLongest, currentStreak, previousWord }, word) => {
      const isConsecutive = areConsecutiveDays(word.date, previousWord.date);
      const newCurrentStreak = isConsecutive ? [...currentStreak, word] : [word];
      const newLongestStreak = newCurrentStreak.length > accumLongest.length
        ? newCurrentStreak
        : accumLongest;

      return {
        longestStreak: newLongestStreak,
        currentStreak: newCurrentStreak,
        previousWord: word,
      };
    },
    {
      longestStreak: [firstWord],
      currentStreak: [firstWord],
      previousWord: firstWord,
    },
  );

  return longestStreak.toReversed();
}

/**
 * Analyzes word data to extract basic statistics including longest/shortest words and word count by letter.
 */
export const getWordStats = (words: WordData[]): WordStatsResult => {
  const emptyStats: WordStatsResult = {
    longest: null,
    shortest: null,
    longestPalindrome: null,
    shortestPalindrome: null,
    letterFrequency: {},
  };

  return words.reduce((stats, wordData) => {
    const word = wordData.word;
    const length = getWordLength(word);

    if (!stats.longest || length > getWordLength(stats.longest.word)) {
      stats.longest = wordData;
    }
    if (!stats.shortest || length < getWordLength(stats.shortest.word)) {
      stats.shortest = wordData;
    }

    if (isPalindrome(word)) {
      if (!stats.longestPalindrome || length > getWordLength(stats.longestPalindrome.word)) {
        stats.longestPalindrome = wordData;
      }
      if (!stats.shortestPalindrome || length < getWordLength(stats.shortestPalindrome.word)) {
        stats.shortestPalindrome = wordData;
      }
    }

    const uniqueLetters = new Set(word.toLowerCase());
    for (const letter of uniqueLetters) {
      stats.letterFrequency[letter] = (stats.letterFrequency[letter] || 0) + 1;
    }

    return stats;
  }, emptyStats);
};

interface SyllableStats {
  mostSyllables: WordData | null;
  leastSyllables: WordData | null;
  mostSyllablesCount: number;
  leastSyllablesCount: number;
}

/**
 * Finds words with the most and least syllables, and reports the counts they
 * were selected with (getSyllableCount: CMU pronunciation, heuristic fallback)
 * so a label never recounts with a different method.
 */
export const getSyllableStats = (words: WordData[]): SyllableStats =>
  words.reduce<SyllableStats>((acc, word) => {
    const syllables = getSyllableCount(word.word);

    if (!acc.mostSyllables || syllables > acc.mostSyllablesCount) {
      acc.mostSyllables = word;
      acc.mostSyllablesCount = syllables;
    }

    if (!acc.leastSyllables || syllables < acc.leastSyllablesCount) {
      acc.leastSyllables = word;
      acc.leastSyllablesCount = syllables;
    }

    return acc;
  }, {
    mostSyllables: null,
    leastSyllables: null,
    mostSyllablesCount: 0,
    leastSyllablesCount: 0,
  });

/**
 * Finds words with the most vowels and most consonants.
 */
export const getLetterTypeStats = (words: WordData[]): { mostVowels: WordData | null; mostConsonants: WordData | null } => {
  if (words.length === 0) {
    return {
      mostVowels: null,
      mostConsonants: null,
    };
  }

  return words.reduce<{ mostVowels: WordData | null; mostConsonants: WordData | null }>((acc, word) => {
    const vowelCount = getVowelCount(word.word);
    const consonantCount = getConsonantCount(word.word);

    if (!acc.mostVowels || vowelCount > getVowelCount(acc.mostVowels.word)) {
      acc.mostVowels = word;
    }

    if (!acc.mostConsonants || consonantCount > getConsonantCount(acc.mostConsonants.word)) {
      acc.mostConsonants = word;
    }

    return acc;
  }, {
    mostVowels: null,
    mostConsonants: null,
  });
};

/**
 * Helper function to find a word's date from a list of words.
 */
export const findWordDate = (words: WordData[], targetWord: string): string | undefined => {
  if (!targetWord) {
    return undefined;
  }
  return words.find(w => w?.word === targetWord)?.date;
};

/**
 * Converts letter word count data into sorted statistics, filtering to a-z only.
 */
export const getLetterStatsFromFrequency = (letterFrequency: Record<string, number>): Array<[string, number]> => {
  if (Object.keys(letterFrequency).length === 0) {
    return [];
  }
  return Object.entries(letterFrequency)
    .filter(([letter]) => TEXT_PATTERNS.LETTER_ONLY.test(letter))
    .toSorted(([, a], [, b]) => b - a);
};

/**
 * Counts the current and longest word streaks. A streak is defined once, by
 * the functions that list its words (getCurrentStreakWords,
 * getLongestStreakWords); the counts are the lengths of those lists, so a
 * stat and the page listing its words cannot disagree. The current streak is
 * active when it has a word: one dated today or yesterday.
 */
export const getCurrentStreakStats = (words: WordData[]): WordStreakStatsResult => {
  const currentStreak = getCurrentStreakWords(words).length;
  return {
    currentStreak,
    longestStreak: getLongestStreakWords(words).length,
    isActive: currentStreak > 0,
  };
};

/**
 * Calculate the longest gap between consecutive word dates (anti-streak).
 * Core logic without logging - use the Astro wrapper for logging support.
 */
export const getAntiStreakStats = (words: WordData[]): WordAntiStreakStatsResult => {
  const emptyResult: WordAntiStreakStatsResult = {
    longestGap: 0,
    gapStartWord: null,
    gapEndWord: null,
    gapStartDate: null,
    gapEndDate: null,
  };

  if (words.length <= 1) {
    return emptyResult;
  }

  const sortedWords = words.toSorted((a, b) => a.date.localeCompare(b.date));

  let longestGap = 0;
  let gapStartWord: WordData | null = null;
  let gapEndWord: WordData | null = null;
  let gapStartDate: string | null = null;
  let gapEndDate: string | null = null;

  for (let i = 1; i < sortedWords.length; i++) {
    const prevWord = sortedWords[i - 1];
    const currWord = sortedWords[i];

    if (!prevWord || !currWord) {
      continue;
    }

    const diffDays = getCalendarDaysBetween(prevWord.date, currWord.date);

    if (diffDays === null) {
      continue;
    }

    const gapDays = diffDays - 1;

    if (gapDays > 0 && gapDays > longestGap) {
      longestGap = gapDays;
      gapStartWord = prevWord;
      gapEndWord = currWord;
      gapStartDate = prevWord.date;
      gapEndDate = currWord.date;
    }
  }

  return {
    longestGap,
    gapStartWord,
    gapEndWord,
    gapStartDate,
    gapEndDate,
  };
};
