import { describe, expect, it } from 'vitest';
import { computeJsonEtag, matchesIfNoneMatch } from '../../../src/lib/http-cache.js';

describe('http-cache helpers', () => {
  it('computeJsonEtag es determinístico y cambia cuando varía el contenido', () => {
    const etagA1 = computeJsonEtag([{ id: '1', name: 'Fuerza' }]);
    const etagA2 = computeJsonEtag([{ id: '1', name: 'Fuerza' }]);
    const etagB = computeJsonEtag([{ id: '1', name: 'Hipertrofia' }]);

    expect(etagA1).toMatch(/^W\/"[A-Za-z0-9_-]+"$/);
    expect(etagA1).toBe(etagA2);
    expect(etagA1).not.toBe(etagB);
  });

  it('matchesIfNoneMatch soporta coincidencia débil, listas separadas por coma y comodín', () => {
    const current = 'W/"abc123xyz"';

    expect(matchesIfNoneMatch(undefined, current)).toBe(false);
    expect(matchesIfNoneMatch('', current)).toBe(false);
    expect(matchesIfNoneMatch('W/"otro"', current)).toBe(false);

    expect(matchesIfNoneMatch('W/"abc123xyz"', current)).toBe(true);
    expect(matchesIfNoneMatch('"abc123xyz"', current)).toBe(true);
    expect(matchesIfNoneMatch('W/"viejo", W/"abc123xyz"', current)).toBe(true);
    expect(matchesIfNoneMatch('*', current)).toBe(true);
  });
});
