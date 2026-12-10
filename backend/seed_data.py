"""
Generates realistic SAMPLE transactions so the forecasting feature has
history to learn from. Run from the backend folder:

    python seed_data.py                          # seeds test@example.com
    python seed_data.py you@example.com          # seeds a specific user
    python seed_data.py you@example.com --force  # seed even if the user already has lots of data
"""
import calendar
import random
import sys
from datetime import date

from app.database import SessionLocal, engine, Base
from app import models

random.seed(42)  # same data every run, so results are reproducible

MONTHS_OF_HISTORY = 6


def last_n_months(n):
    """The n complete months before the current one, oldest first."""
    today = date.today()
    year, month = today.year, today.month
    months = []
    for _ in range(n):
        month -= 1
        if month == 0:
            month, year = 12, year - 1
        months.append((year, month))
    return list(reversed(months))


def rand_date(year, month):
    return date(year, month, random.randint(1, calendar.monthrange(year, month)[1]))


def rand_amount(low, high):
    # Round to the nearest 5 so amounts look like real spending
    return float(round(random.randint(low, high) / 5) * 5)


def make_month(year, month, trend):
    """All transactions for one month. `trend` slowly raises spending over time."""
    txns = []

    def add(amount, kind, category, description, when):
        txns.append({
            "amount": amount, "type": kind, "category": category,
            "description": description, "date": when,
        })

    # Income
    add(35000.0, "income", "Other", "monthly salary", date(year, month, 1))
    if random.random() < 0.4:
        add(rand_amount(2000, 6000), "income", "Other", "freelance payment", rand_date(year, month))

    # Rent: fixed, early in the month
    add(8000.0, "expense", "Rent", "monthly room rent", date(year, month, random.randint(1, 5)))

    # Food: many small purchases
    food = ["momo", "lunch at canteen", "dal bhat", "groceries", "tea and snacks",
            "dinner with friends", "chowmein", "coffee", "vegetables", "fruits",
            "breakfast", "chicken biryani"]
    for _ in range(random.randint(18, 24)):
        add(rand_amount(80, int(650 * trend)), "expense", "Food", random.choice(food), rand_date(year, month))

    # Transport
    transport = ["pathao ride", "bus fare", "petrol for bike", "micro fare", "taxi fare", "bike service"]
    for _ in range(random.randint(8, 12)):
        add(rand_amount(30, int(400 * trend)), "expense", "Transport", random.choice(transport), rand_date(year, month))

    # Utilities: a few bills every month
    add(rand_amount(600, 1100), "expense", "Utilities", "electricity bill", rand_date(year, month))
    add(1200.0, "expense", "Utilities", "wifi bill", rand_date(year, month))
    for _ in range(random.randint(1, 2)):
        add(rand_amount(200, 400), "expense", "Utilities", "ncell recharge", rand_date(year, month))

    # Shopping: spikes in October and November (festival season)
    festival = month in (10, 11)
    shopping = ["new shoes", "clothes", "daraz order", "headphones", "gift for friend", "jacket"]
    for _ in range(random.randint(1, 3) + (2 if festival else 0)):
        add(rand_amount(800, int(4000 * trend)), "expense", "Shopping", random.choice(shopping), rand_date(year, month))

    # Entertainment
    entertainment = ["movie ticket", "netflix subscription", "gaming topup", "cinema with friends", "concert ticket"]
    for _ in range(random.randint(1, 3)):
        add(rand_amount(150, 1500), "expense", "Entertainment", random.choice(entertainment), rand_date(year, month))

    # Other
    other = ["medicine from pharmacy", "haircut", "stationery", "book purchase", "course fee"]
    for _ in range(random.randint(1, 3)):
        add(rand_amount(100, 1500), "expense", "Other", random.choice(other), rand_date(year, month))

    return txns


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    force = "--force" in sys.argv
    email = args[0] if args else "test@example.com"

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        user = db.query(models.User).filter(models.User.email == email).first()
        if not user:
            print(f"No user with email {email}. Sign up first, then run this again.")
            return

        existing = db.query(models.Transaction).filter(models.Transaction.user_id == user.id).count()
        if existing >= 50 and not force:
            print(f"{email} already has {existing} transactions. Running this again would double the data.")
            print("Use --force if you really want to add more.")
            return

        total = 0
        print(f"Adding sample data for {email}:")
        for i, (year, month) in enumerate(last_n_months(MONTHS_OF_HISTORY)):
            trend = 1 + 0.03 * i  # spending creeps up about 3% a month
            txns = make_month(year, month, trend)
            db.add_all(models.Transaction(user_id=user.id, **t) for t in txns)
            spent = sum(t["amount"] for t in txns if t["type"] == "expense")
            print(f"  {year}-{month:02d}: {len(txns)} transactions, Rs. {spent:,.0f} spent")
            total += len(txns)

        db.commit()
        print(f"Done. Added {total} transactions.")
    finally:
        db.close()


if __name__ == "__main__":
    main()