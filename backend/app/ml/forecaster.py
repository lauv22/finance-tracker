from datetime import date

import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from app import models

# Fewest complete months of history needed before we'll forecast
MIN_MONTHS = 3


# ---------- 1. Turn transactions into monthly totals per category ----------
def load_monthly_expenses(db: Session, user_id: int) -> pd.DataFrame:
    """Rows = complete months, columns = categories, values = total spent."""
    rows = (
        db.query(models.Transaction.date, models.Transaction.category, models.Transaction.amount)
        .filter(models.Transaction.user_id == user_id, models.Transaction.type == "expense")
        .all()
    )
    if not rows:
        return pd.DataFrame()

    df = pd.DataFrame(rows, columns=["date", "category", "amount"])
    df["month"] = pd.to_datetime(df["date"]).dt.to_period("M")

    # Ignore the current month: it's incomplete, so it would look like a drop in spending
    current = pd.Period(date.today(), freq="M")
    df = df[df["month"] < current]
    if df.empty:
        return pd.DataFrame()

    table = df.pivot_table(
        index="month", columns="category", values="amount", aggfunc="sum", fill_value=0
    )
    # Make sure every month up to last month is present (missing months = Rs. 0 spent)
    full_range = pd.period_range(table.index.min(), current - 1, freq="M")
    return table.reindex(full_range, fill_value=0.0)


# ---------- 2. Three simple forecasting methods ----------
# Each takes a category's past monthly totals (oldest first) and predicts the next month.
def predict_last_month(history):
    """Assume next month looks like last month."""
    return float(history[-1])


def predict_moving_average(history, window=3):
    """Average of the last 3 months."""
    return float(np.mean(history[-window:]))


def predict_linear_trend(history):
    """Fit a straight line through the history and extend it one step."""
    x = np.arange(len(history))
    slope, intercept = np.polyfit(x, history, 1)
    return float(max(slope * len(history) + intercept, 0.0))


METHODS = {
    "last_month": predict_last_month,
    "moving_average": predict_moving_average,
    "linear_trend": predict_linear_trend,
}

METHOD_LABELS = {
    "last_month": "Same as last month",
    "moving_average": "3-month average",
    "linear_trend": "Linear trend",
}


# ---------- 3. Backtesting: how good would each method have been? ----------
def backtest(table: pd.DataFrame):
    """
    Walk forward through history: for each month, pretend we only knew the
    months before it, predict it, and compare with what really happened.
    """
    n = len(table)
    abs_errors = {name: 0.0 for name in METHODS}
    actual_total = 0.0
    tested_months = 0

    for t in range(MIN_MONTHS, n):
        for category in table.columns:
            series = table[category].to_numpy(dtype=float)
            actual = series[t]
            actual_total += actual
            for name, fn in METHODS.items():
                abs_errors[name] += abs(fn(series[:t]) - actual)
        tested_months += 1

    if tested_months == 0:
        return None

    return {
        name: {
            # Average Rs. error per month, added up across all categories
            "avg_error": round(err / tested_months),
            # Total error as a share of total actual spending
            "error_pct": round(err / actual_total * 100, 1) if actual_total else 0.0,
        }
        for name, err in abs_errors.items()
    }


# ---------- 4. The forecast itself ----------
def forecast_next_month(db: Session, user_id: int):
    table = load_monthly_expenses(db, user_id)

    if len(table) < MIN_MONTHS:
        return {
            "ready": False,
            "months_available": len(table),
            "months_needed": MIN_MONTHS,
        }

    scores = backtest(table)
    # Pick the method with the lowest backtest error (default if too little history to test)
    best = min(scores, key=lambda m: scores[m]["avg_error"]) if scores else "moving_average"
    predict = METHODS[best]

    categories = []
    for category in table.columns:
        series = table[category].to_numpy(dtype=float)
        categories.append({
            "category": category,
            "forecast": round(predict(series)),
            "last_month": round(float(series[-1])),
            "avg_3_months": round(float(np.mean(series[-3:]))),
        })
    categories.sort(key=lambda c: c["forecast"], reverse=True)

    history = [
        {"month": str(month), "total": round(float(total))}
        for month, total in table.sum(axis=1).items()
    ]

    return {
        "ready": True,
        "forecast_month": str(pd.Period(date.today(), freq="M")),
        "method": best,
        "method_label": METHOD_LABELS[best],
        "months_of_history": len(table),
        "backtest": scores,
        "total_forecast": sum(c["forecast"] for c in categories),
        "categories": categories,
        "history": history,
    }


# ---------- Quick test: python -m app.ml.forecaster [email] ----------
if __name__ == "__main__":
    import sys
    from app.database import SessionLocal

    email = sys.argv[1] if len(sys.argv) > 1 else "test@example.com"
    db = SessionLocal()
    try:
        user = db.query(models.User).filter(models.User.email == email).first()
        if not user:
            print(f"No user with email {email}")
            sys.exit(1)
        result = forecast_next_month(db, user.id)
    finally:
        db.close()

    if not result["ready"]:
        print(f"Not enough history: {result['months_available']} complete months, "
              f"need {result['months_needed']}.")
        sys.exit(0)

    print(f"History: {result['months_of_history']} complete months")
    if result["backtest"]:
        print("\nBacktest (how each method would have done on past months):")
        for name, s in result["backtest"].items():
            marker = "  <-- chosen" if name == result["method"] else ""
            print(f"  {METHOD_LABELS[name]:20} error Rs. {s['avg_error']:>6,}/month  ({s['error_pct']}%){marker}")

    print(f"\nForecast for {result['forecast_month']} using: {result['method_label']}")
    for c in result["categories"]:
        print(f"  {c['category']:14} Rs. {c['forecast']:>7,}   (last month {c['last_month']:,}, 3-mo avg {c['avg_3_months']:,})")
    print(f"  {'TOTAL':14} Rs. {result['total_forecast']:>7,}")