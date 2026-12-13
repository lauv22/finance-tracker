import pytest


def budget(**overrides):
    """A valid budget body. Pass keyword arguments to change fields."""
    body = {"category": "Food", "monthly_limit": 3000, "month": "2026-12"}
    body.update(overrides)
    return body


def add_tx(client, headers, **overrides):
    """Add a transaction (an expense in Food on 2026-12-05 unless told otherwise)."""
    body = {
        "amount": 500,
        "type": "expense",
        "category": "Food",
        "description": "lunch",
        "date": "2026-12-05",
    }
    body.update(overrides)
    r = client.post("/transactions/", json=body, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def add_budget(client, headers, **overrides):
    r = client.post("/budgets/", json=budget(**overrides), headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def progress(client, headers, budget_id):
    r = client.get(f"/budgets/{budget_id}/progress", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- Create, list, delete ----------
def test_create_budget(client, auth_headers):
    r = client.post("/budgets/", json=budget(), headers=auth_headers)
    assert r.status_code == 200
    body = r.json()
    assert body["category"] == "Food"
    assert body["monthly_limit"] == 3000
    assert body["month"] == "2026-12"


def test_budgets_require_login(client):
    assert client.get("/budgets/").status_code == 401
    assert client.post("/budgets/", json=budget()).status_code == 401


def test_delete_budget(client, auth_headers):
    created = add_budget(client, auth_headers)
    assert client.delete(f"/budgets/{created['id']}", headers=auth_headers).status_code == 200
    assert client.get("/budgets/", headers=auth_headers).json() == []
    assert client.delete(f"/budgets/{created['id']}", headers=auth_headers).status_code == 404


def test_filter_by_month(client, auth_headers):
    add_budget(client, auth_headers, month="2026-12")
    add_budget(client, auth_headers, month="2026-11")
    r = client.get("/budgets/?month=2026-12", headers=auth_headers)
    assert [b["month"] for b in r.json()] == ["2026-12"]
    assert len(client.get("/budgets/", headers=auth_headers).json()) == 2


# ---------- Duplicate rule ----------
def test_duplicate_budget_is_rejected(client, auth_headers):
    add_budget(client, auth_headers)
    r = client.post("/budgets/", json=budget(monthly_limit=5000), headers=auth_headers)
    assert r.status_code == 400
    assert "already exists" in r.json()["detail"]


def test_same_category_in_another_month_is_allowed(client, auth_headers):
    add_budget(client, auth_headers, month="2026-12")
    r = client.post("/budgets/", json=budget(month="2027-01"), headers=auth_headers)
    assert r.status_code == 200


def test_other_category_in_the_same_month_is_allowed(client, auth_headers):
    add_budget(client, auth_headers, category="Food")
    r = client.post("/budgets/", json=budget(category="Transport"), headers=auth_headers)
    assert r.status_code == 200


def test_editing_into_a_duplicate_is_rejected(client, auth_headers):
    add_budget(client, auth_headers, category="Food")
    transport = add_budget(client, auth_headers, category="Transport")

    # Turning the Transport budget into a second Food budget for the same month
    r = client.put(
        f"/budgets/{transport['id']}",
        json=budget(category="Food"),
        headers=auth_headers,
    )
    assert r.status_code == 400
    assert "already exists" in r.json()["detail"]

    # The Transport budget is unchanged
    items = {b["id"]: b for b in client.get("/budgets/", headers=auth_headers).json()}
    assert items[transport["id"]]["category"] == "Transport"


def test_editing_without_creating_a_duplicate_works(client, auth_headers):
    created = add_budget(client, auth_headers)
    # Keeping the same category and month must not count as a clash with itself
    r = client.put(
        f"/budgets/{created['id']}",
        json=budget(monthly_limit=4500),
        headers=auth_headers,
    )
    assert r.status_code == 200
    assert r.json()["monthly_limit"] == 4500


# ---------- Validation ----------
@pytest.mark.parametrize(
    "bad_fields",
    [
        {"month": "2026-13"},
        {"month": "2026-1"},
        {"month": "December"},
        {"month": "2026-12-01"},
        {"monthly_limit": 0},
        {"monthly_limit": -100},
        {"category": "Gym"},
    ],
    ids=[
        "month-13",
        "month-one-digit",
        "month-as-text",
        "month-with-day",
        "zero-limit",
        "negative-limit",
        "bad-category",
    ],
)
def test_invalid_budget_is_rejected(client, auth_headers, bad_fields):
    r = client.post("/budgets/", json=budget(**bad_fields), headers=auth_headers)
    assert r.status_code == 422


# ---------- Progress ----------
def test_progress_counts_only_matching_expenses(client, auth_headers):
    created = add_budget(client, auth_headers, category="Food", month="2026-12", monthly_limit=3000)

    add_tx(client, auth_headers, amount=500)                          # counts
    add_tx(client, auth_headers, amount=700)                          # counts
    add_tx(client, auth_headers, amount=5000, type="income")          # income: ignored
    add_tx(client, auth_headers, amount=900, date="2026-11-20")       # other month: ignored
    add_tx(client, auth_headers, amount=300, category="Transport")    # other category: ignored

    p = progress(client, auth_headers, created["id"])
    assert p["spent"] == 1200
    assert p["remaining"] == 1800
    assert p["percentage_used"] == 40.0
    assert p["over_budget"] is False


def test_progress_flags_over_budget(client, auth_headers):
    created = add_budget(client, auth_headers, monthly_limit=1000)
    add_tx(client, auth_headers, amount=1500)

    p = progress(client, auth_headers, created["id"])
    assert p["spent"] == 1500
    assert p["remaining"] == -500
    assert p["percentage_used"] == 150.0
    assert p["over_budget"] is True


def test_progress_with_no_spending(client, auth_headers):
    created = add_budget(client, auth_headers)
    p = progress(client, auth_headers, created["id"])
    assert p["spent"] == 0
    assert p["percentage_used"] == 0
    assert p["over_budget"] is False


# ---------- Privacy between users ----------
def test_users_cannot_see_each_others_budgets(client, make_user):
    alice = make_user(email="alice@example.com", username="alice")
    bob = make_user(email="bob@example.com", username="bob")
    created = add_budget(client, alice)

    assert client.get("/budgets/", headers=bob).json() == []
    assert client.get(f"/budgets/{created['id']}/progress", headers=bob).status_code == 404
    assert client.put(f"/budgets/{created['id']}", json=budget(monthly_limit=1), headers=bob).status_code == 404
    assert client.delete(f"/budgets/{created['id']}", headers=bob).status_code == 404

    # Alice's budget is untouched
    assert client.get("/budgets/", headers=alice).json()[0]["monthly_limit"] == 3000


def test_duplicate_rule_is_per_user(client, make_user):
    alice = make_user(email="alice@example.com", username="alice")
    bob = make_user(email="bob@example.com", username="bob")
    add_budget(client, alice)
    # Bob has no Food budget for 2026-12, so this is not a duplicate for him
    r = client.post("/budgets/", json=budget(), headers=bob)
    assert r.status_code == 200