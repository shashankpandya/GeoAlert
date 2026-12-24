/** OASIS CAP 1.2 XML parser. Namespace prefixes are ignored; malformed documents are rejected. */
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type { CapAlert, CapGeocode, CapInfo } from '@/types/cap-normalized';
import { CERTAINTIES, MSG_TYPES, SEVERITIES, URGENCIES, closeRing, oneOf, polygonsToGeometry, toIso } from './normalize';

export class CapParseError extends Error {}

export interface ParsedCap
  extends Pick<CapAlert, 'identifier' | 'sender' | 'sent' | 'msgType' | 'references' | 'incidents' | 'category' |
    'urgency' | 'severity' | 'certainty' | 'effective' | 'onset' | 'expires' | 'info' | 'otherInfo' | 'area'> {
  status: string;
  polygonUrl: string | null;
}

const LIST_TAGS = new Set(['info', 'area', 'parameter', 'geocode', 'responseType', 'polygon', 'category']);
const parser = new XMLParser({
  removeNSPrefix: true, ignoreAttributes: true, parseTagValue: false, trimValues: true,
  isArray: name => LIST_TAGS.has(name),
});

type Node = Record<string, unknown>;
const list = (v: unknown): Node[] => (Array.isArray(v) ? (v as Node[]) : []);
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** CAP polygons are "lat,lon lat,lon …"; GeoJSON wants [lon, lat]. */
export function parsePolygonText(s: string) {
  return closeRing(s.trim().split(/\s+/).map(pair => {
    const [lat, lon] = pair.split(',').map(Number);
    return pair.includes(',') ? [lon, lat] : [NaN, NaN];
  }));
}

export function parseXml(xml: string): Node {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new CapParseError('document type declarations are not accepted');
  const valid = XMLValidator.validate(xml);
  if (valid !== true) throw new CapParseError(`malformed XML: ${valid.err.msg}`);
  return parser.parse(xml) as Node;
}

export function parseCap(xml: string): ParsedCap {
  const a = parseXml(xml).alert as Node | undefined;
  if (!a) throw new CapParseError('no <alert> element');
  const identifier = text(a.identifier);
  const sent = toIso(text(a.sent));
  const infos = list(a.info);
  if (!identifier || !sent || !infos.length) throw new CapParseError('missing identifier, sent or info');

  const primary = infos.find(i => /^en/i.test(text(i.language))) ?? infos[0];
  const toInfo = (i: Node): CapInfo => ({
    language: text(i.language) || 'en-US',
    event: text(i.event) || 'Alert',
    headline: text(i.headline) || text(i.event) || 'Alert',
    description: text(i.description),
    instruction: text(i.instruction),
    response: list(i.responseType).map(r => text(r)).filter(Boolean),
  });

  const areas = list(primary.area);
  const geocodes: CapGeocode[] = [];
  const rings = [];
  for (const area of areas) {
    for (const g of list(area.geocode)) {
      const name = text(g.valueName), value = text(g.value);
      if (name && value) geocodes.push({ name, value });
    }
    for (const p of (Array.isArray(area.polygon) ? area.polygon : []) as unknown[]) {
      const ring = parsePolygonText(text(p));
      if (ring) rings.push([ring]);
    }
  }
  const param = list(primary.parameter).find(p => /polygon\s*url/i.test(text(p.valueName)));

  return {
    identifier,
    sender: text(primary.senderName) || text(a.sender) || 'Unknown sender',
    sent,
    status: text(a.status),
    msgType: oneOf(text(a.msgType), MSG_TYPES, 'Alert'),
    // "sender,identifier,sent sender,identifier,sent"
    references: text(a.references).split(/\s+/).map(r => r.split(',')[1]).filter(Boolean),
    incidents: text(a.incidents).split(/\s+/).filter(Boolean),
    category: (Array.isArray(primary.category) ? text(primary.category[0]) : '') || 'Other',
    urgency: oneOf(text(primary.urgency), URGENCIES, 'Unknown'),
    severity: oneOf(text(primary.severity), SEVERITIES, 'Unknown'),
    certainty: oneOf(text(primary.certainty), CERTAINTIES, 'Unknown'),
    effective: toIso(text(primary.effective)) ?? sent,
    onset: toIso(text(primary.onset)),
    expires: toIso(text(primary.expires)),
    info: toInfo(primary),
    otherInfo: infos.filter(i => i !== primary).map(toInfo),
    area: {
      areaDesc: areas.map(x => text(x.areaDesc)).filter(Boolean).join('; '),
      geometry: polygonsToGeometry(rings),
      geocodes,
    },
    polygonUrl: param ? text(param.value) || null : null,
  };
}
