"""
India feed: NDMA Sachet (https://sachet.ndma.gov.in), the national Common Alerting Protocol platform.

Sachet aggregates warnings issued by the India Meteorological Department (IMD), the Central Water
Commission, the Forest Survey of India and State Disaster Management Authorities. Each alert is
published as CAP 1.2 XML with a separate polygon file. No key is required.

The issuing agency is kept in the alert text ("Issued by Punjab SDMA via NDMA Sachet") so users see
exactly who said what; we never relabel a state alert as IMD or vice versa.
"""
from __future__ import annotations
import asyncio
import logging
from typing import Any, Dict, List, Optional

import httpx
from lxml import etree

from app.parsers.cap_parser import ParsedAlert, ParseError, parse_cap

logger = logging.getLogger(__name__)

SACHET_BASE = "https://sachet.ndma.gov.in/cap_public_website"
LIST_URL = f"{SACHET_BASE}/FetchAllAlertDetails"
XML_URL = f"{SACHET_BASE}/FetchXMLFile"
POLYGON_URL = f"{SACHET_BASE}/FetchPolygonXMLFile"
HEADERS = {"User-Agent": "GeoAlert/2.0 (emergency-alert-platform; +https://github.com/shashankpandya/GeoAlert)"}
CONCURRENCY = 6
MAX_VERTICES = 4000   # per alert; district-sized shapes are simplified to stay small


def _parse_polygons(xml_bytes: bytes) -> Optional[Dict[str, Any]]:
    """Sachet polygon files hold one or more <polygon> elements of 'lat,lon lat,lon …'. Returns GeoJSON."""
    try:
        root = etree.fromstring(xml_bytes)
    except etree.XMLSyntaxError:
        return None
    polys: List[Any] = []
    budget = MAX_VERTICES
    for el in root.iter("polygon"):
        if not el.text:
            continue
        ring: List[List[float]] = []
        for pair in el.text.split():
            try:
                lat, lon = pair.split(",")
                pt = [round(float(lon), 3), round(float(lat), 3)]
            except ValueError:
                continue
            if not ring or ring[-1] != pt:
                ring.append(pt)
        if len(ring) < 3:
            continue
        # Thin very dense outlines evenly instead of cutting them off.
        if len(ring) > max(60, budget // max(1, len(list(root.iter("polygon"))))):
            step = max(2, len(ring) // max(60, budget // max(1, len(list(root.iter("polygon"))))))
            ring = ring[::step]
        if ring[0] != ring[-1]:
            ring.append(ring[0])
        if len(ring) >= 4:
            polys.append([ring])
    if not polys:
        return None
    return {"type": "Polygon", "coordinates": polys[0]} if len(polys) == 1 else {"type": "MultiPolygon", "coordinates": polys}


def _is_live_warning(xml_bytes: bytes) -> bool:
    """True only for status=Actual and msgType other than Cancel (namespace-agnostic)."""
    try:
        root = etree.fromstring(xml_bytes)
    except etree.XMLSyntaxError:
        return False
    def text(tag: str) -> str:
        found = root.xpath(f"string(*[local-name()='{tag}'])")
        return str(found).strip()
    return text("status") == "Actual" and text("msgType") != "Cancel"


def _centroid_point(item: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    try:
        lon, lat = (float(x) for x in str(item.get("centroid", "")).split(","))
        return {"type": "Point", "coordinates": [lon, lat]}
    except ValueError:
        return None


def _dedupe(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """The same warning is often published once per language; keep the English copy."""
    best: Dict[tuple, Dict[str, Any]] = {}
    for it in items:
        key = (it.get("alert_source"), it.get("disaster_type"), it.get("area_description"), it.get("effective_end_time"))
        cur = best.get(key)
        if cur is None or (it.get("actual_lang") == "en" and cur.get("actual_lang") != "en"):
            best[key] = it
    return list(best.values())


async def fetch_sachet_alerts(limit: int = 500) -> List[ParsedAlert]:
    """Fetch active alerts for India from NDMA Sachet and return them as ParsedAlerts."""
    async with httpx.AsyncClient(timeout=20.0, headers=HEADERS, follow_redirects=True) as client:
        try:
            r = await client.get(LIST_URL)
            r.raise_for_status()
            items = r.json()
        except Exception as e:
            logger.error(f"Sachet list request failed: {e}")
            return []
        if not isinstance(items, list):
            logger.error("Sachet list had an unexpected shape")
            return []
        items = _dedupe(items)[:limit]
        sem = asyncio.Semaphore(CONCURRENCY)

        async def one(item: Dict[str, Any]) -> Optional[ParsedAlert]:
            ident = item.get("identifier")
            if not ident:
                return None
            async with sem:
                try:
                    xr = await client.get(XML_URL, params={"identifier": ident})
                    xr.raise_for_status()
                    parsed = parse_cap(xr.content)
                except (httpx.HTTPError, ParseError) as e:
                    logger.warning(f"Sachet alert {ident} skipped: {e}")
                    return None
                # Only real, current warnings — never tests, exercises or cancellations.
                if not _is_live_warning(xr.content):
                    return None
                geom = None
                try:
                    pr = await client.get(POLYGON_URL, params={"identifier": ident})
                    if pr.status_code == 200:
                        geom = _parse_polygons(pr.content)
                except httpx.HTTPError as e:
                    logger.warning(f"Sachet polygon {ident} failed: {e}")
            parsed.geometry = geom or _centroid_point(item) or parsed.geometry
            agency = (item.get("alert_source") or "").strip()
            lead = f"Issued by {agency} via NDMA Sachet." if agency else "Issued via NDMA Sachet."
            parsed.description = f"{lead} {parsed.description}".strip() if parsed.description else lead
            if not parsed.areas and item.get("area_description"):
                parsed.areas = [item["area_description"]]
            return parsed

        results = await asyncio.gather(*(one(i) for i in items))
    out = [p for p in results if p]
    logger.info(f"Sachet returned {len(items)} alerts, {len(out)} usable")
    return out
