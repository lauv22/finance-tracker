import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database import engine, Base
from app.routers import users, transactions, budgets, goals, ml

# Create all tables in the database (if they don't already exist)
Base.metadata.create_all(bind=engine)

app = FastAPI(title="Finance Tracker API")

# Websites allowed to call this API. Local dev servers are always allowed.
# When deployed, set CORS_ORIGINS to your frontend's address
# (comma-separated if there is more than one).
origins = ["http://localhost:3000", "http://localhost:5173"]
extra = os.getenv("CORS_ORIGINS", "")
origins += [o.strip().rstrip("/") for o in extra.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(users.router)
app.include_router(transactions.router)
app.include_router(budgets.router)
app.include_router(goals.router)
app.include_router(ml.router)


@app.get("/")
def root():
    return {"message": "Finance Tracker API is running"}


@app.get("/health")
def health():
    return {"status": "ok"}