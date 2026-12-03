# AEROVELL

**Start here:** [Complete Windows setup and run guide](RUNNING.md) includes
first-time download/setup, PowerShell and direct npm startup, portable tools,
ports, shutdown, updates, optional datasets/tests, and troubleshooting.

## Local scientific enhancement

In Setup, **Random wind gust** takes off immediately using the current jump settings
and a newly sampled gust, without requiring wind inputs. Each run independently
samples uniform integer start times (0–10 s), durations (5–20 s), crosswind
magnitudes (1–20 m/s) and vertical wind magnitudes (1–5 m/s), with equally likely
directions. These are illustrative stochastic inputs, not measured weather
distributions. The realized gust is stored with the run for consistent replay;
the Forward Euler solver is unchanged. The regular **Take off** button retains
manual wind settings. Random wind is unavailable in gravity-only mode and does
not attach a measured-weather reference. A gust starting after contact has no
effect on a short descent.

The `added-RMSE-Comparison` branch adds **Verification**
and **Validation** navigation while retaining the original visual design and
Forward Euler solver. Start both services with
`npm run dev` from this folder in Command Prompt.

- **Setup → Simulation mode**: gravity only, free fall with drag, or parachute
  descent. Gravity only disables drag/canopy/wind and returns no finite terminal
  speed. The research reference remains 3000 m / 1200 m; the supplementary
  Chapter 14 preset uses 1219.2 m / 609.6 m with illustrative equipment inputs.
- **Verification**: dynamic analytical benchmarks, absolute and relative errors,
  convergence order, equilibrium terminal-speed check, physical consistency,
  inflation refinement and JSON export. Relative errors and convergence orders
  with undefined denominators or roundoff-level errors show N/A.
- **Validation**: existing recordings/import/table/random-state selection, now
  evaluated by Python. Adds MAE, mean signed error, per-point residual/absolute/
  relative errors, coverage, phase notes, optional canopy inflation, provenance
  and JSON reports. Atmospheric adjustment remains off by default.
  **Match recording conditions (optional)** applies only supplied, documented
  mass, ground elevation, drag, phase window, density and canopy settings. Unknown
  fields remain unchanged as assumptions. Supply a condition source/evidence
  description before applying. A confirmed free-fall phase disables the canopy;
  standard atmosphere is explicitly an assumption, and observed density must be
  entered to select measured density. The current demos have no documented
  condition profiles; nothing is inferred from GPS or fitted to reduce errors.
  An optional catalog `conditions` profile can prefill supplied fields for future
  documented recordings. Applied values, evidence and subsequent edits are
  included in report provenance; supplied evidence is not independently verified.
- **Compare → Validation results**: keeps completed empirical comparisons for the
  current session, including comparisons produced by Run in Simulate. Select a
  comparison for metrics, provenance, the saved configuration, atmosphere,
  criteria, observed/model and residual plots, paginated evaluated measurements,
  model outcome and events, and limitations. Exports include all evaluated rows.
  Editing inputs does not change saved reports. Refresh clears session history;
  download reports to retain them. Simulation-only runs are not validation evidence.
- **Learn**: full equations, SI units, assumptions, conceptual flow and an
  interactive old-state Forward Euler arithmetic example.
- **Experiment Lab**: eight predefined controlled sensitivity experiments and
  full configuration/result JSON exports. Release-height trials disable canopy
  to avoid deployment above release. Other predefined trials use the paper base.

These are supplementary software features. Original paper results and model
assumptions are preserved. See [PAPER_ALIGNMENT.md](PAPER_ALIGNMENT.md) for the
section mapping and two details to address if revising the paper. No calibration
was added because suitable independent datasets are unavailable.

Generate actual reports and reproduce paper results locally:

```bat
.venv\Scripts\python.exe scripts\test_report.py
.venv\Scripts\python.exe scripts\reproduce_paper.py
```

Outputs are under gitignored `local-data/`. Verification can read the generated
test report and flags stale source fingerprints. It never starts a test process.
Run browser checks against the running app:

```bat
set TERMINAL_BASE_URL=http://127.0.0.1:5174
.venv\Scripts\python.exe tests\scientific_flow.py
.venv\Scripts\python.exe tests\weather_flow.py
.venv\Scripts\python.exe tests\data_options_flow.py
.venv\Scripts\python.exe tests\measurement_selection_flow.py
npm.cmd --prefix frontend run typecheck
npm.cmd --prefix frontend run build
```

API additions (all POST except the test report GET):

