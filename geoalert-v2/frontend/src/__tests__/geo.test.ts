import { describe, it, expect } from 'vitest';
import { pointInGeometry, distanceToGeometryKm, nearby, haversineKm, compactGeometry } from '@/lib/geo';
import { getGuidance } from '@/lib/guidance';

const square = { type: 'Polygon', coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]] };
const donut = { type: 'Polygon', coordinates: [square.coordinates[0], [[0.5, 0.5], [1.5, 0.5], [1.5, 1.5], [0.5, 1.5], [0.5, 0.5]]] };

describe('geo', () => {
  it('detects points inside and outside a polygon', () => {
    expect(pointInGeometry(square, { lat: 1, lon: 1 })).toBe(true);
    expect(pointInGeometry(square, { lat: 3, lon: 1 })).toBe(false);
  });
  it('respects holes', () => {
    expect(pointInGeometry(donut, { lat: 1, lon: 1 })).toBe(false);
    expect(pointInGeometry(donut, { lat: 0.2, lon: 0.2 })).toBe(true);
  });
  it('handles MultiPolygon', () => {
    const mp = { type: 'MultiPolygon', coordinates: [square.coordinates, [[[10, 10], [11, 10], [11, 11], [10, 11], [10, 10]]]] };
    expect(pointInGeometry(mp, { lat: 10.5, lon: 10.5 })).toBe(true);
  });
  it('distance is 0 inside and about 111 km per degree outside', () => {
    expect(distanceToGeometryKm(square, { lat: 1, lon: 1 })).toBe(0);
    expect(distanceToGeometryKm(square, { lat: 3, lon: 1 })).toBeGreaterThan(108);
    expect(distanceToGeometryKm(square, { lat: 3, lon: 1 })).toBeLessThan(114);
  });
  it('distance to a Point matches haversine; missing geometry is Infinity', () => {
    const d = distanceToGeometryKm({ type: 'Point', coordinates: [1, 0] }, { lat: 0, lon: 0 });
    expect(Math.abs(d - haversineKm({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }))).toBeLessThan(0.01);
    expect(distanceToGeometryKm(undefined, { lat: 0, lon: 0 })).toBe(Infinity);
  });
  it('nearby sorts inside first then by distance and applies the radius', () => {
    const items = [{ id: 'far', geometry: { type: 'Point', coordinates: [5, 0] } }, { id: 'in', geometry: square }, { id: 'near', geometry: { type: 'Point', coordinates: [2.5, 1] } }];
    const r = nearby(items, { lat: 1, lon: 1 }, 200);
    expect(r.map(x => x.item.id)).toEqual(['in', 'near']);
    expect(r[0].inside).toBe(true);
  });
  it('compactGeometry keeps small shapes and boxes huge ones', () => {
    expect(compactGeometry(square)?.approx).toBe(false);
    const big = { type: 'Polygon', coordinates: [Array.from({ length: 200 }, (_, i) => [Math.cos(i) * 5, Math.sin(i) * 5])] };
    const c = compactGeometry(big);
    expect(c?.approx).toBe(true);
    expect(((c!.geometry as { coordinates: number[][][] }).coordinates[0]).length).toBe(5);
  });
});

describe('guidance', () => {
  it('matches the right hazard', () => {
    expect(getGuidance('Tornado Warning').id).toBe('tornado');
    expect(getGuidance('Flash Flood Watch').id).toBe('flood');
    expect(getGuidance('Winter Storm Advisory').id).toBe('winter');
    expect(getGuidance('Severe Thunderstorm Warning').id).toBe('storm');
    expect(getGuidance('Excessive Heat Warning').id).toBe('heat');
    expect(getGuidance('Red Flag Warning').id).toBe('wildfire');
  });
  it('falls back to general advice', () => {
    expect(getGuidance('Something unusual').id).toBe('general');
  });
});

import { placeMatcher } from '@/lib/geo';
describe('placeMatcher', () => {
  it('matches full state names against abbreviations in area lists', () => {
    const m = placeMatcher('Texas');
    expect(m('flood watch dallas, tx, tarrant, tx')).toBe(true);
    expect(m('winter storm denver, co')).toBe(false);
    expect(m('mentions texas directly')).toBe(true);
  });
  it('does not match abbreviation inside other words', () => {
    expect(placeMatcher('oregon')('portland metro, or')).toBe(true);
    expect(placeMatcher('texas')('latex')).toBe(false);
  });
  it('empty query matches everything', () => { expect(placeMatcher('')('x')).toBe(true); });
});
