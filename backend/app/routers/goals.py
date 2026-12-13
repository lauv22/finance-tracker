from datetime import date
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app import models, schemas, auth

router = APIRouter(prefix="/goals", tags=["goals"])


def months_remaining(start: date, end: date) -> int:
    """Whole months left to save, counted from today (or the start date if it's later). Minimum 1."""
    begin = max(date.today(), start)
    months = (end.year - begin.year) * 12 + (end.month - begin.month)
    return max(months, 1)


def refresh_goal(goal: models.SavingsGoal) -> None:
    """Recompute status and the monthly amount needed. Used after every create, edit and contribution."""
    if goal.current_saved >= goal.target_amount:
        goal.status = "completed"
        goal.monthly_contribution = 0.0
        return

    # The target was raised above what's saved, so reopen a goal that was marked completed
    if goal.status == "completed":
        goal.status = "active"

    remaining = goal.target_amount - goal.current_saved
    goal.monthly_contribution = round(remaining / months_remaining(goal.start_date, goal.target_date), 2)


def get_owned_goal(db: Session, goal_id: int, user: models.User) -> models.SavingsGoal:
    goal = (
        db.query(models.SavingsGoal)
        .filter(models.SavingsGoal.id == goal_id, models.SavingsGoal.user_id == user.id)
        .first()
    )
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found")
    return goal


@router.post("/", response_model=schemas.SavingsGoalOut)
def create_goal(
    goal: schemas.SavingsGoalCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    if goal.target_date <= goal.start_date:
        raise HTTPException(status_code=400, detail="Target date must be after the start date")
    if goal.target_date <= date.today():
        raise HTTPException(status_code=400, detail="Target date must be in the future")

    new_goal = models.SavingsGoal(
        user_id=current_user.id,
        name=goal.name,
        target_amount=goal.target_amount,
        current_saved=0.0,
        start_date=goal.start_date,
        target_date=goal.target_date,
        monthly_contribution=0.0,
        status="active",
    )
    refresh_goal(new_goal)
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
    return get_owned_goal(db, goal_id, current_user)


@router.post("/{goal_id}/contribute", response_model=schemas.SavingsGoalOut)
def contribute_to_goal(
    goal_id: int,
    contribution: schemas.GoalContribution,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    goal = get_owned_goal(db, goal_id, current_user)

    if goal.status != "active":
        raise HTTPException(status_code=400, detail=f"Goal is already {goal.status}")

    goal.current_saved += contribution.amount
    refresh_goal(goal)  # marks it completed if the target is reached, otherwise recalculates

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
    goal = get_owned_goal(db, goal_id, current_user)

    if updated.target_date <= updated.start_date:
        raise HTTPException(status_code=400, detail="Target date must be after the start date")
    # Only check "in the future" when the date is actually being changed,
    # so a past-due goal can still have its name or amount edited
    if updated.target_date != goal.target_date and updated.target_date <= date.today():
        raise HTTPException(status_code=400, detail="Target date must be in the future")

    goal.name = updated.name
    goal.target_amount = updated.target_amount
    goal.start_date = updated.start_date
    goal.target_date = updated.target_date
    refresh_goal(goal)

    db.commit()
    db.refresh(goal)
    return goal


@router.delete("/{goal_id}")
def delete_goal(
    goal_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    goal = get_owned_goal(db, goal_id, current_user)
    db.delete(goal)
    db.commit()
    return {"detail": "Goal deleted"}