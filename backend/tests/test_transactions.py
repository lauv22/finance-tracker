import pytest


def tx(**overrides):
    """A valid transaction body. Pass keyword arguments to change fields."""
    body = {
        "amount": 500,
        "type": "expense",
        "category": "Food",
        "description": "lunch",
        "date": "2026-12-01",
    }
    body.update(overrides)
    return body


def upload(client, headers, csv_text, filename="data.csv"):
    """Send a CSV file to the import endpoint, like the Import button does."""
    return client.post(
        "/transactions/import",
        files={"file": (filename, csv_text.encode("utf-8"), "text/csv")},
        headers=headers,
    )


def get_all(client, headers):
    return client.get("/transactions/", headers=headers).json()


BASIC_CSV = """date,description,amount,type
2026-12-01,room rent october,8000,expense
2026-12-04,monthly salary,35000,income
not-a-date,bad row example,100,expense
2026-12-10,bad amount example,abc,expense
"""


# ---------- Add, list, edit, delete ----------
def test_create_transaction(client, auth_headers):
    r = client.post("/transactions/", json=tx(), headers=auth_headers)
    assert r.status_code == 200
    body = r.json()
    assert body["amount"] == 500
    assert body["category"] == "Food"
    assert body["id"] > 0


def test_transactions_require_login(client):
    assert client.get("/transactions/").status_code == 401
    assert client.post("/transactions/", json=tx()).status_code == 401


def test_list_is_newest_first(client, auth_headers):
    client.post("/transactions/", json=tx(date="2026-11-01", description="older"), headers=auth_headers)
    client.post("/transactions/", json=tx(date="2026-12-05", description="newer"), headers=auth_headers)
    items = get_all(client, auth_headers)
    assert [t["description"] for t in items] == ["newer", "older"]


def test_update_transaction(client, auth_headers):
    created = client.post("/transactions/", json=tx(), headers=auth_headers).json()
    r = client.put(
        f"/transactions/{created['id']}",
        json=tx(amount=750, category="Transport"),
        headers=auth_headers,
    )
    assert r.status_code == 200
    assert r.json()["amount"] == 750
    assert r.json()["category"] == "Transport"


def test_delete_transaction(client, auth_headers):
    created = client.post("/transactions/", json=tx(), headers=auth_headers).json()
    url = f"/transactions/{created['id']}"
    assert client.delete(url, headers=auth_headers).status_code == 200
    assert client.get(url, headers=auth_headers).status_code == 404


def test_unknown_transaction_returns_404(client, auth_headers):
    assert client.get("/transactions/9999", headers=auth_headers).status_code == 404


# ---------- Validation ----------
@pytest.mark.parametrize(
    "bad_fields",
    [
        {"amount": -50},
        {"amount": 0},
        {"type": "transfer"},
        {"category": "Gym"},
        {"date": "1999-12-31"},
        {"date": "2099-01-01"},
        {"amount": 1e12},
    ],
    ids=[
        "negative-amount",
        "zero-amount",
        "bad-type",
        "bad-category",
        "date-too-old",
        "date-too-far-ahead",
        "amount-too-big",
    ],
)
def test_invalid_transaction_is_rejected(client, auth_headers, bad_fields):
    r = client.post("/transactions/", json=tx(**bad_fields), headers=auth_headers)
    assert r.status_code == 422


# ---------- Privacy between users ----------
def test_users_cannot_see_each_others_transactions(client, make_user):
    alice = make_user(email="alice@example.com", username="alice")
    bob = make_user(email="bob@example.com", username="bob")

    created = client.post("/transactions/", json=tx(), headers=alice).json()
    url = f"/transactions/{created['id']}"

    # Bob sees nothing, and cannot read, edit or delete Alice's transaction
    assert get_all(client, bob) == []
    assert client.get(url, headers=bob).status_code == 404
    assert client.put(url, json=tx(amount=1), headers=bob).status_code == 404
    assert client.delete(url, headers=bob).status_code == 404

    # Alice's transaction is untouched
    assert client.get(url, headers=alice).json()["amount"] == 500


# ---------- CSV import ----------
def test_import_reports_good_and_bad_rows(client, auth_headers):
    r = upload(client, auth_headers, BASIC_CSV)
    assert r.status_code == 200
    body = r.json()
    assert body["imported"] == 2
    assert body["error_count"] == 2
    # Row numbers count the header as row 1
    assert [e["row"] for e in body["errors"]] == [4, 5]


def test_import_fills_in_categories(client, auth_headers):
    upload(client, auth_headers, BASIC_CSV)
    items = {t["description"]: t for t in get_all(client, auth_headers)}

    # The model is confident about this one. If you change the training data
    # and this fails, check what the model now predicts for it.
    assert items["room rent october"]["category"] == "Rent"

    # Income skips the model and goes to "Other"
    assert items["monthly salary"]["type"] == "income"
    assert items["monthly salary"]["category"] == "Other"


def test_importing_the_same_file_twice_skips_duplicates(client, auth_headers):
    upload(client, auth_headers, BASIC_CSV)
    r = upload(client, auth_headers, BASIC_CSV)
    assert r.json()["imported"] == 0
    assert r.json()["skipped_duplicates"] == 2
    assert len(get_all(client, auth_headers)) == 2


def test_duplicates_are_checked_per_user(client, make_user):
    alice = make_user(email="alice@example.com", username="alice")
    bob = make_user(email="bob@example.com", username="bob")
    upload(client, alice, BASIC_CSV)
    # Bob uploading the same file is not a duplicate for him
    r = upload(client, bob, BASIC_CSV)
    assert r.json()["imported"] == 2


def test_import_without_type_column_uses_the_amount_sign(client, auth_headers):
    csv_text = (
        "date,description,amount\n"
        "2026-12-01,lunch with friends,-640\n"
        "2026-12-02,freelance payment,4000\n"
    )
    assert upload(client, auth_headers, csv_text).json()["imported"] == 2
    items = {t["description"]: t for t in get_all(client, auth_headers)}
    assert items["lunch with friends"]["type"] == "expense"
    assert items["lunch with friends"]["amount"] == 640
    assert items["freelance payment"]["type"] == "income"


def test_import_keeps_a_valid_category_from_the_file(client, auth_headers):
    csv_text = (
        "date,description,amount,type,category\n"
        "2026-12-01,something odd,500,expense,shopping\n"
    )
    body = upload(client, auth_headers, csv_text).json()
    assert body["imported"] == 1
    assert body["auto_categorized"] == 0
    assert get_all(client, auth_headers)[0]["category"] == "Shopping"


def test_import_rejects_a_non_csv_file(client, auth_headers):
    r = upload(client, auth_headers, "hello", filename="notes.txt")
    assert r.status_code == 400


def test_import_rejects_missing_columns(client, auth_headers):
    r = upload(client, auth_headers, "date,amount\n2026-12-01,500\n")
    assert r.status_code == 400
    assert "description" in r.json()["detail"]


def test_import_rejects_a_header_with_no_rows(client, auth_headers):
    r = upload(client, auth_headers, "date,description,amount\n")
    assert r.status_code == 400


def test_import_rejects_an_oversized_file(client, auth_headers):
    big = "date,description,amount\n" + "x" * 1_000_001
    r = upload(client, auth_headers, big)
    assert r.status_code == 400


def test_import_requires_login(client):
    r = client.post(
        "/transactions/import",
        files={"file": ("data.csv", b"date,description,amount\n", "text/csv")},
    )
    assert r.status_code == 401