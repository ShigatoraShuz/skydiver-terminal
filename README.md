# Terminal

Terminal is a classroom skydiver simulator. A Python Forward Euler solver returns one trajectory for the React dashboard, Canvas 2D playback, and comparison charts.

## Run locally on Windows

From the repository root, install Python 3.12 and a Node.js version accepted by the frontend package, then run:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
npm.cmd --prefix frontend ci
```

Start the backend in one terminal:

```powershell
.\.venv\Scripts\python.exe -m uvicorn terminal.api:app --app-dir backend --port 8000
```

Start the frontend in a second terminal:

```powershell
npm.cmd --prefix frontend run dev
```

Open [the simulator](http://127.0.0.1:5173). Use **Setup** to choose or edit a scenario and **Compare** to view completed runs from the current browser session. The API schema and interactive documentation are available at [FastAPI docs](http://127.0.0.1:8000/docs).

Open **Compare → Experiment Lab** to choose a base scenario and test three values of one input. View the trajectory overlay and download the result table as CSV.

## Verify

```powershell
.\.venv\Scripts\python.exe -m pytest
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m playwright install chromium
.\.venv\Scripts\python.exe tests\browser_flow.py
```

The browser check uses the running servers and writes screenshots to `test-results/`. Set `TERMINAL_BASE_URL` to test another frontend address.

## Model conventions

- Velocity and vertical wind are positive downward. Positive crosswind points right. Units are SI.
- The solver splits steps at deployment, gust changes, and ground contact. A single timestamp can have more than one event, with a shared before-and-after force change. Ground contact reports the airborne state immediately before impact.
- Forward travel is estimated from the glide ratio and height lost under canopy. Crosswind drift accumulates under canopy while the gust is active. The gust also changes vertical drag through air-relative velocity.
- The hard-contact pose appears at 80% of the still-air body-only terminal speed. It illustrates a classroom outcome alongside the calculated contact speed.
- The six presets are defined in `frontend/src/data/scenarios.v1.json`. Setup sends their editable values through the same `POST /api/simulations` endpoint.
