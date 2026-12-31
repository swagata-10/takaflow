from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint_reports_api_status() -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "takaflow-api"}


def test_allocation_preview_endpoint_returns_poisha_values() -> None:
    response = client.post(
        "/api/v1/allocations/preview",
        json={
            "income_poisha": 100_000,
            "rules": [
                {"key": "rent", "kind": "fixed", "value": 20_000},
                {"key": "savings", "kind": "percentage", "value": 5_000},
            ],
        },
    )

    assert response.status_code == 200
    assert response.json() == {
        "income_poisha": 100_000,
        "fixed_total_poisha": 20_000,
        "percentage_pool_poisha": 80_000,
        "unallocated_poisha": 40_000,
        "allocations": [
            {"key": "rent", "amount_poisha": 20_000},
            {"key": "savings", "amount_poisha": 40_000},
        ],
    }


def test_allocation_preview_rejects_percentage_total_above_100_percent() -> None:
    response = client.post(
        "/api/v1/allocations/preview",
        json={
            "income_poisha": 100_000,
            "rules": [
                {"key": "a", "kind": "percentage", "value": 6_000},
                {"key": "b", "kind": "percentage", "value": 5_000},
            ],
        },
    )

    assert response.status_code == 422
    assert "more than 100%" in response.json()["detail"]
