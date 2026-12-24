import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { AstroIntegration } from 'astro';
import sitemap from '@astrojs/sitemap';
import sentry from '@sentry/astro';
import { defineConfig, envField } from 'astro/config';

import pkg from './package.json' with { type: 'json' };
import { createPaths } from '#config/paths';
import { listWordFilePaths } from '#tools/word-file-paths';
import { isHexColor } from '#utils/color-utils';
import { getCodeHash } from '#utils/code-hash';
import { parseWordData } from '#utils/stored-word-validation';
import { getWordRedirects } from '#utils/word-addresses';

const colorFields = {
  COLOR_PRIMARY: { default: '#9a3412' },
  COLOR_PRIMARY_LIGHT: { default: '#c2410c' },
  COLOR_PRIMARY_DARK: { default: '#7c2d12' },
  COLOR_DARK_PRIMARY: { optional: true },
  COLOR_DARK_PRIMARY_LIGHT: { optional: true },
  COLOR_DARK_PRIMARY_DARK: { optional: true },
  COLOR_DARK_BACKGROUND: { optional: true },
  COLOR_DARK_BACKGROUND_LIGHT: { optional: true },
  COLOR_DARK_TEXT: { optional: true },
  COLOR_DARK_TEXT_LIGHT: { optional: true },
  COLOR_DARK_BORDER: { optional: true },
} as const;

const colorSchema = Object.fromEntries(
  Object.entries(colorFields).map(([name, options]) => [name, envField.string({
    context: 'client',
    access: 'public',
    ...options,
  })]),
);

// Load .env when present. Variables already set in the environment win over
// the file. CI is no exception: a workflow has no .env (it is ignored, and
// setup-env exports variables), and astro:env reads the file through Vite
// whatever this does, so skipping it here under CI left `base` at the root
// while the URL helpers read BASE_PATH from the file. Loaded here, a value
// is in process.env before either reads it, and both read that.
if (existsSync('.env')) {
  process.loadEnvFile();
}

// Environment variable defaults for development and PR builds
const defaults = {
  SITE_URL: 'https://localhost:4321',
  SITE_TITLE: 'Occasional Word of the Day',
  SITE_DESCRIPTION: 'A word-of-the-day site featuring interesting vocabulary',
  SITE_ID: 'occasional-wotd',
  SOURCE_DIR: '',
};

// Apply defaults for missing environment variables
Object.entries(defaults).forEach(([key, value]) => {
  if (!process.env[key]) {
    process.env[key] = value;
  }
});

for (const name of Object.keys(colorFields)) {
  const value = process.env[name];
  if (value === undefined) {
    continue;
  }
  const normalizedValue = value.trim();
  if (!normalizedValue) {
    delete process.env[name];
    continue;
  }
  if (!isHexColor(normalizedValue)) {
    throw new Error(`${name} must be a hex color such as #9a3412, got ${JSON.stringify(value)}`);
  }
  process.env[name] = normalizedValue;
}

// Validate that we now have all required variables
const requiredEnvVars = [
  'SITE_URL',
  'SITE_TITLE',
  'SITE_DESCRIPTION',
  'SITE_ID',
];

const missingEnvVars = requiredEnvVars.filter(envVar => !process.env[envVar]);
if (missingEnvVars.length > 0) {
  throw new Error(`Missing required environment variables: ${missingEnvVars.join(', ')}`);
}

// Astro takes `base` with or without its leading slash and serves the site
// under /blog either way. The URL helpers read BASE_PATH as it was given,
// through astro:env/client, and `blog` made every link relative and doubled
// the base in the canonical. Written back with the slash, both read one value.
// Trimmed first, as the colours above are: a stray space became part of the path.
const basePathSetting = process.env.BASE_PATH?.trim();
if (basePathSetting) {
  process.env.BASE_PATH = basePathSetting.startsWith('/') ? basePathSetting : `/${basePathSetting}`;
}

