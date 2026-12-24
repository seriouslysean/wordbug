import { BASE_PATHS, ROUTES } from '#constants/urls';
import type { WordData } from '#types';
import { asciiSlug, slugify } from '#utils/text-utils';
import { joinBasePath } from '#utils/url-utils';

type DatedWord = Pick<WordData, 'word' | 'date'>;

/**
 * Finds the word whose page URL the given word would share. The word page's
 * path is slugify(word), which spells an accented letter plain and keeps only
 * ASCII letters, digits, underscores and hyphens, so "can't" and "cant" are
 * one page, and so are "résumé" and "resume".
 */
export const findSlugCollision = <T extends DatedWord>(word: string, others: readonly T[]): T | undefined => {
  const slug = slugify(word);
  return others.find(other => slugify(other.word) === slug);
};

/**
 * Throws when two stored words share an address, naming both. The build would
 * write the page of one, only warn about the other, and publish the site
 * without it. Two files with the same word and date are two words as well: the
 * site would list both and have one page.
 */
export const assertOneWordPerAddress = (words: readonly DatedWord[]): void => {
  for (const [index, { word, date }] of words.entries()) {
    const other = findSlugCollision(word, words.slice(index + 1));
    if (other) {
      throw new Error(`"${word}" (${date}) and "${other.word}" (${other.date}) share the address ${ROUTES.WORD(word)}: change or remove one`);
    }
  }
};

/**
 * Redirects from the addresses words had while an accented letter was left out
 * of them ("/word/sacr-bleu") to the ones they have now, for Astro's
 * `redirects`. They come from the words themselves, so each site gets its own.
 * An address that is another word's page now is that word's, one that two
 * words had ("rôle" and "râle") stays with the older, and a word written
 * without one ASCII character had none.
 * @param words - Every word of the site
 * @param basePath - Base path, '/' for the root. Astro adds it to the route
 * redirected from, not to the URL redirected to
 * @returns The former route of each moved word, with the URL its page is served at
 */
export const getWordRedirects = (words: readonly DatedWord[], basePath: string): Record<string, string> => {
  const slugs = new Set(words.map(({ word }) => slugify(word)));
  // Of two entries for one route the last is kept, so the oldest word goes last
  const newestFirst = words.toSorted((a, b) => b.date.localeCompare(a.date));
  return Object.fromEntries(newestFirst.flatMap(({ word }): Array<[string, string]> => {
    const formerSlug = asciiSlug(word);
    return formerSlug && !slugs.has(formerSlug)
      ? [[`${BASE_PATHS.WORD}/${formerSlug}`, joinBasePath(ROUTES.WORD(word), basePath)]]
      : [];
  }));
};
