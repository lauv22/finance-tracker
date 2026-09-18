from pydantic import BaseModel, EmailStr
from datetime import date, datetime
from typing import Optional


# ---------- User ----------
class UserCreate(BaseModel):
    email: EmailStr
    username: str
    password: str


class UserOut(BaseModel):
    id: int
    email: str
    username: str
    created_at: datetime

    class Config:
        from_attributes = True


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


# ---------- Transaction ----------
class TransactionCreate(BaseModel):
    amount: float
    type: str              # "income" or "expense"
    category: str
    description: Optional[str] = None
    date: date


class TransactionOut(TransactionCreate):
    id: int
    user_id: int

    class Config:
        from_attributes = True


# ---------- Budget ----------
class BudgetCreate(BaseModel):
    category: str
    monthly_limit: float
    month: str              # "2026-09"


class BudgetOut(BudgetCreate):
    id: int
    user_id: int

    class Config:
        from_attributes = True


# ---------- Savings Goal ----------
class SavingsGoalCreate(BaseModel):
    name: str
    target_amount: float
    start_date: date
    target_date: date


class SavingsGoalOut(BaseModel):
    id: int
    user_id: int
    name: str
    target_amount: float
    current_saved: float
    start_date: date
    target_date: date
    monthly_contribution: float
    status: str

    class Config:
        from_attributes = True


class GoalContribution(BaseModel):
    amount: float