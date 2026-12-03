FROM node:24-bookworm-slim AS frontend-build
WORKDIR /app

COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN npm ci --prefix frontend
COPY frontend/ ./frontend/
COPY assets/terminal-visuals/ ./assets/terminal-visuals/
RUN npm run build --prefix frontend

FROM python:3.12-slim-bookworm
WORKDIR /app
ENV PYTHONUNBUFFERED=1

COPY backend/requirements.txt ./backend/
RUN python -m pip install --no-cache-dir -r backend/requirements.txt
COPY backend/terminal/ ./backend/terminal/
COPY --from=frontend-build /app/frontend/dist/ ./frontend/dist/

USER 10001:10001
EXPOSE 10000
CMD ["sh", "-c", "exec python -m uvicorn terminal.web:app --app-dir backend --host 0.0.0.0 --port \"${PORT:-10000}\""]
