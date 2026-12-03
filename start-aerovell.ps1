# Windows PowerShell 5.1 / PowerShell 7. No administrator or global install needed.
[CmdletBinding()]
param(
    [switch]$SetupOnly,
    [switch]$LocalTools
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$toolsDir = Join-Path $root '.tools'
$downloads = Join-Path $toolsDir 'downloads'
$cache = Join-Path $toolsDir 'cache'
$pythonExe = Join-Path $root '.venv\Scripts\python.exe'
$oldLocation = Get-Location
$environmentNames = @('PATH', 'TEMP', 'TMP', 'PIP_CACHE_DIR', 'PIP_CONFIG_FILE',
    'PIP_REQUIRE_VIRTUALENV', 'PYTHONNOUSERSITE', 'npm_config_cache',
    'npm_config_userconfig', 'npm_config_globalconfig', 'npm_config_prefix')
$savedEnvironment = @{}
foreach ($name in $environmentNames) { $savedEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }

function Invoke-Checked {
    param([string]$Executable, [string[]]$Arguments)
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Executable failed (exit $LASTEXITCODE). Setup stopped; rerun after resolving the error." }
}

function Test-Python {
    param([string]$Executable)
    if (-not (Test-Path -LiteralPath $Executable -PathType Leaf)) { return $false }
    try {
        & $Executable -c 'import sys,venv; sys.exit(0 if (3,12) <= sys.version_info[:2] <= (3,13) else 1)' *> $null
        return $LASTEXITCODE -eq 0
    } catch { return $false }
}

function Test-Node {
    param([string]$Executable)
    if (-not (Test-Path -LiteralPath $Executable -PathType Leaf)) { return $false }
    if (-not (Test-Path -LiteralPath (Join-Path (Split-Path -Parent $Executable) 'node_modules\npm\bin\npm-cli.js'))) { return $false }
    try {
        & $Executable -e 'const [a,b]=process.versions.node.split(String.fromCharCode(46)).map(Number);process.exit((a===20&&b>=19)||(a===22&&b>=12)||a>22?0:1)' *> $null
        return $LASTEXITCODE -eq 0
    } catch { return $false }
}

function Get-OfficialFile {
    param([string]$Url, [string]$Destination, [string]$Sha256 = '')
    $uri = [Uri]$Url
    if ($uri.Scheme -ne 'https' -or $uri.Host -notin @('nodejs.org', 'api.nuget.org')) {
        throw "Unexpected runtime download source: $Url"
    }
    if (Test-Path -LiteralPath $Destination) {
        if ($Sha256 -and (Get-FileHash -LiteralPath $Destination -Algorithm SHA256).Hash -ine $Sha256) {
            throw "Cached download checksum mismatch: $Destination. Remove that file and retry."
        }
        Write-Host "[AEROVELL] Reusing download: $Destination"
    } else {
        Write-Host "[AEROVELL] Downloading $Url"
        $partial = "$Destination.partial"
        Invoke-WebRequest -UseBasicParsing -Uri $Url -OutFile $partial
        if ($Sha256 -and (Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash -ine $Sha256) {
            throw "Download checksum mismatch: $partial. It will not be executed."
        }
        Move-Item -LiteralPath $partial -Destination $Destination -Force
    }
    Add-Content -LiteralPath (Join-Path $downloads 'sources.log') -Value (
        '{0} {1} SHA256={2}' -f [DateTime]::UtcNow.ToString('o'), $Url,
        (Get-FileHash -LiteralPath $Destination -Algorithm SHA256).Hash)
    # A remote file cannot be scanned before downloading. Scan before extraction/use.
    $defender = Join-Path $env:ProgramFiles 'Windows Defender\MpCmdRun.exe'
    if (-not (Test-Path -LiteralPath $defender)) { throw 'Microsoft Defender scanner unavailable. No downloaded runtime will be executed.' }
    Write-Host '[AEROVELL] Scanning downloaded runtime with Microsoft Defender...'
    Invoke-Checked $defender @('-Scan', '-ScanType', '3', '-File', $Destination, '-DisableRemediation')
}

function Assert-SignedRuntime {
    param([string]$Executable, [string]$Publisher)
    $signature = Get-AuthenticodeSignature -LiteralPath $Executable
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch $Publisher) {
        throw "Runtime signature/publisher verification failed: $Executable"
    }
}

try {
    if ($env:OS -ne 'Windows_NT') { throw 'This launcher supports Windows. Use the README installation steps on other systems.' }
    Set-Location -LiteralPath $root
    foreach ($dir in @($downloads, $cache, (Join-Path $toolsDir 'tmp'))) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
    }
    $env:TEMP = Join-Path $toolsDir 'tmp'
    $env:TMP = $env:TEMP
    $env:PIP_CACHE_DIR = Join-Path $cache 'pip'
    $env:PIP_CONFIG_FILE = 'NUL'
    $env:PIP_REQUIRE_VIRTUALENV = 'true'
    $env:PYTHONNOUSERSITE = '1'
    $env:npm_config_cache = Join-Path $cache 'npm'
    $env:npm_config_userconfig = Join-Path $toolsDir 'npm-user.config'
    $env:npm_config_globalconfig = Join-Path $toolsDir 'npm-global.config'
    $env:npm_config_prefix = Join-Path $toolsDir 'npm-prefix'
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

    $nodeExe = Join-Path $toolsDir 'node\node.exe'
    if (-not (Test-Node $nodeExe)) {
        $systemNode = Get-Command node.exe -ErrorAction SilentlyContinue
        if (-not $LocalTools -and $systemNode -and (Test-Node $systemNode.Source)) {
            $nodeExe = $systemNode.Source
        } else {
            if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') { throw 'Automatic runtime downloads currently support Windows x64. Install compatible Node/Python first on other architectures.' }
            # Pinned official LTS archive and checksum from the Node.js release manifest.
            $zip = Join-Path $downloads 'node-v22.23.5-win-x64.zip'
            Get-OfficialFile 'https://nodejs.org/download/release/v22.23.5/node-v22.23.5-win-x64.zip' $zip '4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3'
            $stage = Join-Path $toolsDir ('node-stage-' + [Guid]::NewGuid().ToString('N'))
            Expand-Archive -LiteralPath $zip -DestinationPath $stage
            $extracted = Join-Path $stage 'node-v22.23.5-win-x64'
            Assert-SignedRuntime (Join-Path $extracted 'node.exe') 'OpenJS|Node.js Foundation'
            if (Test-Path -LiteralPath (Join-Path $toolsDir 'node')) { throw 'Existing .tools/node is incomplete. Move it aside and rerun.' }
            Move-Item -LiteralPath $extracted -Destination (Join-Path $toolsDir 'node')
            $nodeExe = Join-Path $toolsDir 'node\node.exe'
        }
    }
    $nodeDir = Split-Path -Parent $nodeExe
    $npmCli = Join-Path $nodeDir 'node_modules\npm\bin\npm-cli.js'
    if (-not (Test-Path -LiteralPath $npmCli)) { throw "npm is missing beside Node: $npmCli. Repair this Node installation or use -LocalTools." }
    $env:PATH = "$nodeDir;$env:PATH"

    if (-not (Test-Python $pythonExe)) {
        if (Test-Path -LiteralPath (Join-Path $root '.venv')) { throw 'Existing .venv is incompatible or broken. Move it aside, then rerun; it will not be deleted automatically.' }
        $basePython = Join-Path $toolsDir 'python\tools\python.exe'
        if (-not (Test-Python $basePython)) {
            $systemPython = Get-Command python.exe -ErrorAction SilentlyContinue
            if (-not $LocalTools -and $systemPython -and (Test-Python $systemPython.Source)) {
                $basePython = $systemPython.Source
            } else {
                if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') { throw 'Automatic runtime downloads currently support Windows x64.' }
                # Official CPython team's NuGet distribution: full stdlib, venv and ensurepip.
                $zip = Join-Path $downloads 'python.3.13.17.zip'
                # SHA-256 pinned from the official package after archive scan and publisher verification.
                Get-OfficialFile 'https://api.nuget.org/v3-flatcontainer/python/3.13.17/python.3.13.17.nupkg' $zip 'dce409744b088f94c6e37ba41f8100c384c27e029e843237364c602d30d475e5'
                $stage = Join-Path $toolsDir ('python-stage-' + [Guid]::NewGuid().ToString('N'))
                Expand-Archive -LiteralPath $zip -DestinationPath $stage
                Assert-SignedRuntime (Join-Path $stage 'tools\python.exe') 'Python Software Foundation'
                if (Test-Path -LiteralPath (Join-Path $toolsDir 'python')) { throw 'Existing .tools/python is incomplete. Move it aside and rerun.' }
                Move-Item -LiteralPath $stage -Destination (Join-Path $toolsDir 'python')
                $basePython = Join-Path $toolsDir 'python\tools\python.exe'
            }
        }
        Write-Host '[AEROVELL] Creating project .venv...'
        Invoke-Checked $basePython @('-m', 'venv', (Join-Path $root '.venv'))
    }
    Write-Host "[AEROVELL] Python: $pythonExe"
    Write-Host "[AEROVELL] Node: $nodeExe"

    & $pythonExe -m pip --version *> $null
    if ($LASTEXITCODE -ne 0) { Invoke-Checked $pythonExe @('-m', 'ensurepip', '--upgrade') }
    & $pythonExe (Join-Path $root 'scripts\check_runtime_dependencies.py') *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host '[AEROVELL] Installing missing Python runtime dependencies into .venv...'
        Invoke-Checked $pythonExe @('-m', 'pip', 'install', '--disable-pip-version-check', '--index-url', 'https://pypi.org/simple', '--report', (Join-Path $downloads 'python-packages.json'), '-r', 'backend/requirements.txt')
        Invoke-Checked $pythonExe @('scripts/check_runtime_dependencies.py')
    } else { Write-Host '[AEROVELL] Python runtime dependencies complete; skipping installation.' }

    & $nodeExe (Join-Path $root 'scripts\check_frontend_dependencies.mjs') *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host '[AEROVELL] Installing locked frontend dependencies...'
        Invoke-Checked $nodeExe @($npmCli, '--prefix', 'frontend', 'ci', '--include=dev', '--registry=https://registry.npmjs.org')
        Invoke-Checked $nodeExe @('scripts/check_frontend_dependencies.mjs')
    } else { Write-Host '[AEROVELL] Frontend dependencies complete; skipping installation.' }

    if ($SetupOnly) { Write-Host '[AEROVELL] Setup complete. Start with npm run dev (Node must be on this terminal''s PATH).' }
    else {
        Write-Host '[AEROVELL] Starting both servers. Press Ctrl+C to stop.'
        Invoke-Checked $nodeExe @($npmCli, 'run', 'dev')
    }
} catch {
    Write-Error "[AEROVELL] $($_.Exception.Message)" -ErrorAction Continue
    exit 1
} finally {
    Set-Location -LiteralPath $oldLocation.Path
    foreach ($name in $environmentNames) { [Environment]::SetEnvironmentVariable($name, $savedEnvironment[$name], 'Process') }
}
