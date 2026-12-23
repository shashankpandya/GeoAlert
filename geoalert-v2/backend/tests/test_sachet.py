"""Tests for the NDMA Sachet (India) feed helpers — no network or database."""
from app.services.sachet_feed import _parse_polygons, _dedupe, _centroid_point, _is_live_warning

POLY = b"""<alert><identifier>x</identifier>
<polygon>34.0,75.0 34.0,76.0 35.0,76.0 35.0,75.0 34.0,75.0</polygon>
<polygon>10.0,70.0 10.0,71.0 11.0,71.0 10.0,70.0</polygon></alert>"""


def test_polygon_files_use_lat_lon_order_and_become_multipolygon():
    g = _parse_polygons(POLY)
    assert g["type"] == "MultiPolygon" and len(g["coordinates"]) == 2
    assert g["coordinates"][0][0][0] == [75.0, 34.0]          # GeoJSON is [lon, lat]
    ring = g["coordinates"][0][0]
    assert ring[0] == ring[-1]


def test_single_polygon_and_garbage():
    one = b"<alert><polygon>1,1 1,2 2,2 1,1</polygon></alert>"
    assert _parse_polygons(one)["type"] == "Polygon"
    assert _parse_polygons(b"<alert><polygon>nope</polygon></alert>") is None
    assert _parse_polygons(b"not xml") is None


def test_dedupe_prefers_english():
    base = dict(alert_source="Punjab SDMA", disaster_type="Dense Fog", area_description="4 districts", effective_end_time="t")
    out = _dedupe([{**base, "actual_lang": "pa", "identifier": 1}, {**base, "actual_lang": "en", "identifier": 2}, {**base, "alert_source": "Other", "actual_lang": "hi", "identifier": 3}])
    assert sorted(i["identifier"] for i in out) == [2, 3]


def test_centroid_is_lon_lat():
    assert _centroid_point({"centroid": "74.8,33.7"}) == {"type": "Point", "coordinates": [74.8, 33.7]}
    assert _centroid_point({"centroid": "bad"}) is None


def test_only_actual_non_cancel_warnings_are_live():
    def cap(status, msg): return f"<cap:alert xmlns:cap='urn:oasis:names:tc:emergency:cap:1.2'><cap:status>{status}</cap:status><cap:msgType>{msg}</cap:msgType></cap:alert>".encode()
    assert _is_live_warning(cap("Actual", "Alert"))
    assert not _is_live_warning(cap("Test", "Alert"))
    assert not _is_live_warning(cap("Actual", "Cancel"))
