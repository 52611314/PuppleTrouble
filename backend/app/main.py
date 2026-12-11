import os
import sqlite3
from contextlib import asynccontextmanager, closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, status
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BACKEND_DIR = Path(__file__).resolve().parents[1]
DATABASE = Path(os.environ.get("PUPPLETROUBLE_DB_PATH", str(BACKEND_DIR / ".data" / "connectivity.sqlite3")))
FRONTEND = BACKEND_DIR.parent / "frontend"
RECENT_LIMIT = 20


class ProbeInput(BaseModel):
    source: Literal["web", "android"]
    message: str = Field(min_length=1, max_length=120)


class Probe(ProbeInput):
    id: int
    created_at: datetime


def database_connection():
    connection = sqlite3.connect(DATABASE, timeout=5)
    connection.row_factory = sqlite3.Row
    return closing(connection)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    DATABASE.parent.mkdir(parents=True, exist_ok=True)
    with database_connection() as connection, connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS connectivity_probes (
                id INTEGER PRIMARY KEY,
                source TEXT NOT NULL CHECK (source IN ('web', 'android')),
                message TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
    yield


app = FastAPI(title="信手拈籁", lifespan=lifespan)
app.mount("/assets", StaticFiles(directory=FRONTEND), name="assets")


@app.get("/", include_in_schema=False)
def frontend() -> FileResponse:
    return FileResponse(FRONTEND / "studio.html", media_type="text/html")


@app.get("/connectivity", include_in_schema=False)
def connectivity() -> FileResponse:
    return FileResponse(FRONTEND / "index.html", media_type="text/html")


@app.get("/health")
def health() -> dict[str, str]:
    with database_connection() as connection:
        connection.execute("SELECT id FROM connectivity_probes LIMIT 1").fetchone()
    return {"status": "ok", "database": "ok"}


@app.get("/api/v1/probes")
def list_probes() -> list[Probe]:
    with database_connection() as connection:
        rows = connection.execute(
            "SELECT * FROM connectivity_probes ORDER BY id DESC LIMIT ?", (RECENT_LIMIT,)
        ).fetchall()
    return [Probe.model_validate(dict(row)) for row in rows]


@app.post("/api/v1/probes", status_code=status.HTTP_201_CREATED)
def create_probe(payload: ProbeInput) -> Probe:
    message = payload.message.strip()
    if not message:
        raise HTTPException(status_code=422, detail="请输入记录内容")

    with database_connection() as connection, connection:
        row = connection.execute(
            """
            INSERT INTO connectivity_probes (source, message, created_at)
            VALUES (?, ?, ?)
            RETURNING id, source, message, created_at
            """,
            (payload.source, message, datetime.now(timezone.utc).isoformat(timespec="seconds")),
        ).fetchone()
    return Probe.model_validate(dict(row))
