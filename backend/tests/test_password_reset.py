import pytest

from app import models
from app.database import get_db
from app.routers import users as users_module


@pytest.fixture()
def outbox(monkeypatch):
    """Catches reset emails instead of sending them. Each entry is (address, link).
    It also turns the one-request-a-minute limit off, so tests can ask repeatedly."""
    sent = []
    monkeypatch.setattr(
        users_module,
        "send_password_reset_email",
        lambda to, link: sent.append((to, link)),
    )
    monkeypatch.setattr(users_module, "RESET_COOLDOWN_SECONDS", 0)
    return sent


def request_reset(client, email="a@example.com"):
    return client.post("/users/forgot-password", json={"email": email})


def reset(client, token, new_password="brandnewpass1"):
    return client.post(
        "/users/reset-password",
        json={"token": token, "new_password": new_password},
    )


def login(client, email, password):
    return client.post("/users/login", data={"username": email, "password": password})


def token_from(link):
    return link.split("token=")[1]


# ---------- Asking for a link ----------
def test_forgot_password_emails_a_reset_link(client, make_user, outbox):
    make_user(email="a@example.com", username="alice")
    r = request_reset(client)
    assert r.status_code == 200
    assert len(outbox) == 1
    address, link = outbox[0]
    assert address == "a@example.com"
    assert link.startswith(f"{users_module.FRONTEND_URL}/reset-password?token=")


def test_unknown_email_gets_the_same_answer_and_no_email(client, make_user, outbox):
    make_user(email="a@example.com", username="alice")
    known = request_reset(client, "a@example.com")
    unknown = request_reset(client, "nobody@example.com")
    # Nobody can use this to find out who has an account
    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()
    assert len(outbox) == 1


def test_email_match_ignores_capital_letters(client, make_user, outbox):
    make_user(email="a@example.com", username="alice")
    assert request_reset(client, "A@Example.COM").status_code == 200
    assert len(outbox) == 1


def test_malformed_email_is_rejected(client, outbox):
    assert request_reset(client, "not-an-email").status_code == 422
    assert outbox == []


def test_rapid_repeat_requests_send_only_one_email(client, make_user, outbox, monkeypatch):
    monkeypatch.setattr(users_module, "RESET_COOLDOWN_SECONDS", 60)
    make_user(email="a@example.com", username="alice")
    assert request_reset(client).status_code == 200
    assert request_reset(client).status_code == 200
    assert len(outbox) == 1


# ---------- Using a link ----------
def test_reset_changes_the_password(client, make_user, outbox):
    make_user(email="a@example.com", username="alice", password="oldpassword1")
    request_reset(client)
    token = token_from(outbox[0][1])

    assert reset(client, token, "brandnewpass1").status_code == 200
    assert login(client, "a@example.com", "brandnewpass1").status_code == 200
    assert login(client, "a@example.com", "oldpassword1").status_code == 401


def test_reset_link_works_only_once(client, make_user, outbox):
    make_user(email="a@example.com", username="alice")
    request_reset(client)
    token = token_from(outbox[0][1])

    assert reset(client, token).status_code == 200
    assert reset(client, token, "anotherpass123").status_code == 400


def test_unknown_token_is_rejected(client):
    assert reset(client, "this-token-was-never-issued").status_code == 400


def test_expired_link_is_rejected(client, make_user, outbox, monkeypatch):
    monkeypatch.setattr(users_module, "RESET_TOKEN_MINUTES", -1)  # already expired when created
    make_user(email="a@example.com", username="alice")
    request_reset(client)
    token = token_from(outbox[0][1])
    assert reset(client, token).status_code == 400


def test_short_new_password_is_rejected_and_link_still_works(client, make_user, outbox):
    make_user(email="a@example.com", username="alice")
    request_reset(client)
    token = token_from(outbox[0][1])

    assert reset(client, token, "abc").status_code == 422
    assert reset(client, token, "a-long-enough-password").status_code == 200


def test_new_request_cancels_the_old_link(client, make_user, outbox):
    make_user(email="a@example.com", username="alice")
    request_reset(client)
    request_reset(client)
    first = token_from(outbox[0][1])
    second = token_from(outbox[1][1])

    assert reset(client, first).status_code == 400
    assert reset(client, second).status_code == 200


# ---------- Storage ----------
def test_token_is_stored_hashed(client, make_user, outbox):
    make_user(email="a@example.com", username="alice")
    request_reset(client)
    token = token_from(outbox[0][1])

    # Open the test database directly and look at what was saved
    db = next(client.app.dependency_overrides[get_db]())
    try:
        stored = [row.token_hash for row in db.query(models.PasswordResetToken).all()]
    finally:
        db.close()

    assert len(stored) == 1
    assert token not in stored
    assert stored[0] == users_module.hash_reset_token(token)