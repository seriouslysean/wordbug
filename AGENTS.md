# AGENTS.md

Guidance for AI agents working in this repository. This is the canonical source — `CLAUDE.md` symlinks here, and `.github/copilot-instructions.md` contains a distilled version for GitHub Copilot.

## Project Overview

Static site generator (Astro) for word-of-the-day websites. Powers multiple child sites via environment-driven configuration. All pages pre-rendered at build time with zero application JavaScript by default — no UI framework, no hydration. The only client-side JS is Astro's prefetch runtime and small progressive enhancements (e.g. the random-word button); view transitions use the browser-native CSS API and ship no JS.

## Setup & Commands

Node.js 26+ required (`.nvmrc` provided). No `.env` needed — upstream sets `SOURCE_DIR=demo` via CI variables; downstream repos leave it unset to use root data paths. A local build of the upstream repository has no root data path to fall back on, so it names the demo dataset itself: `SOURCE_DIR=demo npm run build`.

```sh
nvm use && npm install             # Setup
npm run dev                        # Dev server
npm run build                      # Production build
npm run typecheck                  # TypeScript + Astro check
npm test                           # Unit/component tests with coverage
npm run test:e2e                   # E2E tests (requires build first)
npm run lint                       # oxlint check
npm run lint:fix                   # oxlint auto-fix

# CLI tools:
npm run tool:local tools/add-word.ts serendipity
npm run tool:local tools/generate-images.ts
npm run tool:local tools/add-word.ts -- --help   # Tool flags go after a bare --; npm keeps the rest
```

`scripts/check` runs what CI runs on a pull request: actionlint, lint, typecheck, tests, the demo build and E2E. In a site, which tracks its own words under `data/words/`, it builds those too, before the demo and with Sentry off, so the engine and the sites share one file. It fails, never skips, when a tool is missing. After a failure it starts no further slow step (tests, builds, E2E) and lists it as `NOT RUN`. Run `git config core.hooksPath .githooks` once per clone and the pre-push hook runs it on every push. A failing check blocks the push; do not skip it.

## Philosophy

These are the principles behind every decision in this codebase. Understand the why and the what follows naturally.

### Simplicity is the feature

This is a static site. Before adding build optimizations, caching layers, or abstraction frameworks, ask: does this change what the user actually sees? Astro and Vite handle most optimizations automatically. The right amount of complexity is the minimum needed for the current task. Three similar lines of code is better than a premature abstraction.

Don't add features, refactoring, or "improvements" beyond what was asked. A bug fix doesn't need surrounding code cleaned up. Don't add error handling for scenarios that can't happen. Don't create abstractions for one-time operations. Don't design for hypothetical future requirements.

### One source of truth

Every piece of knowledge lives in exactly one place:

