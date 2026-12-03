# Real-world dataset integration handover

## December 3 project-local Windows setup launcher

Detailed end-user instructions are in `RUNNING.md`, linked at the top of README.
It covers obtaining this branch, automatic/manual setup, portable-only npm,
expected startup output, browser/API checks, shutdown/restart/update, alternate
ports, optional datasets/developer tools, download sources and troubleshooting.

`start-aerovell.ps1` adds optional automatic setup and launch, compatible with
Windows PowerShell 5.1 and PowerShell 7. It reuses valid Python/Node installations,
checks dependencies using `scripts/check_runtime_dependencies.py` and
`scripts/check_frontend_dependencies.mjs`, and installs missing runtime packages
locally. Portable fallback runtimes, downloads, temp files and caches are confined
to gitignored `.tools/`; Python packages use `.venv/`, npm packages use
`frontend/node_modules/`. No global packages or persistent PATH changes are made.

Runtime sources: official Node.js 22.23.5 Windows x64 ZIP (published SHA-256) and
the CPython team's Python 3.13.17 NuGet distribution. Defender archive scanning
and valid publisher signatures are required before downloaded runtimes run.
Full source URLs/fingerprints are logged locally. App packages come from PyPI
and the npm registry; package vulnerability/integrity checks are distinct from
antivirus scanning. See README for exact sources, commands and limitations.

`-SetupOnly` checks/prepares without launching; `-LocalTools` prefers portable
tools. The existing root `npm run dev` and Node launcher remain unchanged and do
not depend on PowerShell. A portable-only Node installation needs its local
folder on the current terminal PATH when invoking npm directly.

Launcher checks completed December 3, 2026: Windows PowerShell 5.1 and PowerShell
7 warm setup both skip completed dependencies; an isolated clean x64 setup
downloads/scans/verifies both portable runtimes and installs Python/npm packages;
the next run skips installations. Missing FastAPI and Vite are detected in that
fixture. Both automatic PowerShell launch and direct `npm run dev` start Vite and
Uvicorn successfully; the automatic-launch health endpoint returns `status: ok`.
Defender reported no threats in both downloaded runtime archives. The frontend
install reported zero known npm vulnerabilities. These checks cover launcher
behavior; the preceding application verification remains 31 backend cases and
desktop/mobile random-wind/experiment-playback checks, not additional new tests.

## December 2 local enhancement handover

Delivery branch: `added-RMSE-Comparison`, based on `8865661`. The user authorized
publishing these enhancements on December 2, 2026. The historical
handover below is retained as baseline context, not a description of every new
feature. Read `PAPER_ALIGNMENT.md` and the README enhancement section first.

New core files: `backend/terminal/{verification,validation,metrics}.py`,
`frontend/src/{Verification,FormulaLibrary}.tsx`, `frontend/src/science.ts`,
`backend/tests/test_scientific_evaluation.py`, `tests/scientific_flow.py`,
`scripts/test_report.py`, and `scripts/reproduce_paper.py`.

The solver only changes to support explicitly selected zero-drag gravity motion
and null terminal velocity; positive-drag and original inflation outputs remain
unchanged. GNSS interpolation and metrics moved into Python, preserving the
initialized-point and modeled-contact overlap policies. Existing data/random
selection and Simulate handoff remain available. The two data browser suites now
inspect the comparison API's nested scenario/result instead of the old standalone
simulation request; their behavioral assertions are preserved.

Checked: 31 backend cases pass, including original paper results; TypeScript and
production build; desktop/mobile scientific, weather, dataset and measurement
selection flows; real GNSS result reproduction. Generated backend reports include
actual case counts and source fingerprints; output files and raw datasets stay in
gitignored `local-data/`. Browser screenshots/exports stay in `test-results/`.

Known limitation: the legacy `browser_flow.py` targets removed preview controls
and the intro's old canvas assumptions. It is preserved and not reported as
passing. The new targeted suites cover enhanced pages, selection, exports and
gravity playback. No optional calibration or operational safety claims were added.

Paper audit: preserve baseline 22-test count as historical. Document new metrics
and optional measured-jump inflation as later additions. Finest-step 3 s loss is
117.8649945 m (117.86 rounded), versus 117.87 in the paper; main results unchanged.

Prepared November 23, 2026 (Asia/Taipei). Branch: `real-world_dataset`, based on `aerovell-redesign` at `5ab146827aedaff56b6d35ab299bdeac8861efcf`.

## Delivered behavior

