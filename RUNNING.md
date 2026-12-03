# AEROVELL: complete Windows setup and run guide

This guide covers the `project-local-powershell-setup` branch. The app has a React
frontend and a Python API. The root `npm run dev` command starts both services.
The optional PowerShell launcher prepares missing dependencies before running
that same command.

## 1. Choose how you want to start

| Your situation | Use this method |
| --- | --- |
| First run; unsure whether Python, Node or packages are installed | Automatic setup in section 4 |
| Already installed everything | `npm run dev`, section 6 |
| Want to install/check now and start later | `-SetupOnly`, section 5 |
| Want portable Node/Python instead of reusing system tools | `-LocalTools`, section 5 |
| Prefer to install dependencies yourself | Manual setup, section 10 |

You do not need to activate `.venv` for any command in this guide. Commands use
the project's Python executable directly. Run only one combined launcher at a
time, because both launchers use the same ports by default.

## 2. Requirements and what gets installed

- Use Windows with Windows PowerShell 5.1 or PowerShell 7. The automatic runtime
  download path supports Windows x64. On other architectures, install compatible
  Python/Node tools yourself before using the launcher.
- Keep the checkout in a folder you can write to. A folder with spaces works;
  retain the quotation marks in commands containing its path.
- Internet access is required when runtimes or packages are missing. Once all
  dependencies are complete, startup does not need a package download.
- If a runtime must be downloaded, the launcher requires the Microsoft Defender
  command-line scanner and a successful scan. Existing compatible tools can be
  reused without downloading another runtime.
- You do not need administrator access or a global Python/npm package install.
  Git is needed only if you choose the Git download/update method below.

The launcher accepts Python 3.12 or 3.13. Node must satisfy the package engine
requirement: `^20.19.0 || >=22.12.0`. npm must be included beside the Node
executable. Missing tools use the pinned portable Node 22.23.5 and Python
3.13.17 distributions.

| Folder | Purpose | Created when |
| --- | --- | --- |
| `.venv/` | Project Python environment and API packages | Python environment is missing |
| `frontend/node_modules/` | Frontend dependencies and build tools | npm dependencies are missing/outdated |
| `.tools/node/` | Portable Node and npm | A local Node runtime is downloaded |
| `.tools/python/` | Portable base Python used to create `.venv` | A local Python runtime is downloaded |
| `.tools/downloads/` | Runtime archives, source fingerprints, Python install report | Downloads/installations occur |
| `.tools/cache/` | pip and npm caches used by automatic setup | Automatic setup runs |
| `.tools/tmp/` | Temporary files used during automatic setup | Automatic setup runs |
| `local-data/` | Optional telemetry data and scientific reports | Those optional features are used |

These generated dependency/data folders are ignored by Git. The launcher does
not change persistent PATH or install global packages. It restores its temporary
environment settings on exit. Existing system tools may remain outside the
project; new runtime downloads and package installations made by the launcher
stay inside it. Windows and antivirus can maintain their own system logs.

## 3. Get the correct project version

### Existing checkout on this computer

The current project folder is:

```text
E:\Python Project\CODEX\skydiver-terminal
```

If you already have this checkout on the setup branch, continue to section 4.
To check your branch in Command Prompt:

```bat
cd /d "E:\Python Project\CODEX\skydiver-terminal"
git status --short --branch
```

The branch name should be `project-local-powershell-setup`. To update an existing
clean checkout of that branch:

```bat
git pull --ff-only origin project-local-powershell-setup
```

If Git reports local changes, review and save them before switching branches or
updating. Do not discard your work to follow these instructions.

### New checkout using Git

Open Command Prompt in the parent folder where you want the project to live:

```bat
git clone --branch project-local-powershell-setup https://github.com/ShigatoraShuz/skydiver-terminal.git
cd skydiver-terminal
```

The clone command creates a new `skydiver-terminal` folder. If that folder already
exists, use the existing checkout or choose another destination rather than
cloning over it.

### New download without Git

