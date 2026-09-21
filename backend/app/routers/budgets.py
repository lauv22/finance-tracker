from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import List

from app.database import get_db
from app import models, schemas, auth

router = APIRouter(prefix="/budgets", tags=["budgets"])


@router.post("/", response_model=schemas.BudgetOut)
def create_budget(
    budget: schemas.BudgetCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    # Prevent duplicate budgets for the same category + month
    existing = (
        db.query(models.Budget)
        .filter(
            models.Budget.user_id == current_user.id,
            models.Budget.category == budget.category,
            models.Budget.month == budget.month,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=400,
            detail="Budget for this category and month already exists. Use update instead.",
        )

    new_budget = models.Budget(**budget.model_dump(), user_id=current_user.id)
    db.add(new_budget)
    db.commit()
    db.refresh(new_budget)
    return new_budget


@router.get("/", response_model=List[schemas.BudgetOut])
def get_budgets(
    month: str = None,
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

    # Sum all expense transactions in that category for that month
    year, month_num = budget.month.split("-")
    spent = (
        db.query(func.coalesce(func.sum(models.Transaction.amount), 0))
        .filter(
            models.Transaction.user_id == current_user.id,
            models.Transaction.category == budget.category,
            models.Transaction.type == "expense",
            func.strftime("%Y", models.Transaction.date) == year,
            func.strftime("%m", models.Transaction.date) == month_num,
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