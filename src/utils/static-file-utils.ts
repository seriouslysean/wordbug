import {
  SITE_ID, SITE_TITLE, SITE_DESCRIPTION, SITE_URL,
  HUMANS_WORD_CURATOR, HUMANS_DEVELOPER_NAME, HUMANS_DEVELOPER_CONTACT, HUMANS_DEVELOPER_SITE,
} from 'astro:env/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { WordData } from '#types';
import { formatDate, monthSlugToNumber } from '#utils/date-utils';
import { getAllPageMetadata } from '#utils/page-metadata-utils';
import { generateWordDataHash } from '#astro-utils/word-data-utils';
import { getFullUrl, getUrl, getWordUrl } from '#astro-utils/url-utils';
import { URL_PATTERNS, BASE_PATHS, BROWSE_PATHS } from '#constants/urls';
import { MAX_PAST_WORDS_DISPLAY } from '#constants/text-patterns';

/**
 * List of supported static text files
 */
export const STATIC_FILES = [
  'robots.txt',
  'humans.txt',
  'health.txt',
  'llms.txt',
];

/**
 * Reads ASCII art from public directory
 * Tries site-specific file first, then fallback to default
 * @returns ASCII art string or null if not found
 */
export function getAsciiArt(): string | null {
  const siteId = SITE_ID;
  const publicDir = join(process.cwd(), 'public');

  // Try site-specific file first, then default
  const filesToTry = [
    siteId ? `ascii-${siteId}.txt` : null,
    'ascii.txt',
  ].flatMap(f => f ? [f] : []);

  for (const filename of filesToTry) {
    try {
      const filePath = join(publicDir, filename);
      return readFileSync(filePath, 'utf-8').trimEnd();
    } catch {
      // File doesn't exist, try next one
    }
  }

  return null;
}

/**
 * Generates robots.txt content
 *
 * @param siteUrl - The base URL of the site
 * @returns The content for robots.txt
 */
export function generateRobotsTxt(siteUrl: string): string {
  const envUrl = SITE_URL || '';
  const url = envUrl || siteUrl;
  // getUrl() already carries BASE_PATH, so resolve it against the site's
  // origin: a SITE_URL that repeats the base path must not double it
  const sitemapUrl = new URL(getUrl('/sitemap-index.xml'), url || 'http://localhost:4321').href;
  return `User-agent: *
Allow: /
Sitemap: ${sitemapUrl}
`;
}

/**
 * Generates humans.txt content with static values
 *
 * @returns The content for humans.txt
 */
export function generateHumansTxt(): string {
  // Define static sections
  const teamSection = [
    '/* TEAM */',
    HUMANS_WORD_CURATOR && `Word Curator: ${HUMANS_WORD_CURATOR}`,
    HUMANS_DEVELOPER_NAME && `Developer: ${HUMANS_DEVELOPER_NAME}`,
    HUMANS_DEVELOPER_CONTACT && `Contact: ${HUMANS_DEVELOPER_CONTACT}`,
    HUMANS_DEVELOPER_SITE && `Site: ${HUMANS_DEVELOPER_SITE}`,
    '',
  ].filter(Boolean).join('\n');

  const thanksSection = [
    '/* THANKS */',
    'Dictionary contributors worldwide',
    '',
  ].join('\n');

  const siteSection = [
    '/* SITE */',
    'Standards: HTML5, CSS3',
  ].join('\n');

  // Combine all sections
  return [
    teamSection,
    thanksSection,
    siteSection,
  ].join('\n');
}

/**
 * Generates health.txt content
 *
 * @param [words=allWords] - Array of word data to use for stats
 * @returns The content for health.txt
 */
export function generateHealthTxt(words: WordData[]): string {
  // Get the current time for timestamp
  const currentTime = new Date().toISOString();
  // Use Vite's injected constants, which will be replaced at build time
  const version = __VERSION__;
  const release = __RELEASE__;
  const buildTime = __TIMESTAMP__;
  // Get all words and hash
  const wordCount = words.length;
  const wordHash = generateWordDataHash(words.map(w => w.word));
  // Format as simple text with one value per line
  return [
    'status: ok',
    `timestamp: ${currentTime}`,
    `version: ${version}`,
    `release: ${release}`,
    `build_time: ${buildTime}`,
    `words_count: ${wordCount}`,
    `words_hash: ${wordHash}`,
  ].join('\n');
}

/**
 * A month page's place in time, as YYYYMM. Its path ends in the month's name,
 * which sorts by letter and not by date.
 */
const getMonthPageOrder = (path: string): number => {
  const [, year, month = ''] = path.match(URL_PATTERNS.MONTH_PAGE) ?? [];
  return Number(year) * 100 + (monthSlugToNumber(month) ?? 0);
};

/**
 * Generates llms.txt content with recent words and key site links
 *
 * @param [words=allWords] - Array of word data to use for stats
 * @returns The content for llms.txt or null if required data is missing
 */
