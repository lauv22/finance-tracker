from datetime import date, timedelta

import pytest


def months_ahead(n):
    """The first day of the month that is n months from now.
    The app counts goal months by year and month only, so this gives exactly n months
    left whatever day you run the tests, and the tests never go stale."""
    t = date.today()
    index = t.year * 12 + (t.month - 1) + n
    return date(index // 12, index % 12 + 1, 1)


def goal(**overrides):
    """A valid goal body: save Rs. 1000 over 4 months, starting today."""
    body = {
        "name": "Pokhara Trip",
        "target_amount": 1000,
        "start_date": date.today().isoformat(),
        "target_date": months_ahead(4).isoformat(),
    }
    body.update(overrides)
    return body


def add_goal(client, headers, **overrides):
    r = client.post("/goals/", json=goal(**overrides), headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def contribute(client, headers, goal_id, amount):
    return client.post(f"/goals/{goal_id}/contribute", json={"amount": amount}, headers=headers)


# ---------- Create ----------
def test_create_goal(client, auth_headers):
    body = add_goal(client, auth_headers)
    assert body["name"] == "Pokhara Trip"
    assert body["status"] == "active"
    assert body["current_saved"] == 0
    assert body["monthly_contribution"] == 250.0   # Rs. 1000 over 4 months


def test_goals_require_login(client):
    assert client.get("/goals/").status_code == 401
    assert client.post("/goals/", json=goal()).status_code == 401


def test_target_date_must_be_after_start_date(client, auth_headers):
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    r = client.post("/goals/", json=goal(target_date=yesterday), headers=auth_headers)
    assert r.status_code == 400
    assert "after the start date" in r.json()["detail"]


def test_target_date_must_be_in_the_future(client, auth_headers):
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    # Start date is far in the past, so only the "future" rule is broken
    r = client.post(
        "/goals/",
        json=goal(start_date="2020-01-01", target_date=yesterday),
        headers=auth_headers,
    )
    assert r.status_code == 400
    assert "in the future" in r.json()["detail"]


@pytest.mark.parametrize(
    "bad_fields",
    [{"target_amount": 0}, {"target_amount": -5}, {"name": "   "}],
    ids=["zero-target", "negative-target", "blank-name"],
)
def test_invalid_goal_is_rejected(client, auth_headers, bad_fields):
    r = client.post("/goals/", json=goal(**bad_fields), headers=auth_headers)
    assert r.status_code == 422


# ---------- Contributions ----------
def test_contribution_updates_progress_and_recalculates(client, auth_headers):
    created = add_goal(client, auth_headers)
    r = contribute(client, auth_headers, created["id"], 400)
    assert r.status_code == 200
    body = r.json()
    assert body["current_saved"] == 400
    assert body["status"] == "active"
    assert body["monthly_contribution"] == 150.0   # Rs. 600 left over 4 months


def test_reaching_the_target_completes_the_goal(client, auth_headers):
    created = add_goal(client, auth_headers)
    body = contribute(client, auth_headers, created["id"], 1000).json()
    assert body["status"] == "completed"
    assert body["current_saved"] == 1000
    assert body["monthly_contribution"] == 0


def test_over_contributing_also_completes_the_goal(client, auth_headers):
    created = add_goal(client, auth_headers)
    body = contribute(client, auth_headers, created["id"], 1500).json()
    assert body["status"] == "completed"


def test_cannot_contribute_to_a_completed_goal(client, auth_headers):
    created = add_goal(client, auth_headers)
    contribute(client, auth_headers, created["id"], 1000)
    r = contribute(client, auth_headers, created["id"], 50)
    assert r.status_code == 400


@pytest.mark.parametrize("amount", [0, -50], ids=["zero", "negative"])
def test_invalid_contribution_is_rejected(client, auth_headers, amount):
    created = add_goal(client, auth_headers)
    r = contribute(client, auth_headers, created["id"], amount)
    assert r.status_code == 422
    # Nothing was subtracted or added
    assert client.get(f"/goals/{created['id']}", headers=auth_headers).json()["current_saved"] == 0


# ---------- Editing ----------
def test_lowering_the_target_below_savings_completes_the_goal(client, auth_headers):
    created = add_goal(client, auth_headers)
    contribute(client, auth_headers, created["id"], 400)

    r = client.put(f"/goals/{created['id']}", json=goal(target_amount=300), headers=auth_headers)
    assert r.status_code == 200
    assert r.json()["status"] == "completed"
    assert r.json()["monthly_contribution"] == 0


def test_raising_the_target_reopens_a_completed_goal(client, auth_headers):
    created = add_goal(client, auth_headers)
    contribute(client, auth_headers, created["id"], 400)
    client.put(f"/goals/{created['id']}", json=goal(target_amount=300), headers=auth_headers)

    r = client.put(f"/goals/{created['id']}", json=goal(target_amount=2000), headers=auth_headers)
    body = r.json()
    assert body["status"] == "active"
    assert body["current_saved"] == 400
    assert body["monthly_contribution"] == 400.0   # Rs. 1600 left over 4 months


def test_cannot_move_the_target_date_into_the_past(client, auth_headers):
    created = add_goal(client, auth_headers)
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    r = client.put(
        f"/goals/{created['id']}",
        json=goal(start_date="2020-01-01", target_date=yesterday),
        headers=auth_headers,
    )
    assert r.status_code == 400
    assert "in the future" in r.json()["detail"]


# ---------- Privacy between users and delete ----------
def test_users_cannot_access_each_others_goals(client, make_user):
    alice = make_user(email="alice@example.com", username="alice")
    bob = make_user(email="bob@example.com", username="bob")
    created = add_goal(client, alice)
    url = f"/goals/{created['id']}"

    assert client.get("/goals/", headers=bob).json() == []
    assert client.get(url, headers=bob).status_code == 404
    assert contribute(client, bob, created["id"], 100).status_code == 404
    assert client.put(url, json=goal(name="Hacked"), headers=bob).status_code == 404
    assert client.delete(url, headers=bob).status_code == 404

    # Alice's goal is untouched
    mine = client.get(url, headers=alice).json()
    assert mine["name"] == "Pokhara Trip"
    assert mine["current_saved"] == 0


def test_delete_goal(client, auth_headers):
    created = add_goal(client, auth_headers)
    url = f"/goals/{created['id']}"
    assert client.delete(url, headers=auth_headers).status_code == 200
    assert client.get(url, headers=auth_headers).status_code == 404