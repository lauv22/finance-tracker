def test_signup_returns_user_without_password(client):
    r = client.post(
        "/users/signup",
        json={"email": "a@example.com", "username": "alice", "password": "password123"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["email"] == "a@example.com"
    assert body["username"] == "alice"
    assert "password" not in body
    assert "password_hash" not in body


def test_duplicate_signup_is_rejected(client, make_user):
    make_user(email="a@example.com", username="alice")
    r = client.post(
        "/users/signup",
        json={"email": "a@example.com", "username": "someone_else", "password": "password123"},
    )
    assert r.status_code == 400


def test_short_password_is_rejected(client):
    r = client.post(
        "/users/signup",
        json={"email": "a@example.com", "username": "alice", "password": "abc"},
    )
    assert r.status_code == 422


def test_invalid_email_is_rejected(client):
    r = client.post(
        "/users/signup",
        json={"email": "not-an-email", "username": "alice", "password": "password123"},
    )
    assert r.status_code == 422


def test_login_with_correct_password(client, make_user):
    make_user(email="a@example.com", username="alice")
    r = client.post("/users/login", data={"username": "a@example.com", "password": "password123"})
    assert r.status_code == 200
    assert r.json()["token_type"] == "bearer"
    assert r.json()["access_token"]


def test_login_with_wrong_password(client, make_user):
    make_user(email="a@example.com", username="alice")
    r = client.post("/users/login", data={"username": "a@example.com", "password": "wrong-password"})
    assert r.status_code == 401


def test_login_with_unknown_email(client):
    r = client.post("/users/login", data={"username": "nobody@example.com", "password": "password123"})
    assert r.status_code == 401


def test_me_requires_login(client):
    r = client.get("/users/me")
    assert r.status_code == 401


def test_me_with_valid_token(client, make_user):
    headers = make_user(email="a@example.com", username="alice")
    r = client.get("/users/me", headers=headers)
    assert r.status_code == 200
    assert r.json()["username"] == "alice"


def test_garbage_token_is_rejected(client):
    r = client.get("/users/me", headers={"Authorization": "Bearer not-a-real-token"})
    assert r.status_code == 401