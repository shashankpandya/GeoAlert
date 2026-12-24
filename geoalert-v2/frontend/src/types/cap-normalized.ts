/** Shared contract: every feed is normalised to this shape (OASIS CAP v1.2 vocabulary). */

export type FeedId = 'sachet' | 'imd' | 'usgs' | 'nws' | 'eonet' | 'gdacs';

export type CapSeverity = 'Extreme' | 'Severe' | 'Moderate' | 'Minor' | 'Unknown';
export type CapUrgency = 'Immediate' | 'Expected' | 'Future' | 'Past' | 'Unknown';
export type CapCertainty = 'Observed' | 'Likely' | 'Possible' | 'Unlikely' | 'Unknown';
export type CapMsgType = 'Alert' | 'Update' | 'Cancel' | 'Ack' | 'Error';

/**
 * official      — a warning authority (NDMA SACHET, IMD, NWS, USGS, GDACS)
 * observational — science catalogue, not a warning (NASA EONET)
 * community     — unverified public report
 */
export type Authority = 'official' | 'observational' | 'community';

export interface CapGeocode { name: string; value: string }

export interface CapArea {
  areaDesc: string;
  /** Closed rings, [lon, lat]. Null when the source publishes no shape. */
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon | GeoJSON.Point | null;
  /** e.g. { name: 'LGD District Code', value: '123' } from SACHET */
  geocodes: CapGeocode[];
}

/** One <info> block; feeds may publish several languages. */
export interface CapInfo {
  language: string;
  event: string;
  headline: string;
  description: string;
  instruction: string;
  /** CAP responseType values, e.g. 'Evacuate', 'Shelter' */
  response: string[];
}

export interface CapAlert {
  /** Stable and unique across feeds: `${feed}:${identifier}` */
  id: string;
  identifier: string;
  feed: FeedId;
  authority: Authority;
  /** Who issued it, as the source states it */
  sender: string;
  sent: string;            // ISO 8601 with offset or Z
  status: 'Actual';        // exercises and tests are dropped at ingestion
  msgType: CapMsgType;
  references: string[];
  incidents: string[];
  category: string;        // CAP category or source category
  urgency: CapUrgency;
  severity: CapSeverity;   // 'Unknown' is shown to people as "Unrated"
  certainty: CapCertainty;
  effective: string;
  onset: string | null;
  expires: string | null;  // null when the source gives no expiry
  /** Primary text (English when available) */
  info: CapInfo;
  otherInfo: CapInfo[];
  area: CapArea;
  sourceUrl: string;
  fetchedAt: string;
  /** True when served from cache because the latest fetch failed or is overdue */
  stale: boolean;
}

export interface CapAlertsResponse {
  alerts: CapAlert[];
  generatedAt: string;
  feeds: import('./feed-health').FeedHealth[];
  /** Alerts left out to keep the payload small; never includes protected warnings */
  omitted: number;
}
