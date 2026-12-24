import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import * as db from '@/lib/local-db';
import type { CapAlert } from '@/types/cap-normalized';

const alert = (id: string, expires: string | null) => ({ id, expires }) as CapAlert;
const hour = (n: number) => new Date(Date.now() + n * 3600_000).toISOString();

describe('local-db', () => {
  beforeEach(async () => { await new Promise(r => { const q = indexedDB.deleteDatabase('geoalert-offline'); q.onsuccess = q.onerror = r; }); });

  it('upgrades a version 1 database', async () => {
    await new Promise<void>(resolve => {
      const req = indexedDB.open('geoalert-offline', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('alerts', { keyPath: 'id' });
      req.onsuccess = () => { req.result.close(); resolve(); };
    });
    await db.saveAlerts([alert('a', null)]);
    expect((await db.loadSavedAlerts())?.alerts.map(a => a.id)).toEqual(['a']);
  });

  it('prunes expired alerts and deletes on request', async () => {
    await db.saveAlerts([alert('live', hour(1)), alert('gone', hour(-1))]);
    expect((await db.loadSavedAlerts())?.alerts.map(a => a.id)).toEqual(['live']);
    await db.deleteSavedAlerts();
    expect(await db.loadSavedAlerts()).toBeNull();
  });

  it('stores only coarse coordinates and forgets them', async () => {
    await db.saveLocation({ lat: 28.613912, lon: 77.209021 });
    expect(await db.loadLocation()).toEqual({ lat: 28.61, lon: 77.21 });
    await db.forgetLocation();
    expect(await db.loadLocation()).toBeNull();
  });
});
