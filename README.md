# AEROVELL

AEROVELL is a classroom skydiver simulator. A Python Forward Euler solver returns one trajectory for the React dashboard, Canvas 2D playback, and comparison charts.

## Run locally on Windows

Dependencies are already installed in this local checkout. Start both servers from one Command Prompt:

```bat
cd /d "E:\Python Project\CODEX\skydiver-terminal"
npm run dev
```

Open [AEROVELL](http://127.0.0.1:5174/). Press **Ctrl+C** to stop both servers. If either server fails, the launcher stops the other. It checks for occupied ports before starting. No extra npm package or PowerShell script is needed. Optional `AEROVELL_API_PORT` and `AEROVELL_WEB_PORT` environment variables override ports 8000 and 5174 and update the API proxy together.

### First-time installation or separate server commands

From the repository root in Command Prompt, use Python 3.12 or 3.13 and a Node.js version accepted by the frontend package, then run:

```bat
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
npm.cmd --prefix frontend ci
```

Start the backend in one terminal:

```bat
.\.venv\Scripts\python.exe -m uvicorn terminal.api:app --app-dir backend --port 8000
```

Start the frontend in a second terminal:

```bat
npm.cmd --prefix frontend run dev
```

Open [the simulator](http://127.0.0.1:5173). Use **Setup** to choose or edit a scenario and **Compare** to view completed runs from the current browser session. The API schema and interactive documentation are available at [FastAPI docs](http://127.0.0.1:8000/docs).

Open **Compare → Experiment Lab** to choose a base scenario and test three values of one input. View the trajectory overlay and download the result table as CSV.

## Verify

```bat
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

## Atmosphere and jump-data options

In **Setup → Advanced settings → Atmosphere model**, choose:

- **Manual constant density**: the original model and editable density.
- **U.S. Standard Atmosphere 1976**: density changes at every solver step with modeled altitude plus drop-zone elevation. Uses the official lower-atmosphere layer equations, geometric-to-geopotential conversion, and SI constants, from 0 to 86 km MSL. No extra atmosphere package is needed. Gravity and drag area remain fixed; Mach-dependent drag is not modeled. Terminal-speed summary values use density at the ground elevation.
- **NOAA IGRA 2.2**: apply a measured density and projected crosswind snapshot.

In **Compare → Measured jumps**, choose a local public demo or import a FlySight 1 CSV / FlySight 2 `TRACK.CSV`. The comparison shows altitude and downward velocity curves, RMSE over the overlapping window, and a downloadable CSV. Set the time window, ground elevation, mass and drag area explicitly. The first selected GPS point initializes the model. The suggested 60-second descending window is only a starting point; verify that it covers the intended freefall phase, and enable a canopy only when comparing deployment/canopy flight.

Click a recording card to select it. **Run in Simulate** calculates the configured scenario and opens its animated solver trajectory in Simulate, preserving atmosphere settings and dataset provenance. This is modeled playback initialized from the selected GPS window, not a replay of the raw measured flight path. **Compare measured jump** shows measured-versus-modeled charts without leaving this view.

The **Dataset measurements** table shows 25 accepted GPS rows per page, including elapsed time, UTC observation timestamp, MSL/AGL altitude and downward velocity. **Use this row** uses its paired altitude/velocity as the initial state and sets a 60-second comparison window capped at the recording's end. **Generate random scenario** uniformly samples from all eligible rows across all pages and highlights the result for review; it does not start playback. Eligibility requires descending velocity and altitude above the configured ground, and above deployment altitude when a canopy is enabled. Mass, drag, canopy and optional atmosphere settings stay as configured. The selected timestamp and atmosphere description accompany the run into Simulate. Very short remaining windows can still initialize Simulate, but comparison metrics require three overlapping points.

**Apply an atmospheric model or dataset to this jump comparison** is off by default. Enabling it lets you select U.S. Standard Atmosphere 1976 or an IGRA snapshot. Recorded telemetry is not altered. The Key West weather examples are not coincident weather for the demo jumps; combining them is an atmospheric sensitivity experiment. The solver accumulates horizontal wind drift only under canopy, so IGRA crosswind does not change the vertical freefall curve. No vertical air speed is inferred from the balloon's ascent.

There is **no hard five-year age limit**. Optional recent-only filters are available for both weather and demo jump data. Observation dates remain visible, and future-dated observations are excluded. The standard atmosphere is a reference model from 1976, not a recent measured dataset.

### Installed telemetry demos and official provider sources

- [Groundrush's official public demo](https://groundrush.io/sample-jump.csv): July 15, 2026; a recent FlySight 2 GNSS recording. [Provider description](https://groundrush.io/). The initial import retained 7,419 points and rejected 7 with poor receiver-reported quality.
- [FlySight manufacturer's official example](https://flysight.ca/docs/sample.csv): September 11, 2010; 604 accepted points. The [manufacturer describes a Prodigy 2 wingsuit flight](https://flysight.ca/examples/), with changing heading and wind.

These are real provider demo recordings, not independently certified calibration datasets. Wingsuit lift, posture changes, maneuvers, gradual canopy inflation, and unknown mass/drag limit how closely the vertical-only model can fit them. A low RMSE does not independently validate model assumptions or fitted parameters. Users can import more suitable conventional-jump telemetry with known mass, equipment, exit and deployment information.

Public demo files, source URLs, SHA-256 fingerprints, and dates are installed in gitignored `local-data/telemetry/`. They are downloaded from the dataset owner's own official site for local use. No separate redistribution licence was established for those raw logs; they are not added to Git. To install them on another checkout, after checking source URLs and security:

```bat
.venv\Scripts\python.exe backend\download_telemetry_samples.py
```

FlySight GNSS imports use the [manufacturer's field specification](https://www.flysight.ca/wiki/index.php/File_format): `hMSL` is altitude above mean sea level and `velD` is downward velocity. Track CSVs are not barometric measurements. V2 `SENSOR.CSV` alone is not supported by this comparison. Imports reject non-finite values, future/missing timestamps, non-increasing times, poor reported vertical/speed accuracy (30 m / 5 m/s thresholds), non-3D fixes and fewer than four satellites when those fields exist. Missing accuracy fields are disclosed rather than treated as independent verification. Imported files are sent to the local API only.

Reference for standard atmosphere: [official NOAA U.S. Standard Atmosphere 1976 publication](https://www.ngdc.noaa.gov/stp/space-weather/online-publications/miscellaneous/us-standard-atmosphere-1976/us-standard-atmosphere_st76-1562_noaa.pdf). `ambiance` was not installed: its documentation describes ICAO 1993, which should not be labeled as a literal implementation of the 1976 document. Stratos 2012 was researched but not added as a benchmark because a transonic jump needs more than this model's fixed drag area.

## Observed weather details

With the **NOAA IGRA 2.2** atmosphere option, select a sounding, an observed level, and a travel heading, then click **Apply observed weather**. Take off uses the selected level's dry-air density and rightward crosswind component. Three November 2026 Key West soundings are bundled in `backend/terminal/data/igra.json`; the feature works offline after dependencies are installed. This is a station-specific classroom example, not weather for the illustrated alpine scene.

The existing solver holds that density constant and applies horizontal crosswind for the first 3600 seconds. It does not interpolate an altitude profile, model headwind, or infer vertical air motion from the weather balloon. Initial and deployment altitudes remain user inputs relative to the scenario ground; observed heights above station are shown separately. Editing density or any wind input switches back to manual weather. Experiment Lab atmosphere/wind sweeps also detach the observation reference.

`GET /api/weather/igra` exposes the bundled observations. The API excludes observations in the future, annotates whether each is within five years, validates selected references against applied inputs, and returns station/time/source/level information in `weatherSource`. Refreshing the bundle can invalidate references to replaced soundings; choose a new observation in Setup.

To refresh from NOAA in Command Prompt (from the repository root):

```bat
set PYTHONPATH=backend
.venv\Scripts\python.exe -m terminal.weather --station USM00072201
```

The downloader uses the official station list and current station ZIP index, keeps the latest three usable soundings at 0–5000 m above the station, rejects missing/QA-removed fields, converts tenths of °C and m/s, preserves NOAA pressure/height/temperature processing flags, and records the source ZIP SHA-256 and download time. Blank processing flags mean no climatological check; they are not a claim that the value passed every check. Failed refreshes preserve the existing bundle. No additional Python dependency or API key is required.

Density is calculated as `pressurePa / (287.05 * temperatureK)`, a dry-air approximation without humidity correction. Meteorological wind is converted from its reported FROM direction; travel heading is clockwise from north and crosswind is positive to the right. NOAA quality control removes gross errors but does not guarantee error-free or locally representative measurements. These observations do not validate human drag, canopy inflation, or landing predictions.

Sources: [NOAA IGRA overview](https://www.ncei.noaa.gov/products/weather-balloon/integrated-global-radiosonde-archive), [sounding format](https://www.ncei.noaa.gov/pub/data/igra/data/igra2-data-format.txt), [station format](https://www.ncei.noaa.gov/pub/data/igra/igra2-list-format.txt). Cite Durre et al., Integrated Global Radiosonde Archive, Version 2, NOAA NCEI, [DOI:10.7289/V5X63K0Q](https://doi.org/10.7289/V5X63K0Q), specifying the bundled station and observation dates. The version 2.2 revision began in February 2023; the archive's original release is older.

Run the weather browser check with the servers running:

```bat
.venv\Scripts\python.exe tests\weather_flow.py
.venv\Scripts\python.exe tests\data_options_flow.py
```

Set `TERMINAL_BASE_URL` if the frontend uses another port. The legacy `browser_flow.py` assumes a single ready canvas on the initial page; the redesign's introduction adds another matching canvas, so that legacy assertion needs a separate update.
