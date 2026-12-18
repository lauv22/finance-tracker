import warnings
from pathlib import Path

import joblib
from sklearn.pipeline import Pipeline, FeatureUnion
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.naive_bayes import MultinomialNB
from sklearn.svm import LinearSVC
from sklearn.model_selection import StratifiedKFold, cross_val_score

from app.ml.training_data import TRAINING_DATA
from app.ml.real_data import REAL_DATA

# Harmless scipy/scikit-learn version warning that clutters the output
warnings.filterwarnings("ignore", message="Unknown solver options")

# The trained model is saved next to this file
MODEL_PATH = Path(__file__).parent / "categorizer.joblib"

# Below this confidence, the prediction is flagged as "not confident"
CONFIDENCE_THRESHOLD = 0.5


def all_examples():
    """Synthetic + real examples together, with exact duplicates removed."""
    seen = set()
    combined = []
    for description, category in TRAINING_DATA + REAL_DATA:
        key = description.strip().lower()
        if key in seen:
            continue
        seen.add(key)
        combined.append((description, category))
    return combined


def build_features():
    """Turn text into numbers using two TF-IDF views."""
    return FeatureUnion([
        # Whole words and word pairs: "electricity bill", "pathao ride"
        ("word", TfidfVectorizer(lowercase=True, ngram_range=(1, 2))),
        # Character chunks: helps with typos and variants like "momo" vs "momos"
        ("char", TfidfVectorizer(lowercase=True, analyzer="char_wb", ngram_range=(2, 4))),
    ])


def build_pipeline(classifier=None):
    """Text -> TF-IDF features -> classifier (Logistic Regression by default)."""
    if classifier is None:
        # C=10 means weaker regularization, so the model is more decisive
        classifier = LogisticRegression(C=10, max_iter=1000)
    return Pipeline([
        ("features", build_features()),
        ("clf", classifier),
    ])


def compare_models():
    """Compare several models on the synthetic data using 5-fold cross-validation."""
    texts = [desc for desc, _ in TRAINING_DATA]
    labels = [cat for _, cat in TRAINING_DATA]

    # Splits the data 5 ways; each part takes a turn as the unseen test set,
    # so every example is used for testing exactly once
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

    candidates = {
        "Logistic Regression (C=1)": LogisticRegression(C=1, max_iter=1000),
        "Logistic Regression (C=10)": LogisticRegression(C=10, max_iter=1000),
        "Naive Bayes": MultinomialNB(),
        "Linear SVM": LinearSVC(),
    }

    print(f"Cross-validation on {len(texts)} synthetic examples (5-fold):")
    for name, clf in candidates.items():
        scores = cross_val_score(
            build_pipeline(clf), texts, labels, cv=cv, scoring="accuracy"
        )
        print(f"  {name:28} {scores.mean():.1%}  (+/- {scores.std():.1%})")


def evaluate_on_real_data():
    """
    Train on the synthetic data ONLY, then test on real descriptions the model
    has never seen. This is the honest real-world check.
    """
    synthetic_texts = [desc for desc, _ in TRAINING_DATA]
    synthetic_labels = [cat for _, cat in TRAINING_DATA]
    seen = {text.strip().lower() for text in synthetic_texts}

    # Real descriptions that also appear word for word in the synthetic data
    # would be tested on something the model memorised, so they are left out
    test_set = [(d, c) for d, c in REAL_DATA if d.strip().lower() not in seen]
    skipped = len(REAL_DATA) - len(test_set)
    if not test_set:
        print("\nNo real examples to test on.")
        return None

    model = build_pipeline()
    model.fit(synthetic_texts, synthetic_labels)

    texts = [d for d, _ in test_set]
    probabilities = model.predict_proba(texts)
    classes = model.named_steps["clf"].classes_

    print(f"\nReal-data test: trained on {len(synthetic_texts)} synthetic examples, "
          f"tested on {len(test_set)} real ones")
    if skipped:
        print(f"({skipped} real example(s) left out because they appear word for word in the training data)")
    print(f"  {'description':26} {'actual':14} {'predicted':14} {'conf':>5}")

    correct = 0
    confident_total = 0
    confident_correct = 0
    for (description, actual), probs in zip(test_set, probabilities):
        best = probs.argmax()
        predicted = str(classes[best])
        confidence = float(probs[best])
        is_correct = predicted == actual
        is_confident = confidence >= CONFIDENCE_THRESHOLD

        correct += is_correct
        if is_confident:
            confident_total += 1
            confident_correct += is_correct

        marker = "ok" if is_correct else "WRONG"
        flag = "" if is_confident else "  (unsure)"
        print(f"  {description[:26]:26} {actual:14} {predicted:14} {confidence:5.2f}  {marker}{flag}")

    accuracy = correct / len(test_set)
    print(f"\n  Accuracy on real data: {correct}/{len(test_set)} = {accuracy:.0%}")
    if confident_total:
        print(f"  When the model was confident (>= {CONFIDENCE_THRESHOLD}): "
              f"{confident_correct}/{confident_total} = {confident_correct / confident_total:.0%} correct")
    print("  This is a small sample, so read it as a rough indicator.")
    return accuracy


def train(evaluate=True):
    """Train the final model on all the data (synthetic + real) and save it."""
    if evaluate:
        compare_models()
        evaluate_on_real_data()

    examples = all_examples()
    texts = [desc for desc, _ in examples]
    labels = [cat for _, cat in examples]

    model = build_pipeline()
    model.fit(texts, labels)
    joblib.dump(model, MODEL_PATH)
    print(f"\nFinal model trained on {len(texts)} examples and saved.")
    return model


_model = None


def load_model():
    """Load the saved model (training it first if it doesn't exist yet)."""
    global _model
    if _model is None:
        if MODEL_PATH.exists():
            _model = joblib.load(MODEL_PATH)
        else:
            _model = train(evaluate=False)
    return _model


def predict_category(description: str):
    """Predict a category for a transaction description."""
    description = description.strip()
    if not description:
        return {"category": None, "confidence": 0.0, "confident": False}

    model = load_model()
    probabilities = model.predict_proba([description])[0]
    best = probabilities.argmax()
    classes = model.named_steps["clf"].classes_
    confidence = float(probabilities[best])

    return {
        "category": str(classes[best]),
        "confidence": round(confidence, 3),
        "confident": confidence >= CONFIDENCE_THRESHOLD,
    }


if __name__ == "__main__":
    train(evaluate=True)

    print("\nSample predictions:")
    for text in ["momos at new road", "pathao to office", "ncell data pack",
                 "bought a new shirt", "room rent october", "netflix",
                 "doctor visit fee", "pubg uc"]:
        print(f"  {text!r:28} -> {predict_category(text)}")