const site = process.env.SITE_URL;
const base = process.env.BASE_PATH;
// Read from the files: Astro takes its redirects from the config, before there
// is a content collection to ask. createPaths() is called here, not read as
// `paths`, because SOURCE_DIR may have come from the .env loaded above.
const storedWords = listWordFilePaths(createPaths().words).files
  .map(file => parseWordData(readFileSync(file, 'utf8'), file));
// Sentry requires DSN to function — match the CLI logger's guard pattern
const sentryEnabled = process.env.SENTRY_ENABLED === 'true' && !!process.env.SENTRY_DSN;
if (process.env.SENTRY_ENABLED === 'true' && !process.env.SENTRY_DSN) {
  console.warn('SENTRY_ENABLED is true but SENTRY_DSN is not set — Sentry integration disabled');
}
const srcFiles = execSync('git ls-files src/', { encoding: 'utf8' })
  .trim()
  .split('\n')
  .filter(file => file.length > 0);
const codeHash = getCodeHash(srcFiles);
const version = pkg.version;
const release = `${pkg.name}@${version}+${codeHash}`;
const timestamp = new Date().toISOString();

if (!process.env.SENTRY_RELEASE) {
  process.env.SENTRY_RELEASE = release;
}

// The build plugin uploads source maps through the Sentry CLI, which reports
// about itself to Sentry on its own: `telemetry: false` on the integration
// does not reach it. A value the environment already sets is kept.
if (!process.env.SENTRY_CLI_NO_TELEMETRY) {
  process.env.SENTRY_CLI_NO_TELEMETRY = '1';
}

// Sentry consumes this after Astro has resolved CLI overrides such as --outDir.
const sourceMapsToDelete: string[] = [];

