# Real transaction descriptions, written the way they were actually typed.
# They are kept apart from the synthetic data in training_data.py so we can
# first measure how the model does on real wording it has never seen, and
# only then let it learn from them.
#
# To add more: one ("description", "Category") pair per line. The category
# must be one of: Food, Rent, Transport, Shopping, Entertainment, Utilities, Other.

REAL_DATA = [
    # Food
    ("chicken nuggets", "Food"),
    ("momo", "Food"),
    ("coffee", "Food"),
    ("sausage", "Food"),
    ("pizza", "Food"),
    # Transport
    ("petrol", "Transport"),
    ("petrol for my bike", "Transport"),
    ("bike fuel", "Transport"),
    # Utilities
    ("internet bill", "Utilities"),
    ("electricity bill", "Utilities"),
    # Shopping
    ("jacket", "Shopping"),
    ("trouser", "Shopping"),
    ("hoodie", "Shopping"),
    # Entertainment
    ("movie ticket", "Entertainment"),
    # Other
    ("hotel", "Other"),
    ("medicine", "Other"),
    ("printing documentation", "Other"),
    ("book", "Other"),
]