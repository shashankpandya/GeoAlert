"""
NWS (National Weather Service) feed integration.
Uses the free, unauthenticated NWS API v2 at api.weather.gov.
No API key required. Fetches active alerts for the US.
"""
from __future__ import annotations
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import httpx
from app.config import settings
from app.parsers.cap_parser import ParsedAlert, ParseError

logger = logging.getLogger(__name__)

NWS_API_BASE = "https://api.weather.gov"
NWS_HEADERS = {
    "User-Agent": f"GeoAlert/2.0 ({settings.GEOALERT_CONTACT})",
    "Accept": "application/geo+json",
}

SEVERITY_MAP = {
    "Extreme": "extreme",
    "Severe": "severe",
    "Moderate": "moderate",
    "Minor": "minor",
    "Unknown": "minor",
}

def _parse_nws_feature(feature: Dict[str, Any]) -> Optional[ParsedAlert]:
    """Convert a NWS GeoJSON Feature into a ParsedAlert."""
    try:
        props = feature.get("properties", {})
        geometry = feature.get("geometry")
        if geometry is None:
            geometry = {"type": "Point", "coordinates": [0.0, 0.0]}
        severity_raw = props.get("severity", "Unknown")
        severity = SEVERITY_MAP.get(severity_raw, "minor")
        external_id = props.get("id", "") or feature.get("id", "")
        event = props.get("event", "Weather Alert")
        headline = props.get("headline") or event
        description = props.get("description", "")
        instruction = props.get("instruction", "")
        effective = props.get("effective", datetime.now(timezone.utc).isoformat())
        expires = props.get("expires") or props.get("ends")
        if not expires:
            from datetime import timedelta
            expires = (datetime.now(timezone.utc) + timedelta(hours=6)).isoformat()
        onset = props.get("onset")
        area_desc = props.get("areaDesc", "")
        areas = [a.strip() for a in area_desc.split(";") if a.strip()] if area_desc else []
        import json
        return ParsedAlert(
            external_id=str(external_id),
            event=event,
            headline=headline[:500] if headline else event,
            description=description[:2000] if description else None,
            instruction=instruction[:1000] if instruction else None,
            severity=severity,
            effective=effective,
            expires=expires,
            onset=onset,
            areas=areas[:10],
            geometry=geometry,
            raw_cap=json.dumps(props),
        )
    except Exception as e:
        logger.warning(f"Failed to parse NWS feature: {e}")
        return None

async def fetch_nws_alerts(
    area: Optional[str] = None,
    severity: Optional[List[str]] = None,
    limit: int = 500,
) -> List[ParsedAlert]:
    """
    Fetch active alerts from the NWS API.

    Args:
        area: Optional 2-letter state code (e.g. 'CA', 'TX')
        severity: Optional list of severity levels to filter
        limit: Maximum alerts to return
    """
    url = f"{NWS_API_BASE}/alerts/active"
    # NWS rejects a "limit" query parameter on /alerts/active (HTTP 400), so trim client-side.
    params: Dict[str, Any] = {"status": "actual"}
    if area:
        params["area"] = area.upper()
    if severity:
        params["severity"] = ",".join(severity)

    async with httpx.AsyncClient(timeout=15.0) as client:
        try:
            response = await client.get(url, headers=NWS_HEADERS, params=params)
            response.raise_for_status()
            data = response.json()
        except httpx.HTTPStatusError as e:
            logger.error(f"NWS API HTTP error: {e}")
            return []
        except Exception as e:
            logger.error(f"NWS API request failed: {e}")
            return []

    features = data.get("features", [])[: max(1, min(limit, 500))]
    logger.info(f"NWS returned {len(features)} features")

    # Most NWS alerts (zone-based ones) carry no polygon, only a list of affected zones.
    # Resolve those to real shapes so they land on the map and in "near me" checks.
    zone_urls = []
    for feature in features:
        if not feature.get("geometry"):
            zone_urls.extend((feature.get("properties") or {}).get("affectedZones") or [])
    zones = await _resolve_zones(zone_urls)

    results = []
    for feature in features:
        if not feature.get("geometry"):
            geom = _union_zones((feature.get("properties") or {}).get("affectedZones") or [], zones)
            if geom:
                feature = {**feature, "geometry": geom}
        parsed = _parse_nws_feature(feature)
        if parsed:
            results.append(parsed)
    return results


# --- zone geometry resolution -------------------------------------------------
_ZONE_CACHE: Dict[str, Optional[Dict[str, Any]]] = {}
MAX_ZONE_FETCHES = 900       # per sync, to stay polite to api.weather.gov
MAX_ZONES_PER_ALERT = 12     # bigger alerts are drawn from their first zones
ZONE_CONCURRENCY = 8


async def _resolve_zones(urls: List[str]) -> Dict[str, Optional[Dict[str, Any]]]:
    import asyncio
    wanted = list(dict.fromkeys(u for u in urls if u))
    todo = [u for u in wanted if u not in _ZONE_CACHE][:MAX_ZONE_FETCHES]
    sem = asyncio.Semaphore(ZONE_CONCURRENCY)

    async def one(client: httpx.AsyncClient, url: str) -> None:
        async with sem:
            try:
                r = await client.get(url, headers=NWS_HEADERS)
                r.raise_for_status()
                _ZONE_CACHE[url] = r.json().get("geometry")
            except Exception as e:  # leave uncached so a later sync can retry
                logger.warning(f"NWS zone fetch failed for {url}: {e}")

    if todo:
        async with httpx.AsyncClient(timeout=15.0) as client:
            await asyncio.gather(*(one(client, u) for u in todo))
    return {u: _ZONE_CACHE.get(u) for u in wanted}


def _union_zones(zone_urls: List[str], zones: Dict[str, Optional[Dict[str, Any]]]) -> Optional[Dict[str, Any]]:
    """Combine zone shapes into one MultiPolygon (no geometry processing, just collection)."""
    polys: List[Any] = []

    def slim(poly: Any) -> Any:
        # ~1 km precision, consecutive duplicates dropped: keeps payloads small
        out = []
        for ring in poly:
            pts: List[Any] = []
            for x, y in ring:
                p = [round(x, 2), round(y, 2)]
                if not pts or pts[-1] != p:
                    pts.append(p)
            if len(pts) >= 4:
                out.append(pts)
        return out

    budget = 3000  # max vertices per alert; huge marine alerts are drawn from their first zones
    for url in zone_urls[:MAX_ZONES_PER_ALERT]:
        if budget <= 0:
            break
        g = zones.get(url)
        if not g:
            continue
        if g.get("type") == "Polygon":
            polys.append(slim(g["coordinates"]))
            budget -= sum(len(r) for r in polys[-1])
        elif g.get("type") == "MultiPolygon":
            polys.extend(slim(p) for p in g["coordinates"])
            budget -= sum(len(r) for poly in polys[-len(g["coordinates"]):] for r in poly)
    polys = [p for p in polys if p]
    return {"type": "MultiPolygon", "coordinates": polys} if polys else None
