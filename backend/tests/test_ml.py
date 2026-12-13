from collections import Counter
from datetime import date

import pandas as pd
import pytest

from app.ml import categorizer, forecaster
from app.ml.training_data import TRAINING_DATA

VALID_CATEGORIES = {"Food", "Rent", "Transport", "Shopping", "Entertainment", "Utilities", "Other"}


# ---------- Helpers ----------
def mid_month(months_back):
    """The 15th of the month `months_back` months ago (1 = last month).
    Built from today's date, so these tests never go stale."""
    t = date.today()
    index = t.year * 12 + (t.month - 1) - months_back
    return date(index // 12, index % 12 + 1, 15)


def add_tx(client, headers, when, amount=1000, category="Food", tx_type="expense"):
    r = client.post(
        "/transactions/",
        json={
            "amount": amount,
            "type": tx_type,
            "category": category,
            "description": "test",
            "date": when.isoformat(),
        },
        headers=headers,
    )
    assert r.status_code == 200, r.text


def get_forecast(client, headers):
    r = client.get("/ml/forecast", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


# =====================================================================
# Categorizer: the training data
# =====================================================================
def test_training_data_uses_only_valid_categories():
    assert TRAINING_DATA, "training data is empty"
    assert all(category in VALID_CATEGORIES for _, category in TRAINING_DATA)
    assert all(description.strip() for description, _ in TRAINING_DATA)


def test_every_category_has_enough_examples():
    counts = Counter(category for _, category in TRAINING_DATA)
    assert set(counts) == VALID_CATEGORIES
    assert all(n >= 10 for n in counts.values()), counts


# =====================================================================
# Categorizer: the model
# =====================================================================
def test_model_fits_its_own_training_data():
    """A sanity check, not a measure of accuracy: a healthy model should
    get nearly all of the examples it was trained on right."""
    model = categorizer.load_model()
    texts = [description for description, _ in TRAINING_DATA]
    labels = [category for _, category in TRAINING_DATA]
    predictions = model.predict(texts)
    accuracy = sum(p == y for p, y in zip(predictions, labels)) / len(labels)
    assert accuracy >= 0.9, f"training accuracy only {accuracy:.0%}"


# These descriptions are NOT all in the training data. The expected categories
# match what the trained model predicted when we tested it. "momos at new road"
# is a regression test for a bug where a place name in the training data made
# the model call it Shopping. If only these fail after you retrain the model or
# change the training data, check what the model now predicts.
@pytest.mark.parametrize(
    "description, expected",
    [
        ("momos at new road", "Food"),
        ("pathao to office", "Transport"),
        ("room rent october", "Rent"),
        ("doctor visit fee", "Other"),
        ("ncell data pack", "Utilities"),
    ],
)
def test_known_predictions(description, expected):
    assert categorizer.predict_category(description)["category"] == expected


def test_prediction_has_the_expected_shape():
    result = categorizer.predict_category("electricity bill")
    assert set(result) == {"category", "confidence", "confident"}
    assert result["category"] in VALID_CATEGORIES
    assert 0.0 <= result["confidence"] <= 1.0
    assert isinstance(result["confident"], bool)


def test_blank_description_gets_no_category():
    result = categorizer.predict_category("   ")
    assert result == {"category": None, "confidence": 0.0, "confident": False}


def test_clear_description_is_flagged_confident():
    result = categorizer.predict_category("room rent october")
    assert result["confident"] is True
    assert result["confidence"] >= categorizer.CONFIDENCE_THRESHOLD


# =====================================================================
# Categorizer: the API endpoint
# =====================================================================
def test_categorize_endpoint_requires_login(client):
    r = client.post("/ml/categorize", json={"description": "electricity bill"})
    assert r.status_code == 401


def test_categorize_endpoint_returns_a_prediction(client, auth_headers):
    r = client.post("/ml/categorize", json={"description": "electricity bill"}, headers=auth_headers)
    assert r.status_code == 200
    body = r.json()
    assert body["category"] == "Utilities"
    assert 0.0 <= body["confidence"] <= 1.0


def test_categorize_endpoint_handles_a_blank_description(client, auth_headers):
    r = client.post("/ml/categorize", json={"description": "   "}, headers=auth_headers)
    assert r.status_code == 200
    assert r.json()["category"] is None
    assert r.json()["confident"] is False


def test_categorize_endpoint_needs_a_description_field(client, auth_headers):
    r = client.post("/ml/categorize", json={}, headers=auth_headers)
    assert r.status_code == 422


# =====================================================================
# Forecaster: the three methods
# =====================================================================
def test_last_month_method():
    assert forecaster.predict_last_month([100, 200, 300]) == 300


def test_moving_average_uses_only_the_last_three_months():
    # (20 + 30 + 40) / 3 = 30; the early 1000 is ignored
    assert forecaster.predict_moving_average([1000, 20, 30, 40]) == 30


def test_linear_trend_extends_the_line():
    # 100, 200, 300 rises by 100 a month, so the next month is 400
    assert forecaster.predict_linear_trend([100, 200, 300]) == pytest.approx(400)


def test_linear_trend_never_goes_below_zero():
    # This falling line would predict a negative amount of spending
    assert forecaster.predict_linear_trend([300, 100, 50]) == 0.0


# =====================================================================
# Forecaster: the backtest
# =====================================================================
def test_backtest_is_perfect_when_spending_never_changes():
    table = pd.DataFrame({"Food": [100.0] * 6, "Rent": [8000.0] * 6})
    scores = forecaster.backtest(table)
    assert set(scores) == set(forecaster.METHODS)
    for method_scores in scores.values():
        assert method_scores["avg_error"] == 0
        assert method_scores["error_pct"] == 0.0


def test_backtest_needs_more_history_than_the_minimum():
    # With exactly 3 months there is nothing left to test against
    table = pd.DataFrame({"Food": [100.0] * 3})
    assert forecaster.backtest(table) is None


# =====================================================================
# Forecaster: the API endpoint
# =====================================================================
def test_forecast_requires_login(client):
    assert client.get("/ml/forecast").status_code == 401


def test_forecast_with_no_transactions_is_not_ready(client, auth_headers):
    body = get_forecast(client, auth_headers)
    assert body["ready"] is False
    assert body["months_available"] == 0
    assert body["months_needed"] == 3


def test_forecast_ignores_the_unfinished_current_month(client, auth_headers):
    add_tx(client, auth_headers, date.today())
    body = get_forecast(client, auth_headers)
    assert body["ready"] is False
    assert body["months_available"] == 0


def test_forecast_after_three_months(client, auth_headers):
    for back in (1, 2, 3):
        add_tx(client, auth_headers, mid_month(back), amount=1000)
    body = get_forecast(client, auth_headers)
    assert body["ready"] is True
    assert body["months_of_history"] == 3
    assert body["total_forecast"] == 1000
    assert body["backtest"] is None   # too little history to test the methods
    assert body["categories"][0]["category"] == "Food"
    assert body["categories"][0]["forecast"] == 1000


def test_forecast_does_not_count_the_current_month(client, auth_headers):
    for back in (1, 2, 3):
        add_tx(client, auth_headers, mid_month(back), amount=1000)
    add_tx(client, auth_headers, date.today(), amount=99999)   # unfinished month: ignored
    assert get_forecast(client, auth_headers)["total_forecast"] == 1000


def test_forecast_counts_expenses_only(client, auth_headers):
    for back in (1, 2, 3):
        add_tx(client, auth_headers, mid_month(back), amount=1000)
        add_tx(client, auth_headers, mid_month(back), amount=50000, tx_type="income")
    assert get_forecast(client, auth_headers)["total_forecast"] == 1000


def test_forecast_is_split_by_category(client, auth_headers):
    for back in (1, 2, 3):
        add_tx(client, auth_headers, mid_month(back), amount=1000, category="Food")
        add_tx(client, auth_headers, mid_month(back), amount=400, category="Transport")
    body = get_forecast(client, auth_headers)
    assert {c["category"]: c["forecast"] for c in body["categories"]} == {"Food": 1000, "Transport": 400}
    assert body["total_forecast"] == 1400
    # The biggest category comes first
    assert body["categories"][0]["category"] == "Food"


def test_forecast_includes_a_backtest_with_enough_history(client, auth_headers):
    for back in (1, 2, 3, 4, 5):
        add_tx(client, auth_headers, mid_month(back), amount=1000)
    body = get_forecast(client, auth_headers)
    assert body["ready"] is True
    assert set(body["backtest"]) == set(forecaster.METHODS)
    assert body["method"] in forecaster.METHODS
    assert body["total_forecast"] == 1000   # steady spending forecasts as steady spending
    assert len(body["history"]) == 5


def test_forecasts_are_separate_for_each_user(client, make_user):
    alice = make_user(email="alice@example.com", username="alice")
    bob = make_user(email="bob@example.com", username="bob")
    for back in (1, 2, 3):
        add_tx(client, alice, mid_month(back), amount=1000)

    assert get_forecast(client, alice)["ready"] is True
    # Bob has no history of his own, so he never sees Alice's numbers
    assert get_forecast(client, bob)["ready"] is False