import os

# Set before the app is imported, so tests never depend on your real .env
os.environ.setdefault("SECRET_KEY", "test-secret-key-not-for-real-use")
# Always use a throwaway in-memory database, even if DATABASE_URL is set on your machine
os.environ["DATABASE_URL"] = "sqlite://"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app


@pytest.fixture()
def client():
    """A test client wired to a brand-new empty in-memory database for each test."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,  # keeps one shared in-memory database for the whole test
    )
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    # Make the app use the test database instead of finance.db
    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    engine.dispose()


@pytest.fixture()
def make_user(client):
    """Returns a function that signs up + logs in a user and gives back their auth header."""

    def _make(email="user@example.com", username="user1", password="password123"):
        r = client.post(
            "/users/signup",
            json={"email": email, "username": username, "password": password},
        )
        assert r.status_code == 200, r.text
        r = client.post("/users/login", data={"username": email, "password": password})
        assert r.status_code == 200, r.text
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    return _make


@pytest.fixture()
def auth_headers(make_user):
    """Auth header for a ready-made logged-in user."""
    return make_user()