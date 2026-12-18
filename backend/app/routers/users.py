import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app import models, schemas, auth
from app.email_utils import send_password_reset_email

load_dotenv()

router = APIRouter(prefix="/users", tags=["users"])

# Where the reset page lives, and how long a link stays valid
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
RESET_TOKEN_MINUTES = int(os.getenv("RESET_TOKEN_MINUTES", "30"))
# The same account can only ask for a new link this often
RESET_COOLDOWN_SECONDS = int(os.getenv("RESET_COOLDOWN_SECONDS", "60"))

RESET_REQUESTED_MESSAGE = "If an account with that email exists, we've sent a link to reset the password."
INVALID_LINK_MESSAGE = "This reset link is invalid or has expired. Request a new one."


def hash_reset_token(token: str) -> str:
    """Only this hash is stored, so a copy of the database can't be used to reset anyone's password."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def as_utc(value: datetime) -> datetime:
    """SQLite gives back datetimes without a timezone. Everything we store is UTC."""
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def close_open_reset_links(db: Session, user_id: int, now: datetime) -> None:
    """Mark every unused reset link for this account as used, so it can no longer work."""
    (
        db.query(models.PasswordResetToken)
        .filter(
            models.PasswordResetToken.user_id == user_id,
            models.PasswordResetToken.used_at.is_(None),
        )
        .update({"used_at": now})
    )


@router.post("/signup", response_model=schemas.UserOut)
def signup(user: schemas.UserCreate, db: Session = Depends(get_db)):
    # Check if email or username already exists
    existing = db.query(models.User).filter(
        (models.User.email == user.email) | (models.User.username == user.username)
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email or username already registered")

    new_user = models.User(
        email=user.email,
        username=user.username,
        password_hash=auth.hash_password(user.password),
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return new_user


@router.post("/login", response_model=schemas.Token)
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    # OAuth2PasswordRequestForm gives us form_data.username and form_data.password
    # We're using it to accept the user's email in the "username" field
    user = db.query(models.User).filter(models.User.email == form_data.username).first()
    if not user or not auth.verify_password(form_data.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    access_token = auth.create_access_token(data={"sub": str(user.id)})
    return {"access_token": access_token, "token_type": "bearer"}


@router.get("/me", response_model=schemas.UserOut)
def get_me(current_user: models.User = Depends(auth.get_current_user)):
    return current_user


@router.post("/forgot-password", response_model=schemas.MessageOut)
def forgot_password(
    request: schemas.ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    user = (
        db.query(models.User)
        .filter(func.lower(models.User.email) == request.email.lower())
        .first()
    )

    if user:
        now = datetime.now(timezone.utc)

        # Don't let one account trigger a flood of emails
        latest = (
            db.query(models.PasswordResetToken)
            .filter(models.PasswordResetToken.user_id == user.id)
            .order_by(models.PasswordResetToken.id.desc())
            .first()
        )
        asked_too_recently = (
            latest is not None
            and (now - as_utc(latest.created_at)).total_seconds() < RESET_COOLDOWN_SECONDS
        )

        if not asked_too_recently:
            # A new request cancels any link sent earlier
            close_open_reset_links(db, user.id, now)

            token = secrets.token_urlsafe(32)
            db.add(
                models.PasswordResetToken(
                    user_id=user.id,
                    token_hash=hash_reset_token(token),
                    expires_at=now + timedelta(minutes=RESET_TOKEN_MINUTES),
                )
            )
            db.commit()

            link = f"{FRONTEND_URL}/reset-password?token={token}"
            background_tasks.add_task(send_password_reset_email, user.email, link)

    # The same answer whether or not the email has an account
    return {"message": RESET_REQUESTED_MESSAGE}


@router.post("/reset-password", response_model=schemas.MessageOut)
def reset_password(request: schemas.ResetPasswordRequest, db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)

    record = (
        db.query(models.PasswordResetToken)
        .filter(models.PasswordResetToken.token_hash == hash_reset_token(request.token))
        .first()
    )
    if record is None or record.used_at is not None or as_utc(record.expires_at) <= now:
        raise HTTPException(status_code=400, detail=INVALID_LINK_MESSAGE)

    user = db.query(models.User).filter(models.User.id == record.user_id).first()
    if user is None:
        raise HTTPException(status_code=400, detail=INVALID_LINK_MESSAGE)

    user.password_hash = auth.hash_password(request.new_password)
    # This link is now used up, and so is any other open link for the account
    close_open_reset_links(db, user.id, now)
    db.commit()

    return {"message": "Your password has been reset. You can log in with it now."}