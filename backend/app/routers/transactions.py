import csv
import io
import math
from datetime import datetime
from typing import List

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.database import get_db
from app import models, schemas, auth
from app.ml.categorizer import predict_category

router = APIRouter(prefix="/transactions", tags=["transactions"])

VALID_CATEGORIES = {"Food", "Rent", "Transport", "Shopping", "Entertainment", "Utilities", "Other"}
MAX_IMPORT_BYTES = 1_000_000   # 1 MB
MAX_IMPORT_ROWS = 2000
DATE_FORMATS = ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y")


# ---------- Helpers for CSV import ----------
def parse_date(value):
    value = (value or "").strip()
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(value, fmt).date()
        except ValueError:
            continue
    return None


def parse_amount(value):
    """'1,250' / 'Rs. 1250' / '-500' -> float, or None if it isn't a usable number."""
    cleaned = (value or "").strip().lower().replace(",", "")
    for prefix in ("npr", "rs.", "rs"):
        cleaned = cleaned.replace(prefix, "")
    try:
        amount = float(cleaned.strip())
    except ValueError:
        return None
    return amount if math.isfinite(amount) else None


# ---------- CRUD routes ----------
@router.post("/", response_model=schemas.TransactionOut)
def create_transaction(
    transaction: schemas.TransactionCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    new_transaction = models.Transaction(
        **transaction.model_dump(),
        user_id=current_user.id,
    )
    db.add(new_transaction)
    db.commit()
    db.refresh(new_transaction)
    return new_transaction


@router.post("/import")
def import_transactions(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a .csv file")

    raw = file.file.read(MAX_IMPORT_BYTES + 1)
    if len(raw) > MAX_IMPORT_BYTES:
        raise HTTPException(status_code=400, detail="File is too large (limit is 1 MB)")

    try:
        text = raw.decode("utf-8-sig")  # utf-8-sig also handles the marker Excel adds
    except UnicodeDecodeError:
        raise HTTPException(
            status_code=400,
            detail="Could not read the file. Save it as 'CSV UTF-8' and try again.",
        )

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="The file is empty")
    reader.fieldnames = [name.strip().lower() for name in reader.fieldnames]

    missing = {"date", "description", "amount"} - set(reader.fieldnames)
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"Missing required column(s): {', '.join(sorted(missing))}",
        )

    rows = list(reader)
    if not rows:
        raise HTTPException(status_code=400, detail="The file has a header but no data rows")
    if len(rows) > MAX_IMPORT_ROWS:
        raise HTTPException(status_code=400, detail=f"Too many rows (limit is {MAX_IMPORT_ROWS})")

    has_type_column = "type" in reader.fieldnames

    # Transactions this user already has, so re-uploading the same file doesn't duplicate them
    existing = {
        (t.date, round(t.amount, 2), t.description or "", t.type)
        for t in db.query(models.Transaction)
        .filter(models.Transaction.user_id == current_user.id)
        .all()
    }

    new_transactions = []
    errors = []
    skipped_duplicates = 0
    auto_categorized = 0
    defaulted_to_other = 0

    for line_no, row in enumerate(rows, start=2):  # line 1 is the header
        description = (row.get("description") or "").strip()

        tx_date = parse_date(row.get("date"))
        if tx_date is None:
            errors.append({"row": line_no, "reason": "Invalid date (use YYYY-MM-DD or DD/MM/YYYY)"})
            continue

        amount = parse_amount(row.get("amount"))
        if amount is None or amount == 0:
            errors.append({"row": line_no, "reason": "Invalid amount"})
            continue

        if has_type_column:
            tx_type = (row.get("type") or "").strip().lower()
            if tx_type not in ("income", "expense"):
                errors.append({"row": line_no, "reason": "Type must be 'income' or 'expense'"})
                continue
        else:
            # No type column: the sign of the amount decides (negative = expense)
            tx_type = "expense" if amount < 0 else "income"
        amount = abs(amount)

        # Skip rows we already have (checked before categorizing, so the counts stay accurate)
        if (tx_date, round(amount, 2), description, tx_type) in existing:
            skipped_duplicates += 1
            continue

        # Category: use the file's own if valid, otherwise ask the ML model
        category = (row.get("category") or "").strip().title()
        if category not in VALID_CATEGORIES:
            if tx_type == "income":
                category = "Other"  # the model is trained on spending descriptions
            else:
                prediction = predict_category(description)
                if prediction["category"] and prediction["confident"]:
                    category = prediction["category"]
                    auto_categorized += 1
                else:
                    category = "Other"
                    defaulted_to_other += 1

        new_transactions.append(
            models.Transaction(
                user_id=current_user.id,
                amount=amount,
                type=tx_type,
                category=category,
                description=description or None,
                date=tx_date,
            )
        )

    if new_transactions:
        db.add_all(new_transactions)
        db.commit()

    return {
        "imported": len(new_transactions),
        "skipped_duplicates": skipped_duplicates,
        "auto_categorized": auto_categorized,
        "defaulted_to_other": defaulted_to_other,
        "error_count": len(errors),
        "errors": errors[:20],  # show the first 20 problems only
    }


@router.get("/", response_model=List[schemas.TransactionOut])
def get_transactions(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    return (
        db.query(models.Transaction)
        .filter(models.Transaction.user_id == current_user.id)
        .order_by(models.Transaction.date.desc())
        .all()
    )


@router.get("/{transaction_id}", response_model=schemas.TransactionOut)
def get_transaction(
    transaction_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    transaction = (
        db.query(models.Transaction)
        .filter(
            models.Transaction.id == transaction_id,
            models.Transaction.user_id == current_user.id,
        )
        .first()
    )
    if not transaction:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return transaction


@router.put("/{transaction_id}", response_model=schemas.TransactionOut)
def update_transaction(
    transaction_id: int,
    updated: schemas.TransactionCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    transaction = (
        db.query(models.Transaction)
        .filter(
            models.Transaction.id == transaction_id,
            models.Transaction.user_id == current_user.id,
        )
        .first()
    )
    if not transaction:
        raise HTTPException(status_code=404, detail="Transaction not found")

    for field, value in updated.model_dump().items():
        setattr(transaction, field, value)

    db.commit()
    db.refresh(transaction)
    return transaction


@router.delete("/{transaction_id}")
def delete_transaction(
    transaction_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    transaction = (
        db.query(models.Transaction)
        .filter(
            models.Transaction.id == transaction_id,
            models.Transaction.user_id == current_user.id,
        )
        .first()
    )
    if not transaction:
        raise HTTPException(status_code=404, detail="Transaction not found")

    db.delete(transaction)
    db.commit()
    return {"detail": "Transaction deleted"}