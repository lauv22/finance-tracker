# Finance Tracker

A personal finance tracker with machine learning features: it guesses the category of an expense as you type, and forecasts next month's spending. Built with FastAPI, React and scikit-learn.

![Dashboard](docs/screenshots/dashboard.png)

## Features

- **Accounts:** sign up and log in with JWT tokens and bcrypt-hashed passwords. Every user only ever sees their own data.
- **Transactions:** add, edit and delete income and expenses in 7 categories (Food, Rent, Transport, Shopping, Entertainment, Utilities, Other).
- **CSV import:** upload a month of transactions at once. Bad rows are reported with their line numbers, duplicates are skipped, and missing categories are filled in by the model.
- **Budgets:** set a monthly limit per category and watch the progress bar turn amber above 80% and red once you go over.
- **Savings goals:** set a target amount and date, and the app works out how much to save each month and recalculates it after every contribution. Goals complete automatically.
- **Dashboard:** balance, income and expense totals, spending by category, income vs expense by month, and next month's forecast.

![Transactions](docs/screenshots/transactions.png)

## Machine learning

**Auto-categorization.** A TF-IDF model (word and character n-grams) with logistic regression predicts a category from the transaction description. The form only fills the category in when the model is at least 50% confident, and you can always override it. Income skips the model, since it was trained on spending descriptions.

**Spending forecast.** Three simple methods (repeat last month, 3-month average, linear trend) are compared with a walk-forward backtest: for each past month, predict it using only the months before it and compare with what really happened. The method with the lowest error is used for the forecast. The current month is ignored because it is unfinished, and at least 3 complete months of history are needed.

**Results so far (on synthetic data, please read this):**

| Model | Data | Result |
|---|---|---|
| Categorizer | 253 hand-written descriptions | about 66% accuracy, 5-fold cross-validation |
| Forecaster | 6 months of generated sample data | about 27% typical error |

These numbers describe the models on data I wrote and generated, not on real spending, so treat them as a baseline. The forecast also has too little history to learn seasonality.

## Tech stack

| Part | Technology |
|---|---|
| Backend | FastAPI, SQLAlchemy 2, Pydantic 2 |
| Database | SQLite by default; PostgreSQL supported through `DATABASE_URL` |
| Auth | JWT (python-jose), bcrypt (passlib) |
| ML | scikit-learn, pandas, numpy |
| Frontend | React (Vite), React Router, Axios, Recharts |
| Tests | pytest, httpx |

## Run it locally

You need Python 3.12 or newer and a recent LTS version of Node.js.

**Backend**

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env          # Windows: copy .env.example .env
```

Open `.env` and set `SECRET_KEY` to a long random value. You can generate one with:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

Then start the API:

```bash
uvicorn app.main:app --reload
```

The API runs at http://127.0.0.1:8000 and interactive docs are at http://127.0.0.1:8000/docs.

**Frontend** (in a second terminal)

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173, create an account, and log in.

**Optional: sample data.** After signing up, this adds 6 months of generated transactions so the dashboard and forecast have something to show:

```bash
cd backend
python seed_data.py you@example.com
```

![Budgets](docs/screenshots/budgets.png)

## Tests

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest
```

There are 104 tests. They run against a throwaway in-memory database, so your real data is never touched. They cover login and token handling, every CRUD route, input validation, CSV import, budget and goal calculations, both ML features, and that one user can never read or change another user's data.

![Tests](docs/screenshots/tests.png)

## API overview

| Endpoint | What it does |
|---|---|
| `POST /users/signup`, `POST /users/login`, `GET /users/me` | Accounts and login |
| `GET/POST /transactions/`, `PUT/DELETE /transactions/{id}` | Transactions |
| `POST /transactions/import` | CSV import |
| `GET/POST /budgets/`, `PUT/DELETE /budgets/{id}` | Budgets |
| `GET /budgets/{id}/progress` | Spent, remaining and percentage for a budget |
| `GET/POST /goals/`, `PUT/DELETE /goals/{id}` | Savings goals |
| `POST /goals/{id}/contribute` | Add money to a goal |
| `POST /ml/categorize` | Predict a category from a description |
| `GET /ml/forecast` | Next month's forecast by category |
| `GET /health` | Health check |

### CSV format

Required columns: `date`, `description`, `amount`. Optional: `type` (`income` or `expense`) and `category`. Dates can be `2026-12-01` or `01/12/2026`. If there is no `type` column, a negative amount is an expense and a positive amount is income.

```csv
date,description,amount,type
2026-12-01,momo at Baneshwor,350,expense
2026-12-04,monthly salary,35000,income
```

## Project structure

```
finance-tracker/
├── backend/
│   ├── app/
│   │   ├── main.py  database.py  models.py  schemas.py  auth.py
│   │   ├── routers/        users, transactions, budgets, goals, ml
│   │   └── ml/             categorizer.py, forecaster.py, training_data.py
│   ├── tests/
│   ├── seed_data.py
│   └── requirements.txt
└── frontend/
    └── src/                api, components, context, pages
```

## Known limitations

- The ML results come from synthetic data, as described above.
- The forecast has little history to learn from and cannot model seasonal spending.
- Login tokens are kept in the browser's local storage, and there is no password reset, email verification or rate limiting.
- Single currency (Rs.) and a fixed set of categories.
- Runs locally. It has not been deployed.

## Ideas for later

- Retrain the categorizer on the categories users correct
- Seasonal forecasting once there is a year of history
- Detect unusual transactions
- Export reports to PDF or CSV
- Deploy it online