from app.ml import categorizer
from app.ml.real_data import REAL_DATA

VALID_CATEGORIES = {"Food", "Rent", "Transport", "Shopping", "Entertainment", "Utilities", "Other"}


def test_real_data_uses_only_valid_categories():
    assert REAL_DATA, "real data is empty"
    assert all(category in VALID_CATEGORIES for _, category in REAL_DATA)


def test_real_data_has_no_blank_descriptions():
    assert all(description.strip() for description, _ in REAL_DATA)


def test_real_data_has_no_repeated_descriptions():
    keys = [description.strip().lower() for description, _ in REAL_DATA]
    assert len(keys) == len(set(keys))


def test_final_model_trains_on_synthetic_and_real_data():
    combined = {description.strip().lower() for description, _ in categorizer.all_examples()}
    real = {description.strip().lower() for description, _ in REAL_DATA}
    assert real <= combined