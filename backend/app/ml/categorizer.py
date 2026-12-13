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

# Harmless scipy/scikit-learn version warning that clutters the output
warnings.filterwarnings("ignore", message="Unknown solver options")

# The trained model is saved next to this file
MODEL_PATH = Path(__file__).parent / "categorizer.joblib"

# Below this confidence, the prediction is flagged as "not confident"
CONFIDENCE_THRESHOLD = 0.5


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
    """Compare several models using 5-fold cross-validation."""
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

    print(f"Cross-validation on {len(texts)} examples (5-fold):")
    for name, clf in candidates.items():
        scores = cross_val_score(
            build_pipeline(clf), texts, labels, cv=cv, scoring="accuracy"
        )
        print(f"  {name:28} {scores.mean():.1%}  (+/- {scores.std():.1%})")


def train(evaluate=True):
    """Train the final model on all the data and save it to disk."""
    if evaluate:
        compare_models()

    texts = [desc for desc, _ in TRAINING_DATA]
    labels = [cat for _, cat in TRAINING_DATA]

    model = build_pipeline()
    model.fit(texts, labels)
    joblib.dump(model, MODEL_PATH)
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