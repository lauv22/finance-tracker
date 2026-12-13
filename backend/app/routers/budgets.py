from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app import models, schemas, auth

router = APIRouter(prefix="/budgets", tags=["budgets"])

DUPLICATE_MESSAGE = "A budget for this category and month already exists."


def find_budget(db: Session, user_id: int, category: str, month: str, exclude_id: Optional[int] = None):
    """Look for an existing budget with the same category and month (optionally ignoring one id)."""
    query = db.query(models.Budget).filter(
        models.Budget.user_id == user_id,
        models.Budget.category == category,
        models.Budget.month == month,
    )
    if exclude_id is not None:
        query = query.filter(models.Budget.id != exclude_id)
    return query.first()


def month_bounds(month: str):
    """'2026-12' -> (2026-12-01, 2027-01-01): the first day of that month and of the next one."""
    year, month_num = (int(part) for part in month.split("-"))
    start = date(year, month_num, 1)
    end = date(year + 1, 1, 1) if month_num == 12 else date(year, month_num + 1, 1)
    return start, end


@router.post("/", response_model=schemas.BudgetOut)
def create_budget(
    budget: schemas.BudgetCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    if find_budget(db, current_user.id, budget.category, budget.month):
        raise HTTPException(status_code=400, detail=DUPLICATE_MESSAGE + " Edit that one instead.")

    new_budget = models.Budget(**budget.model_dump(), user_id=current_user.id)
    db.add(new_budget)
    db.commit()
    db.refresh(new_budget)
    return new_budget


@router.get("/", response_model=List[schemas.BudgetOut])
def get_budgets(
    month: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    query = db.query(models.Budget).filter(models.Budget.user_id == current_user.id)
    if month:
        query = query.filter(models.Budget.month == month)
    return query.all()


@router.get("/{budget_id}/progress")
def get_budget_progress(
    budget_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    budget = (
        db.query(models.Budget)
        .filter(models.Budget.id == budget_id, models.Budget.user_id == current_user.id)
        .first()
    )
    if not budget:
        raise HTTPException(status_code=404, detail="Budget not found")

    # Sum the expenses in that category that fall inside the budget's month.
    # A plain date range works on every database, unlike SQLite-only date functions.
    start, end = month_bounds(budget.month)
    spent = (
        db.query(func.coalesce(func.sum(models.Transaction.amount), 0))
        .filter(
            models.Transaction.user_id == current_user.id,
            models.Transaction.category == budget.category,
            models.Transaction.type == "expense",
            models.Transaction.date >= start,
            models.Transaction.date < end,
        )
        .scalar()
    )

    percentage = (spent / budget.monthly_limit * 100) if budget.monthly_limit > 0 else 0

    return {
        "budget_id": budget.id,
        "category": budget.category,
        "month": budget.month,
        "monthly_limit": budget.monthly_limit,
        "spent": spent,
        "remaining": budget.monthly_limit - spent,
        "percentage_used": round(percentage, 1),
        "over_budget": spent > budget.monthly_limit,
    }


@router.put("/{budget_id}", response_model=schemas.BudgetOut)
def update_budget(
    budget_id: int,
    updated: schemas.BudgetCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    budget = (
        db.query(models.Budget)
        .filter(models.Budget.id == budget_id, models.Budget.user_id == current_user.id)
        .first()
    )
    if not budget:
        raise HTTPException(status_code=404, detail="Budget not found")

    # Changing category or month must not collide with a different existing budget
    if find_budget(db, current_user.id, updated.category, updated.month, exclude_id=budget_id):
        raise HTTPException(status_code=400, detail=DUPLICATE_MESSAGE)

    for field, value in updated.model_dump().items():
        setattr(budget, field, value)

    db.commit()
    db.refresh(budget)
    return budget


@router.delete("/{budget_id}")
def delete_budget(
    budget_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    budget = (
        db.query(models.Budget)
        .filter(models.Budget.id == budget_id, models.Budget.user_id == current_user.id)
        .first()
    )
    if not budget:
        raise HTTPException(status_code=404, detail="Budget not found")

    db.delete(budget)
    db.commit()
    return {"detail": "Budget deleted"}