| Route | Input / output |
| --- | --- |
| `/api/verification/analytical`, `/convergence` | Scenario, evaluationTimeS, 2–4 steps; exact values, numerical rows, orders and curves |
| `/api/verification/terminal-velocity` | Body-only still-air constant-density scenario; equilibrium speed/acceleration or null |
| `/api/verification/consistency` | Scenario; computed state, event and force invariants |
| `/api/verification/inflation-refinement` | Canopy scenario and steps; 0, 1, 3 s opening summaries |
| `/api/verification/test-report` (GET) | Locally generated test counts, duration, timestamps and source fingerprints |
| `/api/validation/compare`, `/report` | Scenario initialized from first selected point, strictly ordered points, ground, provenance and optional criteria; aligned rows, metrics, coverage, window and report |
| `/api/validation/quality` | FlySight content; parser counts and quality note |

`mode` defaults to `drag` for backward compatibility; `gravity-only` requires
zero body area and excludes canopy/wind. Original simulation and telemetry
endpoints remain available. Validation relative-error aggregation excludes
reference magnitudes at or below 1 m or 1 m/s, reports the number included, and
also evaluates altitude loss. Near-zero relative values are null. No observations
are extrapolated beyond modeled contact. Criteria require intendedUse,
justification, altitudeRmseMax, velocityMaeMax and minimumCoveragePercent; without
them a comparison remains exploratory. Criteria do not establish real-world safety.

AEROVELL is a classroom skydiver simulator. A Python Forward Euler solver returns one trajectory for the React dashboard, Canvas 2D playback, and comparison charts.

## Run locally on Windows

### Automatic setup and launch (PowerShell)

From the repository folder, run:

```powershell
.\start-aerovell.ps1
```

If Windows blocks local scripts, use this invocation without changing the saved
execution policy:

```bat
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\start-aerovell.ps1
```

The launcher checks Python 3.12/3.13, a compatible Node.js with npm, the project's
Python requirements and the frontend lockfile/native build bindings. Working
tools and complete packages are reused. Missing Python packages are installed
with pip; an incomplete or out-of-date frontend tree is restored with `npm ci`.
It then runs the existing `npm run dev` command to start both servers. A broken
existing `.venv` is reported rather than deleted. Stop both servers with Ctrl+C.

All new installation files stay inside this checkout: `.tools/` contains portable
runtimes, download/source logs, temporary files and pip/npm caches; `.venv/`
contains Python packages; `frontend/node_modules/` contains npm packages. Existing
system tools can be reused, but the script does not install global packages,
change persistent PATH, require administrator access or create `.cmd` launchers.
Windows itself and antivirus may maintain their own system logs.

Runtime fallback downloads currently support Windows x64. Node 22.23.5 is fetched
from the [official Node.js release](https://nodejs.org/download/release/v22.23.5/)
and checked against its published SHA-256. Python 3.13.17 uses the
[CPython team's NuGet package](https://www.nuget.org/packages/python/3.13.17), a
[Python-documented distribution](https://docs.python.org/3.13/using/windows.html#the-nuget-org-packages).
The Python archive also has a pinned SHA-256 fingerprint. Both downloaded runtime archives are scanned with Microsoft Defender before
extraction, and their executable publisher signatures must be valid before use.
Setup stops if Defender is unavailable or reports a scan failure. Scanning occurs
after download, before execution; no scan guarantees a file is harmless. Runtime
URLs and SHA-256 fingerprints are recorded in `.tools/downloads/sources.log`.
When Python packages are installed, exact download URLs and hashes are recorded
in `.tools/downloads/python-packages.json`; npm package URLs/integrities are in
`frontend/package-lock.json`.
Packages use [PyPI](https://pypi.org/simple) and the
[npm registry](https://registry.npmjs.org), with npm lockfile integrity checks.
Individual third-party packages are not independently antivirus-certified by this
launcher. Only app runtime dependencies are installed; optional pytest/Playwright
tools and raw telemetry downloads remain separate.

Options:

```powershell
.\start-aerovell.ps1 -SetupOnly  # Prepare/check without starting servers
.\start-aerovell.ps1 -LocalTools # Prefer portable tools over system tools
```

`-LocalTools` keeps an already working project `.venv`. Internet access is needed
only when files/packages are missing; a complete installation starts offline.

### Start without PowerShell

With dependencies installed and Node/npm available on your terminal PATH, start
both servers from Command Prompt as before:

```bat
cd /d "E:\Python Project\CODEX\skydiver-terminal"
npm run dev
```

Open [AEROVELL](http://127.0.0.1:5174/). Press **Ctrl+C** to stop both servers. If either server fails, the launcher stops the other. It checks for occupied ports before starting. No extra npm package or PowerShell script is needed. Optional `AEROVELL_API_PORT` and `AEROVELL_WEB_PORT` environment variables override ports 8000 and 5174 and update the API proxy together.

If you used portable Node on a machine without a system Node installation, a new
Command Prompt can expose that local runtime for this terminal only, then use the
same command (no PowerShell needed):

```bat
set "PATH=%CD%\.tools\node;%PATH%"
npm run dev
```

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