- Dataset measurements are now selectable in a paginated table (25 rows/page). Random scenario generation samples the entire loaded recording's eligible rows, keeping altitude/velocity paired and preserving configured physical/atmospheric inputs. Eligibility excludes non-descending, below-ground and incompatible deployment starting states. Selection starts a capped 60-second window and retains the exact observation timestamp through Simulate. `tests/measurement_selection_flow.py` exercises this workflow with deterministic fixture data and the real local solver; the source data is never modified.

- Root `npm run dev` starts the Python API on port 8000 and Vite on port 5174. Ctrl+C stops both; an unexpected child-process exit stops its sibling. Occupied ports and missing dependencies produce actionable errors. No PowerShell or extra launcher dependency is used.
- Setup offers manual constant density, U.S. Standard Atmosphere 1976 variable density, and NOAA IGRA 2.2 observed weather snapshots.
- Compare → Measured jumps offers prominent recording cards, optional recent-only filtering, local FlySight CSV import, measured/model altitude and downward-velocity charts, RMSE, and comparison CSV export.
- Atmospheric adjustment to a measured jump is optional and **off by default**. It changes the solver inputs, never the measured GPS samples.
- Run in Simulate calculates the configured model and opens the animated solver trajectory. The recording's first selected GPS sample supplies the initial altitude/velocity; the animation is **not a replay of the recorded GPS path**. Dataset provenance appears in the player and the run is available in the session comparison views.
- There is no mandatory five-year data-age restriction. Recent and historical choices are labeled; future-dated measurements are excluded.

## First-time setup and launch

Use Command Prompt from the repository root. Python 3.13.5 and Node 24.15.0 were used locally; the frontend engine range is in `frontend/package.json`.

```bat
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
npm.cmd --prefix frontend ci
.venv\Scripts\python.exe backend\download_telemetry_samples.py
npm run dev
```

Open http://127.0.0.1:5174/ or the measured-jump view at http://127.0.0.1:5174/#validation. API docs: http://127.0.0.1:8000/docs. Install dependencies and demo files once; subsequent launches only need `npm run dev`.

The downloader uses the dataset owners' public HTTPS sources below. Check source reputation before future downloads and antivirus-scan downloaded files before use. Source authenticity does not establish that a file is malware-free. The existing local downloads preceded the request for pre-download checks; no retrospective pre-download scan is claimed.

Optional Command Prompt port overrides:

```bat
set AEROVELL_API_PORT=8001
set AEROVELL_WEB_PORT=5175
npm run dev
```

The launcher updates Vite's API proxy to match. Stop any separately running API/frontend sessions first.

## Sources and distribution

