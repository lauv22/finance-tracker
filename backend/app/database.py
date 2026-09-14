from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

# SQLite database file will be created in the backend/ folder
SQLALCHEMY_DATABASE_URL = "sqlite:///./finance.db"

# check_same_thread=False is needed only for SQLite, since FastAPI
# may use the connection across multiple threads
engine = create_engine(
    SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False}
)

# Each instance of SessionLocal will be a database session
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Base class that our models.py will inherit from
Base = declarative_base()


# Dependency function - FastAPI will call this for every request
# that needs DB access, and automatically close the session after
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()