export function generateLlmsTxt(words: WordData[]): string | null {
  const siteTitle = SITE_TITLE;
  const siteDescription = SITE_DESCRIPTION;
  const siteUrl = SITE_URL;

  if (!siteTitle || !siteDescription || !siteUrl) {
    return null;
  }

  const recentWords = words.slice(0, MAX_PAST_WORDS_DISPLAY);
  const pageUrl = getFullUrl;

  const curatorInfo = HUMANS_WORD_CURATOR ? ` Curated by ${HUMANS_WORD_CURATOR}.` : '';
  const lastWord = words.at(0);
  const lastUpdated = lastWord ? formatDate(lastWord.date) : null;

  const recentWordSection = recentWords.length > 0
    ? recentWords
        .map(word => `- [${word.word}](${pageUrl(getWordUrl(word.word))}): ${formatDate(word.date)}`)
        .join('\n')
    : '';

  const allPages = getAllPageMetadata(words);
  const allWordsPage = allPages.find(p => p.path === BASE_PATHS.WORD);
  const yearPages = allPages
    .filter(p => URL_PATTERNS.YEAR_PAGE.test(p.path))
    .toSorted((a, b) => b.path.localeCompare(a.path));
  const monthPages = allPages
    .filter(p => URL_PATTERNS.MONTH_PAGE.test(p.path))
    .toSorted((a, b) => getMonthPageOrder(b.path) - getMonthPageOrder(a.path));
  const lengthIndexPage = allPages.find(p => p.path === BROWSE_PATHS.LENGTH);
  const lengthPages = allPages
    .filter(p => URL_PATTERNS.LENGTH_PAGE.test(p.path))
    .toSorted((a, b) => {
      const aMatch = a.path.match(URL_PATTERNS.LENGTH_PAGE);
      const bMatch = b.path.match(URL_PATTERNS.LENGTH_PAGE);
      if (aMatch && bMatch) {
        return Number(aMatch[1]) - Number(bMatch[1]);
      }
      return 0;
    });
  const staticPages = allPages.filter(p =>
    ![BASE_PATHS.HOME.slice(1), BASE_PATHS.WORD, BASE_PATHS.STATS, BROWSE_PATHS.LENGTH, BASE_PATHS.NOT_FOUND].includes(p.path) &&
    !URL_PATTERNS.YEAR_PAGE.test(p.path) &&
    !URL_PATTERNS.MONTH_PAGE.test(p.path) &&
    !URL_PATTERNS.LENGTH_PAGE.test(p.path) &&
    !URL_PATTERNS.STATS_PAGE.test(p.path),
  );
  const statsPage = allPages.find(p => p.path === BASE_PATHS.STATS);
  const statsSubpages = allPages
    .filter(p => URL_PATTERNS.STATS_PAGE.test(p.path))
    .toSorted((a, b) => a.title.localeCompare(b.title));

  // Build Pages section
  const pagesLinks = [
    allWordsPage && `- [${allWordsPage.title}](${pageUrl(allWordsPage.path)}): ${allWordsPage.description}`,
    yearPages.length > 0 && [
      '### Year Archives',
      ...yearPages.map(page => `- [${page.title}](${pageUrl(page.path)}): ${page.description}`),
    ],
    monthPages.length > 0 && [
      '### Month Archives',
      ...monthPages.map(page => `- [${page.title}](${pageUrl(page.path)}): ${page.description}`),
    ],
    lengthIndexPage && `- [${lengthIndexPage.title}](${pageUrl(lengthIndexPage.path)}): ${lengthIndexPage.description}`,
    lengthPages.length > 0 && [
      '### Word Length Pages',
      ...lengthPages.map(page => `- [${page.title}](${pageUrl(page.path)}): ${page.description}`),
    ],
    staticPages.length > 0 && [
      '### Other Pages',
      ...staticPages.map(page => `- [${page.title}](${pageUrl(page.path)}): ${page.description}`),
    ],
    statsPage && `- [${statsPage.title}](${pageUrl(statsPage.path)}): ${statsPage.description}`,
  ]
    .flat()
    .filter(Boolean)
    .join('\n');

  const statsLinks = statsSubpages
    .map(page => `- [${page.title}](${pageUrl(page.path)}): ${page.description}`)
    .join('\n');

  return [
    `# ${siteTitle}`,
    '',
    `> ${siteDescription}`,
    '',
    `Daily word-of-the-day site with curated vocabulary selections.${curatorInfo}${lastUpdated ? ` Last updated: ${lastUpdated}.` : ''}`,
    '',
    '## Recent Words (Last 5)',
    '',
    recentWordSection,
    '',
    '## Pages',
    '',
    pagesLinks,
    '',
    '## Word Statistics',
    '',
    statsLinks,
    '',
    'Each word includes definition, pronunciation, etymology, and usage examples.',
    '',
  ].join('\n');
}

/**
 * Gets the content for a specific static file
 *
 * @param pathname - The pathname of the requested file (e.g., '/robots.txt')
 * @param siteUrl - The base URL of the site (required for robots.txt)
 * @returns The content of the requested file, or null if not a supported static file
 */
export function getStaticFileContent(pathname: string, words: WordData[], siteUrl?: string): string | null {
  // Remove leading slash if present
  const filename = pathname.startsWith('/') ? pathname.slice(1) : pathname;

  // Only return content for the files we support
  if (!STATIC_FILES.includes(filename)) {
    return null;
  }

  switch (filename) {
    case 'robots.txt':
      return generateRobotsTxt(siteUrl || '');
    case 'humans.txt':
      return generateHumansTxt();
    case 'health.txt':
      return generateHealthTxt(words);
    case 'llms.txt':
      return generateLlmsTxt(words);
    default:
      return null;
  }
}
