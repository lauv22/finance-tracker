from datetime import date, datetime, timedelta
from typing import Annotated, Literal, Optional

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    field_validator,
)

# The same 7 categories the frontend dropdowns use
Category = Literal["Food", "Rent", "Transport", "Shopping", "Entertainment", "Utilities", "Other"]

# A text field with surrounding spaces removed and a sane length
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]

MAX_AMOUNT = 1_000_000_000  # stops absurd values like 1e300


# ---------- User ----------
class UserCreate(BaseModel):
    email: EmailStr
    username: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=30)]
    # bcrypt only uses the first 72 characters, so longer passwords are rejected
    password: str = Field(min_length=8, max_length=72)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    username: str
    created_at: datetime


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


# ---------- Password reset ----------
class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    new_password: str = Field(min_length=8, max_length=72)


class MessageOut(BaseModel):
    message: str


# ---------- Transaction ----------
class TransactionCreate(BaseModel):
    amount: float = Field(gt=0, le=MAX_AMOUNT)
    type: Literal["income", "expense"]
    category: Category
    description: Optional[Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]] = None
    date: date

    @field_validator("date")
    @classmethod
    def date_in_sensible_range(cls, v):
        if v < date(2000, 1, 1) or v > date.today() + timedelta(days=366):
            raise ValueError("Date must be between 2000 and one year from today")
        return v


# The output schema is separate from the input schema on purpose: rows already
# saved in the database are always shown, even if they wouldn't pass today's rules.
class TransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    amount: float
    type: str
    category: str
    description: Optional[str] = None
    date: date


# ---------- Budget ----------
class BudgetCreate(BaseModel):
    category: Category
    monthly_limit: float = Field(gt=0, le=MAX_AMOUNT)
    month: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")  # e.g. "2026-12"


class BudgetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    category: str
    monthly_limit: float
    month: str


# ---------- Savings Goal ----------
class SavingsGoalCreate(BaseModel):
    name: Name
    target_amount: float = Field(gt=0, le=MAX_AMOUNT)
    start_date: date
    target_date: date


class SavingsGoalOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    name: str
    target_amount: float
    current_saved: float
    start_date: date
    target_date: date
    monthly_contribution: float
    status: str


class GoalContribution(BaseModel):
    amount: float = Field(gt=0, le=MAX_AMOUNT)