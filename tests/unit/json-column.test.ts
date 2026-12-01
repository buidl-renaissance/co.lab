import { describe, expect, it } from 'vitest';
import { asStringList, decodeJson } from '@/lib/json-column';

describe('decodeJson', () => {
  it('parses JSON text and leaves already-parsed values alone', () => {
    expect(decodeJson('["music"]')).toEqual(['music']);
    expect(decodeJson(['artwork'])).toEqual(['artwork']);
    expect(decodeJson({ id: 'event' })).toEqual({ id: 'event' });
    expect(decodeJson(null)).toBeNull();
    expect(decodeJson('')).toBeNull();
  });

  it('returns the raw string when JSON.parse would throw (production tags rows)', () => {
    // Drizzle `mode: 'json'` does JSON.parse(value) and 500s on these.
    expect(() => JSON.parse('artwork')).toThrow(/not valid JSON/);
    expect(() => JSON.parse(['artwork'] as unknown as string)).toThrow(/not valid JSON/);
    expect(decodeJson('artwork')).toBe('artwork');
    expect(decodeJson('tags')).toBe('tags');
  });
});

describe('asStringList', () => {
  it('accepts a JSON array, a CSV, or a single token', () => {
    expect(asStringList('["music","art"]')).toEqual(['music', 'art']);
    expect(asStringList(['music', 'art'])).toEqual(['music', 'art']);
    expect(asStringList('artwork')).toEqual(['artwork']);
    expect(asStringList('art, music')).toEqual(['art', 'music']);
    expect(asStringList(null)).toEqual([]);
  });
});
