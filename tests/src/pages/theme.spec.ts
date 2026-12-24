import { afterEach, describe, expect, it } from 'vitest';
import { GET } from '#pages/theme.css.ts';

// The endpoint takes Astro's APIContext and reads none of it
const getTheme = async (): Promise<string> => {
  const response = await Reflect.apply(GET, undefined, [{}]);
  return response.text();
};

describe('theme stylesheet', () => {
  afterEach(() => {
    mockEnv.COLOR_DARK_TEXT = undefined;
    mockEnv.COLOR_DARK_BACKGROUND = undefined;
  });

  // Light text with no dark background is unreadable on the light one
  it('has no dark colors until a dark background is set', async () => {
    mockEnv.COLOR_DARK_TEXT = '#eeeeee';

    expect(await getTheme()).not.toContain('prefers-color-scheme: dark');

    mockEnv.COLOR_DARK_BACKGROUND = '#111111';

    expect(await getTheme()).toContain('--color-background: #111111; --color-text: #eeeeee');
  });
});
