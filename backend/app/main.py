from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database import engine, Base
from app.routers import users, transactions, budgets, goals
# Create all tables in the database (if they don't already exist)
Base.metadata.create_all(bind=engine)

app = FastAPI(title="Finance Tracker API")

# Allow the React frontend (running on a different port) to talk to this API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173"],  # React dev servers (CRA / Vite)
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(users.router)
app.include_router(transactions.router)
app.include_router(budgets.router)
app.include_router(goals.router)

@app.get("/")
def root():
    return {"message": "Finance Tracker API is running"}