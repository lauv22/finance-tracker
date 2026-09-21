from datetime import date
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List

from app.database import get_db
from app import models, schemas, auth

router = APIRouter(prefix="/goals", tags=["goals"])


def calculate_months_between(start: date, end: date) -> int:
    """Number of whole months between two dates, minimum 1."""
    months = (end.year - start.year) * 12 + (end.month - start.month)
    return max(months, 1)


@router.post("/", response_model=schemas.SavingsGoalOut)
def create_goal(
    goal: schemas.SavingsGoalCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    if goal.target_date <= goal.start_date:
        raise HTTPException(status_code=400, detail="target_date must be after start_date")

    months = calculate_months_between(goal.start_date, goal.target_date)
    monthly_contribution = goal.target_amount / months

    new_goal = models.SavingsGoal(
        user_id=current_user.id,
        name=goal.name,
        target_amount=goal.target_amount,
        current_saved=0.0,
        start_date=goal.start_date,
        target_date=goal.target_date,
        monthly_contribution=round(monthly_contribution, 2),
        status="active",
    )
    db.add(new_goal)
    db.commit()
    db.refresh(new_goal)
    return new_goal


@router.get("/", response_model=List[schemas.SavingsGoalOut])
def get_goals(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    return (
        db.query(models.SavingsGoal)
        .filter(models.SavingsGoal.user_id == current_user.id)
        .all()
    )


@router.get("/{goal_id}", response_model=schemas.SavingsGoalOut)
def get_goal(
    goal_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    goal = (
        db.query(models.SavingsGoal)
        .filter(models.SavingsGoal.id == goal_id, models.SavingsGoal.user_id == current_user.id)
        .first()
    )
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found")
    return goal


@router.post("/{goal_id}/contribute", response_model=schemas.SavingsGoalOut)
def contribute_to_goal(
    goal_id: int,
    contribution: schemas.GoalContribution,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    goal = (
        db.query(models.SavingsGoal)
        .filter(models.SavingsGoal.id == goal_id, models.SavingsGoal.user_id == current_user.id)
        .first()
    )
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found")

    if goal.status != "active":
        raise HTTPException(status_code=400, detail=f"Goal is already {goal.status}")

    goal.current_saved += contribution.amount

    # Mark completed if target reached
    if goal.current_saved >= goal.target_amount:
        goal.status = "completed"
    else:
        # Recalculate required monthly contribution based on remaining amount and time
        today = date.today()
        months_left = calculate_months_between(today, goal.target_date)
        remaining = goal.target_amount - goal.current_saved
        goal.monthly_contribution = round(remaining / months_left, 2)

    db.commit()
    db.refresh(goal)
    return goal


@router.put("/{goal_id}", response_model=schemas.SavingsGoalOut)
def update_goal(
    goal_id: int,
    updated: schemas.SavingsGoalCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    goal = (
        db.query(models.SavingsGoal)
        .filter(models.SavingsGoal.id == goal_id, models.SavingsGoal.user_id == current_user.id)
        .first()
    )
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found")

    months = calculate_months_between(updated.start_date, updated.target_date)
    goal.name = updated.name
    goal.target_amount = updated.target_amount
    goal.start_date = updated.start_date
    goal.target_date = updated.target_date
    goal.monthly_contribution = round(
        (updated.target_amount - goal.current_saved) / months, 2
    )

    db.commit()
    db.refresh(goal)
    return goal


@router.delete("/{goal_id}")
def delete_goal(
    goal_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    goal = (
        db.query(models.SavingsGoal)
        .filter(models.SavingsGoal.id == goal_id, models.SavingsGoal.user_id == current_user.id)
        .first()
    )
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found")

    db.delete(goal)
    db.commit()
    return {"detail": "Goal deleted"}