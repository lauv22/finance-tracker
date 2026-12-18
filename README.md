# Finance Tracker

A personal finance tracker with machine learning features: it guesses the category of an expense as you type, and forecasts next month's spending. Built with FastAPI, React and scikit-learn.

## Features

- **Accounts:** sign up and log in. Every user only sees their own data.
- **Transactions:** add, edit and delete income and expenses in 7 categories (Food, Rent, Transport, Shopping, Entertainment, Utilities, Other).
- **CSV import:** upload a month of transactions at once. Bad rows are reported, duplicates are skipped, and missing categories are filled in by the model.
- **Budgets:** a monthly limit per category, with a progress bar that turns amber above 80% and red once you go over.
- **Savings goals:** set a target amount and date, and the app works out how much to save each month.
- **Dashboard:** balance, income and expense totals, spending by category, income vs expense by month, and next month's forecast.

## Machine learning

- **Auto-categorization:** TF-IDF features with logistic regression predict a category from the description. The form only fills it in when the model is at least 50% confident, and you can always override it.
- **Spending forecast:** three simple methods (last month, 3-month average, linear trend) are compared with a walk-forward backtest, and the one with the lowest error is used. It needs at least 3 complete months of history.

Results so far: the categorizer scores about 66% in 5-fold cross-validation on 253 hand-written descriptions. Tested on 15 real descriptions it had never seen, it got 13 right (87%), and all 12 predictions it was confident about were correct. Both mistakes were low-confidence ones that the form would not have filled in. That sample is small and does not cover Rent or Entertainment, so treat it as a rough indicator. The forecast shows about 27% typical error on 6 months of generated sample data, so it is only a baseline.

## Tech stack

- **Backend:** FastAPI, SQLAlchemy, Pydantic
- **Database:** SQLite by default (PostgreSQL supported through `DATABASE_URL`)
- **Auth:** JWT tokens, bcrypt password hashing
- **ML:** scikit-learn, pandas
- **Frontend:** React (Vite), React Router, Axios, Recharts
- **Tests:** pytest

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

The API runs at http://127.0.0.1:8000 and its interactive docs are at http://127.0.0.1:8000/docs.

**Frontend** (in a second terminal)

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173, create an account, and log in.

**Optional sample data.** After signing up, this adds 6 months of generated transactions so the dashboard and forecast have something to show:

```bash
cd backend
python seed_data.py you@example.com
```

## Tests

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest
```

There are 108 tests, run against a throwaway in-memory database. They cover login, every CRUD route, input validation, CSV import, the budget and goal calculations, both ML features, and that one user can never read another user's data.

To re-run the model comparison and the real-description test:

```bash
cd backend
python -m app.ml.categorizer
```

## CSV format

Required columns: `date`, `description`, `amount`. Optional: `type` (`income` or `expense`) and `category`. Dates can be `2026-12-01` or `01/12/2026`. Without a `type` column, a negative amount is an expense and a positive one is income.

```csv
date,description,amount,type
2026-12-01,momo at Baneshwor,350,expense
2026-12-04,monthly salary,35000,income
```

## Known limitations

- Most of the ML evidence comes from synthetic data: the categorizer's real-world test covers only 15 descriptions, and the forecast has only been tried on generated data.
- The forecast has little history to learn from and cannot model seasonal spending.
- Login tokens are kept in the browser's local storage, and there is no password reset, email verification or rate limiting.
- Single currency (Rs.) and a fixed set of categories.
- Runs locally. It has not been deployed.