1. Open the [setup branch on GitHub](https://github.com/ShigatoraShuz/skydiver-terminal/tree/project-local-powershell-setup).
2. Select **Code → Download ZIP**.
3. Extract the ZIP to a writable folder. Do not run the app inside the ZIP viewer.
4. Open the extracted folder containing `package.json`, `start-aerovell.ps1`,
   `backend`, `frontend` and `scripts`.

A downloaded ZIP is not a Git checkout, so `git pull` cannot update it. Download
and extract the newer version separately when needed; preserve your own files.

## 4. Recommended: automatic setup and start

### Option A: run from PowerShell

1. Open Windows PowerShell or a PowerShell tab in Windows Terminal.
2. Change to your extracted/cloned project folder:

   ```powershell
   Set-Location -LiteralPath 'E:\Python Project\CODEX\skydiver-terminal'
   ```

   Replace that path if you downloaded the project elsewhere.

3. Run:

   ```powershell
   .\start-aerovell.ps1
   ```

### Option B: run from Command Prompt

This starts the PowerShell launcher from Command Prompt. `Bypass` applies only to
that PowerShell process; it does not change the saved execution policy.

```bat
cd /d "E:\Python Project\CODEX\skydiver-terminal"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\start-aerovell.ps1
```

If an organization enforces a stronger execution policy, this command may still
be blocked. Use your organization's approved setup route or the manual method;
do not change organization-managed policies.

### What happens after you run it

1. The script switches to its own project directory and prepares project-local
   cache and temporary folders.
2. It checks for a compatible portable Node runtime, then a compatible system
   Node with npm. If neither is usable, it downloads the pinned portable runtime.
3. It checks the existing `.venv`. If no environment exists, it finds a compatible
   base Python or downloads portable Python and creates `.venv`.
4. It checks Python package versions, imports and dependency consistency. When
   required packages are missing/incompatible, pip installs the runtime
   requirements into `.venv`. Satisfied Python packages are normally reused.
5. It checks installed frontend versions against the lockfile and loads the
   native build bindings. A complete tree is skipped. An incomplete/outdated
   tree is restored with `npm ci`, which recreates `frontend/node_modules`.
6. It runs the root `npm run dev`, starting the API and frontend together.

Wait for setup to finish. A first installation can take several minutes depending
on your connection, disk and antivirus scanning. A later complete installation
should print messages such as:

```text
[AEROVELL] Python runtime dependencies complete; skipping installation.
[AEROVELL] Frontend dependencies complete; skipping installation.
[AEROVELL] Starting both servers. Press Ctrl+C to stop.
```

Successful server startup includes output similar to:

```text
[AEROVELL] App: http://127.0.0.1:5174/
[AEROVELL] API: http://127.0.0.1:8000/docs
VITE ... ready
Uvicorn running on http://127.0.0.1:8000
```

Version numbers, process IDs and timings can differ. Leave this terminal open.
The launcher does not automatically open your browser; open the app URL yourself.

## 5. Setup-only and portable-tool options

To install/check dependencies without starting servers:

```powershell
.\start-aerovell.ps1 -SetupOnly
```

To prefer project-local portable tools instead of system Node/Python:

```powershell
.\start-aerovell.ps1 -LocalTools
```

Combine both options to prepare a portable-tool installation and exit:

```powershell
.\start-aerovell.ps1 -LocalTools -SetupOnly
```

An already working `.venv` is retained even with `-LocalTools`. The option does
not rebuild it merely to change its base Python. A `.venv` can reference its base
interpreter by absolute path: prepare a fresh environment after moving the
project to another location/computer. Do not assume copying `.venv` is portable.

From Command Prompt, the corresponding setup-only command is:

```bat
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\start-aerovell.ps1 -SetupOnly
```

## 6. Start directly with npm, without the setup script

Once dependencies are complete, you can keep using the original command:

```bat
cd /d "E:\Python Project\CODEX\skydiver-terminal"
npm run dev
```

Run this at the repository root, where the root `package.json` is located.
Running `npm run dev` inside `frontend` starts only Vite and does not start the
Python API. Running it at the root starts both.

Direct npm startup does not install missing dependencies. If it reports a missing
Python environment or frontend dependencies, rerun automatic setup first.

### If you only installed portable Node

The setup script does not permanently add portable Node to your PATH. Therefore,
a newly opened terminal might not recognize `npm` even though the portable
runtime exists. In Command Prompt, from the project root, run:

```bat
set "PATH=%CD%\.tools\node;%PATH%"
npm run dev
```

This updates only the current terminal's PATH. Alternatively, run the portable
Node/npm entry points directly, without changing PATH:

```bat
.tools\node\node.exe .tools\node\node_modules\npm\bin\npm-cli.js run dev
```

Both alternatives work without PowerShell. If using a normal system Node/npm
installation, plain `npm run dev` is sufficient.

## 7. Open and check the running app

| Address | What to expect |
| --- | --- |
| [http://127.0.0.1:5174/](http://127.0.0.1:5174/) | AEROVELL interface |
| [http://127.0.0.1:8000/api/health](http://127.0.0.1:8000/api/health) | JSON response `{"status":"ok"}` |
| [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs) | Interactive API documentation |

The health endpoint is a technical API check; seeing JSON there is expected.
Use port 5174 for the visual application. These servers bind to `127.0.0.1` and
are intended for use on the same computer, not public hosting.

For a quick application check:

1. Open the frontend URL.
2. Go to **Setup** and select a reference scenario.
3. Click **Take off** to calculate and animate the descent.
4. Open **Compare** to inspect the recorded run and charts.
5. Open **Verification** for analytical benchmark checks or **Validation** for
   an empirical comparison with a loaded/imported recording.

Raw public telemetry demos are optional and are not installed by the setup
launcher. Their installation is covered in section 11.

## 8. Stop, restart and update

### Stop both servers

Select the terminal running the launcher and press **Ctrl+C**. Wait for the
processes to stop before starting again. If Command Prompt asks whether to
terminate the batch job, answer `Y` to complete the stop.

Closing just the browser tab does not stop the servers. Closing the terminal is
less reliable than stopping with Ctrl+C first.

### Start again later

Use either:

```powershell
.\start-aerovell.ps1
```

or, in Command Prompt with Node/npm available:

```bat
npm run dev
```

### After pulling a newer version

Stop the app, save local changes, update the branch, then run setup again:

```bat
git pull --ff-only origin project-local-powershell-setup
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\start-aerovell.ps1
```

The launcher checks the current requirements and lockfile. It skips dependencies
that are still complete and reinstalls when the checked requirements/tree need
repair. It does not automatically upgrade every package to the newest available
release on each run.

## 9. Use different ports

The combined launcher defaults to API port 8000 and web port 5174. If another
application uses one of them, choose two different free ports.

In Command Prompt:

```bat
set AEROVELL_API_PORT=8001
set AEROVELL_WEB_PORT=5175
npm run dev
```

Or use the PowerShell setup launcher in PowerShell:

```powershell
$env:AEROVELL_API_PORT = '8001'
$env:AEROVELL_WEB_PORT = '5175'
.\start-aerovell.ps1
```

Then open `http://127.0.0.1:5175/` and use
`http://127.0.0.1:8001/docs` for the API. The combined launcher updates the
frontend API proxy to the chosen API port automatically.

These variables affect the current terminal and child processes. To return to
defaults, stop the app and open a fresh terminal, or clear them in Command Prompt:

```bat
set AEROVELL_API_PORT=
set AEROVELL_WEB_PORT=
```

PowerShell equivalent:

```powershell
Remove-Item Env:AEROVELL_API_PORT -ErrorAction SilentlyContinue
Remove-Item Env:AEROVELL_WEB_PORT -ErrorAction SilentlyContinue
```

## 10. Manual installation and separate servers

This alternative assumes you already installed compatible Python and Node/npm.
Unlike the automatic launcher, the manual commands below do not download those
runtimes for you. Use the automatic launcher to keep runtime acquisition local.

In Command Prompt at the project root:

```bat
python --version
node --version
npm --version
python -m venv .venv
set "PIP_CACHE_DIR=%CD%\.tools\cache\pip"
set "npm_config_cache=%CD%\.tools\cache\npm"
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm --prefix frontend ci --include=dev
npm run dev
```

If `python` resolves to a different version, use the full path to a compatible
Python executable to create `.venv`. Do not recreate a working environment just
to follow the example. The cache variables above keep these package caches in
the project for this terminal; use automatic setup for its fuller temporary-file
and configuration handling.

### Start each server separately (optional)

Use this only when debugging services individually. Stop the combined launcher
first. In terminal 1, from the project root:

```bat
.venv\Scripts\python.exe -m uvicorn terminal.api:app --app-dir backend --host 127.0.0.1 --port 8000
```

In terminal 2, also from the project root:

```bat
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

Open `http://127.0.0.1:5174/`. With these default ports, the frontend proxy uses
the API on port 8000. If you change the separate API command's port, set
`TERMINAL_API_URL` before starting the frontend, for example:

```bat
set TERMINAL_API_URL=http://127.0.0.1:8001
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

Stop each terminal with Ctrl+C. Separate commands do not stop the other server
automatically.

## 11. Optional datasets and developer checks

### Install public telemetry demos

The app can run without these files. To install the provider demos after reviewing
the source/security notes in the [README](README.md#installed-telemetry-demos-and-official-provider-sources):

```bat
.venv\Scripts\python.exe backend\download_telemetry_samples.py
```

They are saved under gitignored `local-data/telemetry/`. You can also import your
own supported FlySight CSV through **Validation**. The bundled NOAA weather
snapshot and standard-atmosphere equations do not require a separate weather
download for normal use.

### Install optional test tools

Automatic app setup installs `backend/requirements.txt`, not the larger developer
requirements. To run tests, install the additional tools first:

```bat
set "PIP_CACHE_DIR=%CD%\.tools\cache\pip"
.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
.venv\Scripts\python.exe -m pytest -q
npm --prefix frontend run typecheck
npm --prefix frontend run build
```

The frontend build includes a TypeScript check and writes production frontend
assets to `frontend/dist/`. It does not start the API or deploy the app.

For browser checks, install Chromium into the project and keep the app running in
another terminal:

```bat
set "PLAYWRIGHT_BROWSERS_PATH=%CD%\.tools\playwright"
.venv\Scripts\python.exe -m playwright install chromium
set TERMINAL_BASE_URL=http://127.0.0.1:5174
.venv\Scripts\python.exe tests\random_wind_flow.py
.venv\Scripts\python.exe tests\experiment_playback_flow.py
```

Set `PLAYWRIGHT_BROWSERS_PATH` to that same folder in every terminal used for
these browser checks. Further scientific/data workflows are listed in README.
The preserved legacy `browser_flow.py` has known outdated assumptions and is not
the recommended readiness check for this branch.

## 12. Troubleshooting

| Message or symptom | What to do |
| --- | --- |
| `start-aerovell.ps1` cannot be found | Open the extracted repository root; verify the script and root `package.json` are there. Use `dir` to list the folder. |
| Script execution is disabled | Use the process-scoped command in section 4, subject to your organization's policy. |
| `npm.ps1 cannot be loaded` in PowerShell | Use Command Prompt, use `npm.cmd run dev` in PowerShell, or use the automatic launcher, which invokes npm through Node. `npm.cmd` here is npm's installed command, not a project launcher file. |
| `npm` or `node` is not recognized | Run automatic setup; for portable-only Node, use the current-terminal PATH or direct command in section 6. |
| `Python environment missing` | Run automatic setup to create `.venv` and install runtime requirements. |
| `Frontend dependencies missing` or missing build module | Run automatic setup again; it checks versions and native build bindings and restores an incomplete tree. |
| Existing `.venv` is incompatible or broken | Stop all app processes. In File Explorer, rename only this checkout's `.venv` to a distinct backup name such as `.venv-backup`. Rerun setup to create a fresh environment. Keep the backup until the replacement works. |
| Existing `.tools/node` or `.tools/python` is incomplete | Stop app processes. Rename only the indicated runtime folder inside this checkout to a distinct backup name. Rerun setup. Do not move a working portable base Python while a `.venv` still depends on it. |
| Runtime checksum mismatch | Do not execute the archive. Review the source URL and local file. Remove only the named rejected archive from this project's `.tools/downloads/` and retry from the official source. Persistent mismatches need investigation; do not disable the check. |
| Runtime signature/publisher verification failed | Leave the runtime unused. Check system date, certificate validation/connectivity and the official source; do not bypass signature verification. |
| Defender unavailable or scan failed | The runtime download path stops. Check Windows Security/your organization's antivirus policy. A compatible, already approved installed Python/Node can be reused without a new runtime download. The launcher does not disable antivirus. |
| Download fails, TLS error, proxy error or timeout | Check internet access, date/time and access to the official sources in section 13. Retry after the connection is restored. Download/setup errors stop launch instead of pretending setup succeeded. |
| Permission error or `EPERM` during `npm ci` | Stop the running app and other processes using this checkout's dependencies, then retry in a writable project folder. Do not disable antivirus to work around a locked file. |
| `Port 8000/5174 is unavailable` | Stop a previous app instance with Ctrl+C, or choose free ports as shown in section 9. Do not stop unrelated processes blindly. |
| Browser says connection refused | Keep the launcher terminal open and check whether startup actually completed. Open the printed web URL and check the terminal for the first error. |
| Interface loads but simulation/API calls fail | Check the API health URL, API startup logs and selected ports. Start from the root combined launcher to configure the proxy consistently. |
| PowerShell fails and immediately returns | Read the first error above the final `Setup stopped` message. Correct that issue and rerun; do not repeatedly reinstall a working environment. |
| App stops after a service error | The combined launcher intentionally stops the other service too. Resolve the reported service error and restart. |
| No public GNSS demo appears | Install optional telemetry data (section 11), or import a supported recording. Installing npm/Python packages does not download raw jump data. |
| The browser still shows an older page after an update | Confirm the printed port/branch, refresh the tab, and restart the server after updating. Avoid running another checkout on a different port accidentally. |

## 13. Download sources and security records

| Item | Official source / local record |
| --- | --- |
| Node runtime ZIP | [Node.js 22.23.5 Windows x64](https://nodejs.org/download/release/v22.23.5/node-v22.23.5-win-x64.zip) |
| Node checksum manifest | [Official SHASUMS256.txt](https://nodejs.org/download/release/v22.23.5/SHASUMS256.txt) |
| Python runtime package | [CPython Python 3.13.17 NuGet download](https://api.nuget.org/v3-flatcontainer/python/3.13.17/python.3.13.17.nupkg) |
| Python package description | [Official Python NuGet package page](https://www.nuget.org/packages/python/3.13.17) |
| Python app dependencies | [PyPI index](https://pypi.org/simple); exact installed-download URLs/hashes in `.tools/downloads/python-packages.json` when the launcher installs packages |
| Frontend dependencies | [npm registry](https://registry.npmjs.org); package URLs and integrity values in `frontend/package-lock.json` |
| Runtime download record | `.tools/downloads/sources.log`, created when the launcher obtains/reuses a runtime archive |

Runtime archives are SHA-256 checked, scanned with Defender before extraction,
and checked for valid executable publisher signatures before first use. An
archive must first exist locally before it can be scanned. A successful scan is
not a guarantee that a file is harmless. Individual third-party pip/npm packages
are not independently antivirus-certified by this launcher. See the dataset
source notes in README for optional telemetry download provenance.

The launcher has been checked with Windows PowerShell 5.1 and PowerShell 7,
fresh portable-tool setup, repeated setup that skips complete dependencies,
missing-dependency detection, automatic server startup, and direct npm startup.
These are software setup checks, not scientific validation of the skydiver model.
