from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_internal_routes_need_the_api_key():
    calls = [
        ("get", "/api/admin/dashboard"),
        ("post", "/api/feeds/sync/nws"),
        ("post", "/api/feeds/sync/sachet"),
        ("post", "/api/sources/classify"),
        ("get", "/api/user/notification-preferences"),
        ("post", "/api/auth/register/complete"),
    ]
    for method, path in calls:
        assert getattr(client, method)(path).status_code == 401, path
        assert getattr(client, method)(path, headers={"X-API-Key": "wrong"}).status_code == 401, path


def test_fake_account_deletion_is_gone():
    assert client.post("/api/user/delete").status_code == 404
