from sqlalchemy import create_engine, text
from app.config import settings

engine = create_engine(settings.database_url)

with engine.begin() as conn:
    conn.execute(text("ALTER TABLE rooms ADD COLUMN IF NOT EXISTS started_at timestamptz"))
    conn.execute(text("ALTER TABLE rooms ADD COLUMN IF NOT EXISTS ended_at timestamptz"))

with engine.connect() as conn:
    rows = conn.execute(text(
        "SELECT column_name FROM information_schema.columns "
        "WHERE table_name='rooms' AND column_name IN ('started_at','ended_at')"
    )).all()
    print(rows)
print("done")