import { describe, it, expect } from 'vitest';
import {
  ALL_LAYERS, atTime, hiddenProtected, inRegion, mapOrder, parseMapState, toFeatureCollection, writeMapState,
} from '@/lib/map-model';
import type { CapAlert } from '@/types/cap-normalized';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const at = (h: number) => new Date(NOW + h * 3_600_000).toISOString();

function alert(over: Partial<CapAlert> = {}): CapAlert {
  return {
    id: 'sachet:1', identifier: '1', feed: 'sachet', authority: 'official', sender: 'SDMA', sent: at(-2), status: 'Actual',
    msgType: 'Alert', references: [], incidents: [], category: 'Met', urgency: 'Expected', severity: 'Moderate', certainty: 'Likely',
    effective: at(-2), onset: null, expires: at(5),
    info: { language: 'en', event: 'Rain', headline: 'Rain', description: '', instruction: '', response: [] },
    otherInfo: [], area: { areaDesc: 'X', geometry: { type: 'Point', coordinates: [77.2, 28.6] }, geocodes: [] },
    sourceUrl: 'https://example.org', fetchedAt: at(0), stale: false, ...over,
  };
}

describe('time steps', () => {
  const current = alert();
  const ended = alert({ id: 'b', effective: at(-10), expires: at(-4) });
  const openEnded = alert({ id: 'c', effective: at(-1), expires: null });
  const all = [current, ended, openEnded];
  const ids = (l: CapAlert[]) => l.map(a => a.id);

  it('live drops expired items', () => expect(ids(atTime(all, 0, NOW))).toEqual(['sachet:1', 'c']));
  it('past shows what was in force then', () => expect(ids(atTime(all, -6, NOW))).toEqual(['b']));
  it('ahead shows only what expires inside the window', () => {
    expect(ids(atTime(all, 6, NOW))).toEqual(['sachet:1']);
    expect(atTime(all, 3, NOW)).toEqual([]);
  });
});

describe('URL state', () => {
  it('round-trips, rounded to about 1 km', () => {
    const q = writeMapState('?q=flood', { camera: { lat: 28.613912, lon: 77.209021, z: 6.04 }, layers: ['warnings', 'quakes'], region: 'india' });
    expect(q).toBe('?q=flood&lat=28.61&lon=77.21&z=6&layers=warnings,quakes&region=india');
    expect(parseMapState(q)).toEqual({ camera: { lat: 28.61, lon: 77.21, z: 6 }, layers: ['warnings', 'quakes'], region: 'india' });
  });
  it('writes no coordinates without a hand-moved camera and removes old ones', () => {
    expect(writeMapState('?lat=1&lon=2&z=3', { camera: null, layers: ALL_LAYERS, region: 'world' })).toBe('?region=world');
  });
  it('ignores bad values', () => {
    expect(parseMapState('?lat=abc&lon=500&region=mars&layers=nope')).toEqual({ camera: null, layers: [], region: null });
  });
});

describe('safety on the map', () => {
  const extreme = alert({ id: 'x', severity: 'Extreme', urgency: 'Immediate', sent: at(-9) });
  const minor = alert({ id: 'm', severity: 'Minor', sent: at(0) });
  it('lists protected warnings first', () => expect(mapOrder([minor, extreme])[0].id).toBe('x'));
  it('counts protected warnings the person has filtered out', () => {
    expect(hiddenProtected([extreme, minor], [minor])).toBe(1);
    expect(hiddenProtected([extreme, minor], [extreme])).toBe(0);
  });
});

describe('regions and map features', () => {
  it('keeps India feeds in India and places others by shape', () => {
    expect(inRegion(alert({ area: { areaDesc: '', geometry: null, geocodes: [] } }), 'india')).toBe(true);
    expect(inRegion(alert({ feed: 'usgs' }), 'india')).toBe(true);
    expect(inRegion(alert({ feed: 'usgs' }), 'us')).toBe(false);
  });
  it('omits alerts without a real location from the map', () => {
    const none = alert({ id: 'n', area: { areaDesc: '', geometry: null, geocodes: [] } });
    expect(toFeatureCollection([alert(), none]).features).toHaveLength(1);
  });
});
