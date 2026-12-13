import os

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

load_dotenv()

# Local development uses a SQLite file. In production, set DATABASE_URL
# to a Postgres connection string (we'll do that when we deploy).
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./finance.db")

# Hosts give out URLs starting with postgres:// or postgresql://.
# SQLAlchemy needs the driver named in the URL, so we add it here.
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql+psycopg://", 1)
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg://", 1)

if DATABASE_URL.startswith("sqlite"):
    # check_same_thread=False is needed only for SQLite, since FastAPI
    # may use the connection across multiple threads
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
else:
    # pool_pre_ping tests a connection before using it. The free database
    # goes to sleep when idle, so old connections can be dead.
    engine = create_engine(DATABASE_URL, pool_pre_ping=True)

# Each instance of SessionLocal will be a database session
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Base class that our models.py will inherit from
Base = declarative_base()


# Dependency function: FastAPI calls this for every request that needs
# DB access, and closes the session afterwards
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()