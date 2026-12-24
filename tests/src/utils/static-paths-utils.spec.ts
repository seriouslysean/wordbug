import { afterEach, describe, expect, it, vi } from 'vitest';

import { generateStatsStaticPaths } from '#astro-utils/static-paths-utils';

describe('src/utils/static-paths-utils', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('generateStatsStaticPaths', () => {
    it('pairs every props type with the matching words shape', () => {
      const paths = generateStatsStaticPaths();
      const types = new Set(paths.map(({ props }) => props.type));

      expect(types).toEqual(new Set(['word-list', 'milestone']));
      for (const { props } of paths) {
        expect(typeof props.description).toBe('string');
        expect(props.words.every(word => (props.type === 'milestone') === ('label' in word))).toBe(true);
      }
    });

    it('builds the milestone pages from labelled words', () => {
      const paths = generateStatsStaticPaths();
      const milestones = paths.find(({ params }) => params.stat === 'milestone-words');

      expect(milestones?.props.type).toBe('milestone');
      if (milestones?.props.type !== 'milestone') {
        throw new Error('Milestone route is missing milestone props');
      }
      expect(milestones.props.words[0]?.label).toBe('1st Word');
    });

    // As the longest streak is counted: the same words are often both
    it('counts the days of the current streak from its oldest word', () => {
      vi.useFakeTimers({ now: new Date(2025, 0, 21, 12) });

      const page = generateStatsStaticPaths().find(({ params }) => params.stat === 'current-streak');
      if (page?.props.type !== 'milestone') {
        throw new Error('Current streak route is missing milestone props');
      }

      expect(page.props.words.map(({ date, label }) => [date, label])).toEqual([
        ['20250119', '1st Day'],
        ['20250120', '2nd Day'],
        ['20250121', '3rd Day'],
      ]);
    });
  });
});