- **Import aliases** — `package.json` `imports` field (TypeScript and Vite follow it)
- **Environment validation** — `astro.config.ts` (don't duplicate elsewhere)
- **CSP** — `astro.config.ts` (`security.csp`). Dynamic inline content that can't be auto-hashed goes in a same-origin endpoint (`src/pages/theme.css.ts`, `src/pages/ga-init.js.ts`), not inline `<style set:html>`, `<script is:inline>`, or `define:vars`.
- **Business logic** — `utils/` pure functions (Astro wrappers in `src/utils/` delegate, never duplicate)
- **Stats definitions** — `constants/stats.ts`
- **URL patterns** — `constants/urls.ts`

When you need shared logic, put the pure function in `utils/` and create a thin wrapper in `src/utils/` that delegates to it. The wrapper adds framework context (caching, default collections). It never re-implements the logic.

### Automate the rules

`.editorconfig` handles formatting. `.oxlintrc.json` handles lint rules. `tsconfig.json` handles type safety. Architecture tests in `tests/architecture/` enforce import boundaries. If a pattern should be consistent, encode it in tooling — don't rely on memory. Run `npm run lint:fix` after adding new lint rules.

### Adapters are pass-throughs

External API adapters (`adapters/`) own vocabulary, not behaviour. An adapter translates its partner's terms into the canonical contract (`DictionaryResponse` in `types/adapters.ts`, `DictionaryDefinition` in `types/common.ts`): a part of speech from the vocabulary, or the partner's unmappable term kept as `label`; text as one plain string, with cross-references as `references` ranges rather than markup; `id` as the headword of the definition's entry, never the partner's own identifier; an optional field omitted rather than left empty or filled with something else. An adapter only fetches: pages render stored records without it. Retries, the case of the query, fallback, and input handling belong with the **caller**. An adapter looks up exactly the word it is given and reports it back unchanged: when the caller decides `--preserve-case`, the adapter respects it without second-guessing.

The contract is enforced, not trusted. `isCanonicalResponse()` in `utils/adapter-utils.ts` is the one guard: `fetchWithFallback()` applies it to every adapter's answer, and a response that breaks it is refused whole, so the chain moves on and the fault is reported. Of the responses adapters return, only one whose definition list the partner sent empty is read as the word not being there (not found, before the guard); every other response is held to the guard. An answer that lists definitions with no text in any of them, or lacks on every entry a field the partner documents, never becomes that empty list: it is reported as an unexpected shape. `tests/adapters/contract.spec.ts` holds every registered adapter to the same guard: each needs a fixture directory under `tests/adapters/fixtures/` named after it, with at least one successful response, and every such response must come out canonical, with at least one definition a page can display.

Two adapters: `merriam-webster.ts` and `wiktionary.ts` (Wikimedia's own definition endpoint). Shared infrastructure in `utils/adapter-utils.ts` (HTTP error handling, JSON parsing, POS classification, definition and response builders, the canonical guard). There is no Wordnik adapter: its terms forbid storing its data, which is what a site does with every word. A site may still hold records it supplied until the owner re-sources them (`npm run tool:regenerate-all-words -- --adapter wordnik`), so the offline normalizer, the markup parser in `utils/definition-text.ts` and the rendering of stored `references` stay until none does (`docs/technical.md`, Dictionary Credit). The adapter registry in `adapters/index.ts` dispatches by name; `fetchWithFallback()` handles the fallback chain.

## The Boundary

This is the one architectural rule that cannot be broken. Breaking it silently destroys CLI tools.

Everything outside `src/` runs as plain Node.js: `utils/`, `adapters/`, `tools/`, `constants/`, `config/`, `types/`. Everything inside `src/` runs in Astro's build system with access to Vite globals, `import.meta.env`, Content Collections, and `astro:*` modules.

**The rule**: Code outside `src/` must never import from `#astro-utils/*`, `astro:*`, or `@sentry/astro`. This includes `adapters/` — even though they feel like "app code", CLI tools import them.

Why? CLI tools run as plain Node.js. If any file in their import chain pulls in an Astro-only dependency (`astro:content`, `@sentry/astro`, Vite build-time globals like `__SENTRY_ENABLED__`), Node.js crashes with unresolvable modules or undefined references. The failure cascades silently.

**The pattern**: Pure logic in `utils/`, thin Astro wrapper in `src/utils/`:

```typescript
// utils/word-data-utils.ts — Pure function, works everywhere
export const getWordsByLength = (length: number, words: WordData[]): WordData[] =>
  words.filter(word => getWordLength(word.word) === length);

// src/utils/word-data-utils.ts — Thin Astro wrapper, adds cached collection
import { getWordsByLength as pure } from '#utils/word-data-utils';
export const allWords = await getAllWords();
export const getWordsByLength = (length: number, words = allWords) => pure(length, words);
```

**Logger follows the same pattern**: `utils/logger-core.ts` owns the proxy-over-console + Sentry forwarding factory. `utils/logger.ts` (CLI) and `src/utils/logger.ts` (Astro) each provide their own Sentry bridge (`@sentry/node` vs `@sentry/astro`) and output filter. The core never imports a Sentry SDK.

Architecture tests in `tests/architecture/` catch boundary violations automatically.

## Code Ethos

### JavaScript: modern, functional, immutable

**`const` by default.** Prefer `const` — reaching for `let` should feel like a deliberate decision, not a default. Valid uses: accumulation in `for` loops, stream callbacks, or cases where reassignment genuinely simplifies the logic. If `let` is the clearest solution, use it. If a container (`const cache = { value: null }`) or a declarative transform would be equally clear, prefer those. Never `var`.

**Declarative transforms.** `.map()`, `.filter()`, `.find()`, `.flatMap()`, `.reduce()` for data transformation. Reserve `for` loops for cases that genuinely need them: stateful accumulation, early exit with `return`, or `try/catch` per iteration. If a loop body is just `.push()`, it should be `.map()`.

**Modern platform APIs.** `Object.groupBy()`, `Array.findLast()`, `util.parseArgs()`, optional chaining, nullish coalescing, destructuring. Use what the runtime provides before reaching for libraries.

**Fast-fail, flat code.** Validate at the top, return early, keep the happy path unindented. Deep nesting signals a function trying to do too much.

### TypeScript: strict, pragmatic, no lies

Strict null checks and `noUncheckedIndexedAccess` are on. They catch real bugs. Work with the type system, not around it.

**Type guards over assertions.** Never `as SomeType` to silence the compiler. If you need to narrow, write or use a type guard. `isLogContext` from `#types` is the canonical example — it prevents `Object.entries()` from iterating string characters or Error properties.

```typescript
// Type guard narrows safely
if (isLogContext(rawContext)) {
  for (const [key, value] of Object.entries(rawContext)) { ... }
}

// Assertion lies to the compiler — rawContext might be an Error or string
const ctx = rawContext as LogContext;
```

**Discriminated unions for variant types.** Use a literal `type` field to distinguish shapes. This enables exhaustive `switch` and makes impossible states unrepresentable.

**`unknown` over `any`.** External data or uncertain types start as `unknown` and get narrowed through validation. `any` disables the type system — avoid it.

**Interfaces for structure, type aliases for unions.** `interface` for object shapes (they're extendable and produce clearer error messages). `type` for unions, intersections, and aliases.

### Errors: structured, honest, complete

**Structured logging.** `logger.error('message', { key: value })` — message first, context object second. No log prefixes (log levels handle that). No string concatenation for context.

**`await exit(code)` in CLI tools.** Never bare `process.exit()` in async error handlers. The `exit()` helper from `#utils/logger` flushes pending Sentry events first. `process.exit()` kills in-flight async work immediately. Exception: `process.exit(0)` for `--help` output and module-level validation guards (before any async work starts) are acceptable since there's nothing to flush and TypeScript needs the `never` return for type narrowing.

**Main functions must have error handlers.** Every async main function call in a CLI tool must either be `await`ed inside a try/catch or have a `.catch()` handler that calls `await exit(1)`. Unhandled rejections die silently.

**Throw at boundaries, catch at the top.** Pure functions throw when they can't do their job. CLI entry points catch and log with context. Don't scatter try/catch through business logic.

### Tests: self-contained

Before writing or changing a test, read https://github.com/splitleafhq/.github/blob/main/docs/testing.md.

Each test owns its setup and leaves no trace. Vitest provides purpose-built APIs — use them:

- `mockEnv.FIELD = value` — `astro:env/client` variables (mutable object from `tests/setup.ts`)
- `vi.stubGlobal()` — build-time Vite defines (auto-restores)
- `vi.resetModules()` + dynamic `import()` — module re-evaluation
- `vi.useFakeTimers()` / `vi.useRealTimers()` — time control
- `vi.hoisted()` — values needed before `vi.mock()` runs

**`const` in tests too.** Container objects (`const ctx = { spy: null }`) with property mutation in `beforeEach`. The binding stays immutable.

**Five layers, each catches different problems:**
1. **Unit** (`tests/utils/`, `tests/adapters/`) — pure function correctness
2. **Component** (`tests/src/`) — Astro wrappers, SEO, schemas
3. **Architecture** (`tests/architecture/`) — import boundary enforcement
4. **CLI Integration** (`tests/tools/`) — real process spawning, catches `astro:` protocol errors
5. **E2E** (`tests/e2e/`) — Playwright tests against the built site (navigation, SEO, accessibility)

**No overlapping tests.** A regression gets its test at the layer where the bug lives, not one per layer. Unit tests validate logic. E2E tests validate the built output (rendered HTML, route resolution, meta tags). Don't repeat a unit-level check in E2E or the reverse.

**E2E tests verify build assembly, not logic.** The E2E layer catches problems that only exist in the assembled HTML served in a real browser: link clicks resolve to real pages, meta tags survive the build pipeline, JSON-LD script tags parse as valid JSON, keyboard focus management works, feeds and sitemaps return HTTP 200. If a check can run without a browser — URL generation, schema content, meta tag values — it belongs at the unit or component layer. E2E asserts on element presence and navigability, not content correctness.

**E2E tests run in demo mode.** The E2E CI workflow skips `setup-env` and explicitly sets `SOURCE_DIR=demo` (no `BASE_PATH`). Production builds use `BASE_PATH` for GitHub Pages subdirectory hosting, but E2E validates site functionality at root. Every page URL in a test must end in a trailing slash (`trailingSlash: 'always'`): `page.goto('/stats/')`, `a[href="/stats/"]`; the preview server answers the slashless form with a 404. File URLs (`/rss.xml`) have none. Test elements and user journeys, not strings — discover content through navigation instead of hardcoding word URLs.

**Validate E2E assertions against built HTML.** Before pushing E2E changes, build the site (`npm run build`) and verify selectors match the actual `dist/` output. Check element classes, href patterns, and page structure. A passing typecheck does not catch selector mismatches — only the built HTML reveals the truth.

**Real data over feature flags.** When a test or page needs data to exercise a code path, add demo words that produce it — don't add flags to skip the empty case. Every page the site can build should always be built. If stats pages render with zero results, that's a signal to expand the demo dataset, not to hide the page behind a flag. Feature flags for test convenience create parallel code paths that diverge from production and obscure coverage gaps. Date new demo words before 20250117: the five newest spell the site title on the demo homepage.

Test data lives close to use: global fixtures in `tests/setup.ts`, per-file data at describe-block scope, shared helpers (used in 3+ files) in `tests/helpers/` via `#tests/*`.

### CSS: one breakpoint, scoped styles

**One width breakpoint.** `min-width: 768px` divides mobile from desktop; no other width values. Reach for it only when layout genuinely differs (stacked to grid, column to row). Otherwise adapt fluidly: `clamp()` for spacing and sizes, `auto-fill`/`minmax()` for grids, `min()`/`max()`/`vw` for widths. `prefers-color-scheme` and `prefers-reduced-motion` are feature queries, not breakpoints.

**Shared link styles are scoped components, not global classes.** `global.css` sets `a:hover` (specificity 0,1,1), which beats a global utility class (0,1,0) and recolors link text on hover. A scoped component class carries Astro's `data-astro-cid-*` attribute (0,2,0) and wins. `WordChips.astro` is the pattern.

**Client-created DOM needs `:global()`.** Astro scopes styles by stamping the `data-astro-cid-*` attribute on template elements; elements built in a `<script>` carry no attribute, so scoped rules silently miss them. Anchor `:global()` selectors under a scoped parent to keep them contained (`.site-search__results :global(.site-search__result)` in `HeaderSearch.astro`).

## Import Aliases

Node.js subpath imports (`#` prefix) in `package.json` — the single source of truth for TypeScript, Vite, and Vitest. Always use aliases, never relative paths.

Node resolves these without guessing extensions, so the rule is: aliases for TypeScript directories (`#utils`, `#astro-utils`, `#types`, `#constants`, `#config`, `#adapters`, `#tools`) are written without an extension and the `imports` target supplies `.ts`; every other alias carries the file's extension in the specifier (`#components/WordChips.astro`, `#locales/en.json`, `#tests/helpers/spawn.ts`). JSON imports take `with { type: 'json' }`. There is no `paths` block in `tsconfig.json` — do not add one.

| Alias | Directory | Context |
|-------|-----------|---------|
| `#utils/*` | `utils/*` | Pure Node.js, safe everywhere |
| `#astro-utils/*` | `src/utils/*` | Astro only, never from `utils/` or `tools/` |
| `#components/*` | `src/components/*` | |
| `#layouts/*` | `src/layouts/*` | |
| `#pages/*` | `src/pages/*` | |
| `#types`, `#types/*` | `types/` | |
| `#constants/*` | `constants/*` | |
| `#config/*` | `config/*` | |
| `#adapters/*` | `adapters/*` | |
| `#tools/*` | `tools/*` | |
| `#data/*` | `data/*` | |
| `#styles/*` | `src/styles/*` | |
| `#assets/*` | `src/assets/*` | |
| `#locales/*` | `locales/*` | |
| `#tests/*` | `tests/*` | |

## Data Flow

1. Words stored as JSON in `data/[{SOURCE_DIR}/]words/{year}/{YYYYMMDD}.json` (SOURCE_DIR segment included only when set)
2. Loaded via Astro Content Collections (`src/content.config.ts`) at build time
3. `src/utils/word-data-utils.ts` provides cached `allWords` with computed derivatives
4. Statistics pre-computed once, not recalculated per page

## Environment

All config via environment variables validated in `astro.config.ts` (single source of truth). Four required: `SITE_URL`, `SITE_TITLE`, `SITE_DESCRIPTION`, `SITE_ID`. Everything else has defaults. Environment variables are accessed via `astro:env/client` in `src/` code. Four computed build-time constants (`__VERSION__`, `__RELEASE__`, `__TIMESTAMP__`, `__WORD_DATA_PATH__`) remain as Vite `define` globals. See `.env.example` for the full list.

## URL System

- `getUrl(path)` — relative URL with `BASE_PATH` for internal navigation
- `getFullUrl(path)` — absolute URL for SEO/social sharing
- Never hardcode paths; always use these helpers
- A route is written without a trailing slash (`/stats`, `ROUTES.*`); the helpers end a page URL in one (`/stats/`) and leave a file URL (`/rss.xml`) without. Pages are built as directories (`build.format: 'directory'`, `trailingSlash: 'always'`)
- `Astro.url.pathname` ends in a slash and already carries `BASE_PATH`: read it through `getPathname()` or `stripBasePath()`, never compare it raw, and never pass it to `getUrl()` or `getFullUrl()`, which take a route and always add the base

## Quality Gates

Run in order before committing (each catches different issues):

```sh
npm run lint                       # 1. Syntax/style (oxlint)
npm run typecheck                  # 2. Type correctness (tsc + astro check)
npm test                           # 3. Unit/component tests with coverage
npm run build                      # 4. Full build (catches runtime errors)
npm run test:e2e                   # 5. E2E tests against built site
```

All must pass: 0 lint errors or warnings (`options.denyWarnings` in `.oxlintrc.json` makes a warning fail), 0 TypeScript errors, 0 Astro warnings, all tests green with coverage met (80% across lines/functions/statements, 85% branches), build succeeds without `.env`, E2E tests pass.

## Conventions

These aren't enforced by tools, but the codebase follows them consistently:

- Comments above the line they describe, never inline
- No emojis anywhere in the codebase
- No log message prefixes (log levels are sufficient)
- Don't commit planning docs, investigation notes, or temporary files

## Releasing

1. Run all quality gates
2. Commit changes
3. `npm version minor --no-git-tag-version` (bumps `package.json` without auto-committing)
4. Commit: `chore: bump version to X.Y.0`
5. Tag: `vX.Y.0`
6. Push with tag: `git push && git push origin vX.Y.0`
7. Create release: `gh release create vX.Y.0 --generate-notes --notes-start-tag vPREV`

### Downstream sites

This repository is the engine. A downstream site (wordbug, wordbun) is a full copy of it in a repository of its own, with this one as its `upstream` remote: it adds its own words, keeps its own data, and runs the tools and the workflows itself. It is not a GitHub fork, and it differs from the engine only under `data/words/` and `public/images/`.

After releasing, sync each site with `npm run tool:sync`: it merges upstream on a `sync/upstream-*` branch, commits only after every quality gate passes, the last of them a build of the site's own words (from the sync after the one that brings this script in, since a sync runs the script the site already had), and never pushes (merge-based, no force push). A site's Deploy and Add Word are this repository's, so they call the reusable workflows with `./` at the site's own commit.

Two rules keep those merges clean:

- **The engine never tracks `data/words/` or `public/images/`.** They are the sites'. This repository's own words and cards are the demo's, under `data/demo/` and `public/demo/`. `tests/architecture/site-content.spec.ts` enforces it.
- **Engine files are changed only upstream.** Everything outside those two directories is the engine's, in a site too: make the change here and sync it. The favicons (`public/favicon.ico`, `public/favicon.svg`) are the only files both sides hold.

`docs/technical.md` (Downstream Sync) has the detail, and `docs/README.md` (Starting a Site) the steps for a new site.

## Contributing via Git

### Commits

Run all quality gates before committing. Stage specific files by name — avoid `git add -A` or `git add .` which can catch secrets or build artifacts. Write concise commit messages that explain the why, not the what.

### Pull Requests

- Keep PRs focused on a single concern
- Include a summary of what changed and why
- Reference related issues when applicable
- Ensure all quality gates pass on the branch

## Documentation

| Document | Purpose |
|----------|---------|
| `AGENTS.md` | Philosophy, principles, working guidance (this file) |
| `CLAUDE.md` | Symlink to `AGENTS.md` (Claude Code reads this) |
| `.github/copilot-instructions.md` | Distilled guidelines for GitHub Copilot |
| `.github/instructions/` | Scoped Copilot instructions (code review focus/exclusions) |
| `.github/pull_request_template.md` | PR body template (used by GitHub UI and PR skill) |
| `.agents/skills/` | Agent skills (validate, commit, pr) — tool-agnostic canonical location |
| `.claude/hooks/` | Safety hooks: block destructive commands, guard main branch |
| `.claude/settings.json` | Shared Claude Code config (hook registrations) |
| `.claude/skills` | Symlink to `.agents/skills/` (Claude Code reads this) |
| `docs/technical.md` | Architecture reference, file structure, environment details |
| `docs/agents/cli-patterns.md` | CLI tool patterns for token-efficient agent workflows |
| `docs/agents/backlog.md` | Known gaps and technical debt |
| `docs/agents/features.md` | Feature ideas, prioritized |
| `docs/README.md` | User-facing overview and quick start |

Update relevant docs when making architectural changes.
