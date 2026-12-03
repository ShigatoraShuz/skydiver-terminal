"""Serve the production frontend and API from the same origin."""

from pathlib import Path

from fastapi.staticfiles import StaticFiles

from .api import app


frontend = Path(__file__).resolve().parents[2] / "frontend" / "dist"
app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