| Source | Role | Included in Git? |
| --- | --- | --- |
| [NOAA IGRA station ZIP](https://www.ncei.noaa.gov/pub/data/igra/data/data-y2d/USM00072201-data-beg2026.txt.zip) | Three November 2026 Key West soundings, usable levels 0–5000 m above station | Derived snapshot JSON, with source URL, station metadata, download time and archive SHA-256 |
| [Groundrush public demo](https://groundrush.io/sample-jump.csv), [provider](https://groundrush.io/) | FlySight 2 track dated July 15, 2026 | No; downloaded locally |
| [FlySight manufacturer's example](https://flysight.ca/docs/sample.csv), [description](https://flysight.ca/examples/) | Prodigy 2 wingsuit example dated September 11, 2010 | No; downloaded locally |
| [Official NOAA U.S. Standard Atmosphere 1976 reference](https://www.ngdc.noaa.gov/stp/space-weather/online-publications/miscellaneous/us-standard-atmosphere-1976/us-standard-atmosphere_st76-1562_noaa.pdf) | Lower-atmosphere layer equations and constants | Implementation only; no downloaded atmosphere library |
| [FlySight field specification](https://www.flysight.ca/wiki/index.php/File_format) | GNSS parser units and conventions | Parser implementation only |

Raw telemetry and its local manifest are in gitignored `local-data/telemetry/`. No separate redistribution licence was established for these public demo logs, so they are intentionally excluded from the commit. A fresh clone must run the demo downloader or import its own CSV. Missing demo files leave the import workflow available. Python environments, node_modules, builds, screenshots, and machine-specific security/download reports are also excluded.

NOAA format references: [soundings](https://www.ncei.noaa.gov/pub/data/igra/data/igra2-data-format.txt), [station metadata](https://www.ncei.noaa.gov/pub/data/igra/igra2-list-format.txt). Citation: Durre et al., Integrated Global Radiosonde Archive, Version 2, NOAA NCEI, [DOI:10.7289/V5X63K0Q](https://doi.org/10.7289/V5X63K0Q), specifying station, dates, and access date. Version 2.2 began in February 2023; the archive itself is older.

To refresh the bundled weather:

```bat
set PYTHONPATH=backend
.venv\Scripts\python.exe -m terminal.weather --station USM00072201
```

Refresh downloads the official station metadata/index/ZIP and replaces the snapshot only after successful parsing. Existing references to replaced soundings may need to be reselected.

## Model and data limits

- Standard atmosphere calculates density at each step from geometric altitude plus drop-zone MSL elevation, converting to geopotential height. Supported range is 0–86 km MSL. Gravity and drag area stay fixed. Terminal-speed summaries use density at ground elevation. This does not supply Mach-dependent drag for a Stratos-style transonic validation.
- IGRA mode derives **dry-air** density from pressure and temperature, holds one selected level constant, and applies its projected horizontal crosswind for the first 3600 seconds. Meteorological FROM direction is converted to rightward crosswind relative to the chosen heading. Vertical wind is zero, not inferred from balloon ascent. The solver accumulates crosswind drift only under canopy.
- The bundled Key West weather does not coincide in place/time with the demo jumps. Combining them is explicitly labeled as sensitivity analysis, not validation against matched weather.
- FlySight `hMSL` is meters above mean sea level; `velD` is downward velocity in m/s. These are GNSS track fields, not barometric telemetry. V2 SENSOR.CSV alone is unsupported. Parser checks include finite values, timestamps, increasing time, available fix/satellite fields, and receiver-reported vertical/speed accuracy thresholds. Missing accuracy fields are not treated as independent verification.
- GPS does not establish mass, drag area, ground elevation, posture or deployment timing. Users must verify the suggested window and configure these inputs. RMSE includes the initialized first sample and only samples overlapping the modeled descent; excluded samples after modeled ground contact are reported.
- Both public demos involve wingsuit-style dynamics. Their lift, maneuvers, unknown equipment and gradual canopy opening cannot be fully represented by this simplified model. They demonstrate the workflow; they are not certified calibration data.
- Runs and comparison state are browser-session state, not persisted database records. CSV import goes to the local API; remote deployment would need its own upload/privacy design.

## Verification

Passed locally:

- `python -m pytest`: 20 backend tests, covering original solver behavior, standard-atmosphere reference densities/layer continuity, variable-density behavior, IGRA unit/missing-value/QC handling, provenance checks, historical data, and FlySight parser quality/time alignment.
- `npm.cmd --prefix frontend run build`: TypeScript and Vite production build.
- `tests/weather_flow.py`: desktop/mobile observed weather, manual overrides, API failures/retry and unavailable-snapshot fallback.
- `tests/data_options_flow.py`: desktop/mobile recent/historical choices, optional atmospheric combinations, CSV download, standard-atmosphere Setup, and Run in Simulate with rendered canvas/provenance.
- Launcher startup and frontend-to-backend proxy; Ctrl+C teardown and rebinding both ports.
- `git diff --check`.

Browser checks need running servers and Chromium:

```bat
.venv\Scripts\python.exe -m playwright install chromium
set TERMINAL_BASE_URL=http://127.0.0.1:5174
.venv\Scripts\python.exe tests\weather_flow.py
.venv\Scripts\python.exe tests\data_options_flow.py
```

Known existing failure: `tests/browser_flow.py` assumes a single `canvas[data-ready=true]` on the initial page; the redesigned introduction also matches, so its first strict selector assertion fails. That legacy suite has not been repaired or claimed to pass.

Microsoft Defender custom scans reported no threats in the local checkout (including dependencies and installed demo logs) and the installed Chromium, headless Chromium, FFmpeg and winldd directories. Scans occurred after download and do not constitute a malware-free guarantee. npm reported no known dependency vulnerabilities at installation; this is distinct from antivirus scanning.

## Main implementation files

- `scripts/dev.mjs`, root `package.json`: combined launcher.
- `backend/terminal/atmosphere.py`, `models.py`, `simulation.py`: density models and solver integration.
- `backend/terminal/weather.py`, `data/igra.json`: NOAA parser, refresh and offline snapshot.
- `backend/terminal/telemetry.py`, `backend/download_telemetry_samples.py`: FlySight import and local demos.
- `backend/terminal/api.py`: atmosphere inputs, weather provenance, sample catalog and import endpoints.
- `frontend/src/TelemetryValidation.tsx`, `WeatherPicker.tsx`, `Setup.tsx`: dataset/model choices and comparison controls.
- `frontend/src/App.tsx`, `Compare.tsx`, `Player.tsx`: handoff into Simulate and source disclosure.

## Suggested follow-up

Obtain conventional freefall logs with documented mass, drag/posture, ground elevation and deployment events; add coincident atmospheric profiles when available. Keep calibration and held-out validation jumps separate. Further work could add measured-path playback, altitude-varying observed weather, canopy inflation/lift models, and update the legacy browser suite. These are not part of this branch's implemented claims.
