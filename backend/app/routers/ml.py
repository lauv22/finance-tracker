from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app import models, auth
from app.database import get_db
from app.ml.categorizer import predict_category
from app.ml.forecaster import forecast_next_month

router = APIRouter(prefix="/ml", tags=["ml"])


class CategorizeRequest(BaseModel):
    description: str


class CategorizeResponse(BaseModel):
    category: str | None
    confidence: float
    confident: bool


@router.post("/categorize", response_model=CategorizeResponse)
def categorize(
    request: CategorizeRequest,
    current_user: models.User = Depends(auth.get_current_user),
):
    return predict_category(request.description)


@router.get("/forecast")
def forecast(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    # Returns {"ready": false, ...} if the user has fewer than 3 complete months
    return forecast_next_month(db, current_user.id)