export default defineConfig({
  site,
  base,
  // Each page is written as `stats/index.html` (`directory`, Astro's default,
  // stated so the pair is visible) and a static host serves that file at
  // `/stats/`: GitHub Pages answers `/stats` with a 301 to it. Astro's
  // reference pairs `directory` with `trailingSlash: 'always'`, which makes
  // the dev server match the same URLs the built site serves:
  // https://docs.astro.build/en/reference/configuration-reference/#buildformat
  trailingSlash: 'always',
  build: { format: 'directory' },
  redirects: getWordRedirects(storedWords, base ?? '/'),
  // v7 changes the compressHTML default from `true` to `'jsx'` (collapses
  // whitespace between inline elements). Pin the v6 behavior to keep build
  // output byte-stable across the upgrade.
  compressHTML: true,
  devToolbar: { enabled: false },
  env: {
    schema: {
      SITE_TITLE: envField.string({ context: 'client', access: 'public', default: defaults.SITE_TITLE }),
      SITE_DESCRIPTION: envField.string({ context: 'client', access: 'public', default: defaults.SITE_DESCRIPTION }),
      SITE_ID: envField.string({ context: 'client', access: 'public', default: defaults.SITE_ID }),
      SITE_SHORT_NAME: envField.string({ context: 'client', access: 'public', optional: true }),
      SITE_URL: envField.string({ context: 'client', access: 'public', default: defaults.SITE_URL, url: true }),
      SITE_LOCALE: envField.string({ context: 'client', access: 'public', default: 'en-US' }),
      SITE_KEYWORDS: envField.string({ context: 'client', access: 'public', default: '' }),
      SITE_AUTHOR: envField.string({ context: 'client', access: 'public', default: '' }),
      SITE_AUTHOR_URL: envField.string({ context: 'client', access: 'public', default: '' }),
      SITE_ATTRIBUTION_MESSAGE: envField.string({ context: 'client', access: 'public', default: '' }),
      HUMANS_WORD_CURATOR: envField.string({ context: 'client', access: 'public', default: '' }),
      HUMANS_DEVELOPER_NAME: envField.string({ context: 'client', access: 'public', default: '' }),
      HUMANS_DEVELOPER_CONTACT: envField.string({ context: 'client', access: 'public', default: '' }),
      HUMANS_DEVELOPER_SITE: envField.string({ context: 'client', access: 'public', default: '' }),
      ...colorSchema,
      GA_MEASUREMENT_ID: envField.string({ context: 'client', access: 'public', optional: true }),
      GA_ENABLED: envField.boolean({ context: 'client', access: 'public', default: false }),
      SENTRY_ENABLED: envField.boolean({ context: 'client', access: 'public', default: false }),
      SENTRY_DSN: envField.string({ context: 'client', access: 'public', optional: true }),
      SENTRY_ENVIRONMENT: envField.string({ context: 'client', access: 'public', default: 'development' }),
      BASE_PATH: envField.string({ context: 'client', access: 'public', default: '/' }),
      SOURCE_DIR: envField.string({ context: 'client', access: 'public', default: defaults.SOURCE_DIR }),
    },
  },
  vite: {
    define: {
      __VERSION__: JSON.stringify(pkg.version),
      __RELEASE__: JSON.stringify(release),
      __TIMESTAMP__: JSON.stringify(timestamp),
      __WORD_DATA_PATH__: JSON.stringify(
        process.env.SOURCE_DIR
          ? `data/${process.env.SOURCE_DIR}/words`
          : 'data/words',
      ),
    },
    css: {
      transformer: 'lightningcss',
    },
    build: {
      target: 'esnext',
      modulePreload: { polyfill: false },
      reportCompressedSize: false,
      cssMinify: 'lightningcss',
      rollupOptions: {
        output: {
          chunkFileNames: '_astro/[name]-[hash].js',
          entryFileNames: '_astro/[name]-[hash].js',
          // The view transition opt-in gets a chunk of its own. A stylesheet
          // under Vite's assetsInlineLimit is inlined in <head> by Astro's
          // default build.inlineStylesheets ('auto') and hashed into the CSP,
          // so the rule never waits on an external file (docs/technical.md,
          // Coverage). Left in the Layout chunk it ships external.
          codeSplitting: {
            groups: [{ name: 'view-transition', test: /\/src\/styles\/view-transition\.css$/ }],
          },
        },
      },
    },
  },
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover',
  },
  markdown: {
    // No markdown content; disable Shiki, whose inline styles are
    // incompatible with the CSP below (Astro warns otherwise).
    syntaxHighlight: false,
  },
  security: {
    csp: {
      // Astro auto-hashes its own bundled scripts and processed styles.
      // Dynamic content is served from same-origin endpoints (theme.css,
      // ga-init.js) covered by 'self'. The only external script is Google's
      // gtag.js loader. connect-src/img-src are intentionally left
      // unrestricted so GA and Sentry beacons are not enumerated per site.
      scriptDirective: {
        resources: ["'self'", 'https://www.googletagmanager.com'],
      },
      directives: [
        "object-src 'none'",
        "base-uri 'self'",
        // Sentry Session Replay compresses data in a blob-URL web worker
        "worker-src 'self' blob:",
      ],
    },
  },
  integrations: [
    ...(sentryEnabled ? [{
      name: 'generated-source-maps',
      hooks: {
        'astro:config:done': ({ config }) => {
          const assetsDirectory = fileURLToPath(new URL(`${config.build.assets}/`, config.outDir));
          sourceMapsToDelete.push(`${assetsDirectory}**/*.js.map`);
        },
      },
    } satisfies AstroIntegration, sentry({
      project: process.env.SENTRY_PROJECT,
      org: process.env.SENTRY_ORG,
      authToken: process.env.SENTRY_AUTH_TOKEN,
      // The build plugin otherwise sends Sentry a session and timing data
      // about itself, tagged with the org and project, on every build.
      telemetry: false,
      // Only generated JavaScript maps belong to this cleanup, not public .map files.
      sourcemaps: {
        filesToDeleteAfterUpload: sourceMapsToDelete,
      },
    })] : []),
    sitemap({
      filter: (page) => !page.endsWith('.txt'),
    }),
  ],
});
