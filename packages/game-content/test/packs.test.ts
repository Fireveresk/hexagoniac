import { describe, expect, it } from 'vitest';

import { loadScenarioPack, loadThemePack } from '../src/index.js';

describe('bundled packs', () => {
  it('loads two themes with different visuals and locale variants', async () => {
    const base = await loadThemePack('content/themes/default');
    const ember = await loadThemePack('content/themes/ember');

    expect(ember.manifest.id).toBe('ember');
    expect(ember.manifest.tokens.colors.accent).not.toBe(base.manifest.tokens.colors.accent);
    expect(ember.manifest.tokens.fog.visible).not.toBe(base.manifest.tokens.fog.visible);
    expect(ember.locales.ru?.['world.legend']).not.toBe(base.locales.ru?.['world.legend']);
    expect(Object.keys(ember.locales.ru ?? {}).sort()).toEqual(
      Object.keys(base.locales.ru ?? {}).sort(),
    );
  });

  it('loads two scenarios with different allowlisted parameters', async () => {
    const base = await loadScenarioPack('content/scenarios/default');
    const ember = await loadScenarioPack('content/scenarios/ember');

    expect(ember.manifest.parameters.world.radius).toBe(10);
    expect(ember.manifest.parameters.events.chancePerMille).not.toBe(
      base.manifest.parameters.events.chancePerMille,
    );
    expect(ember.manifest.parameters.combat.tiers).toHaveLength(5);
  });
});
