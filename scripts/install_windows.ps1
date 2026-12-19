param(
  [switch]$SkipKokoro
)

$ErrorActionPreference = 'Stop'

$RootDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$AppDir = Join-Path $RootDir 'vtuber-ia'
$KokoroDir = Join-Path $RootDir 'kokoro-fastapi'
$ModulesDir = Join-Path $RootDir 'modules'
$HardwareScript = Join-Path $PSScriptRoot 'detect_hardware.ps1'
$SystemProfilePath = Join-Path $RootDir '.vtuber-system-profile.json'

$KokoroTag = 'v0.10.0'
$KokoroZipUrl = "https://github.com/remsky/Kokoro-FastAPI/archive/refs/tags/$KokoroTag.zip"
$KokoroVersionFile = Join-Path $KokoroDir '.vtuber-kokoro-version'
$PythonVersion = '3.12'

Write-Host '========================================================' -ForegroundColor Cyan
Write-Host '  Instalador portatil - IA VTuber (Windows)' -ForegroundColor Cyan
Write-Host '========================================================' -ForegroundColor Cyan
Write-Host "Pasta do projeto: $RootDir"
Write-Host "Kokoro-FastAPI fixado em: $KokoroTag (Python $PythonVersion)"
Write-Host ''

# Garantir pasta modular (sem instalar modulos pesados por padrao)
if (-not (Test-Path $ModulesDir)) {
  New-Item -ItemType Directory -Path $ModulesDir -Force | Out-Null
}

# Coletar perfil de hardware (nao-fatal)
$detectedDiskFreeGb = $null
if (Test-Path $HardwareScript) {
  try {
    & powershell -NoProfile -ExecutionPolicy Bypass -File $HardwareScript 2>$null | Out-Null
    if (Test-Path $SystemProfilePath) {
      $hw = Get-Content -Path $SystemProfilePath -Raw | ConvertFrom-Json
      $gpuSummary = 'Nenhuma GPU dedicada detectada'
      if ($hw.gpus -and $hw.gpus.Count -gt 0) {
        $primaryGpu = $hw.gpus[0]
        $gpuSummary = "$($primaryGpu.name) ($($primaryGpu.vramGb) GB VRAM)"
      }
      Write-Host "[HARDWARE] CPU: $($hw.cpu.model) ($($hw.cpu.cores)c/$($hw.cpu.threads)t) | RAM: $($hw.ram.totalGb) GB | Disco livre: $($hw.diskFreeGb) GB" -ForegroundColor DarkCyan
      Write-Host "[HARDWARE] GPU: $gpuSummary" -ForegroundColor DarkCyan
      Write-Host ''
      $detectedDiskFreeGb = [double]$hw.diskFreeGb
    }
  } catch {
    # Coleta de hardware e opcional
  }
}

$installKokoro = -not $SkipKokoro
if ($installKokoro -and $null -ne $detectedDiskFreeGb -and $detectedDiskFreeGb -gt 0 -and $detectedDiskFreeGb -lt 5.0) {
  Write-Host "[AVISO] Espaco livre em disco baixo ($detectedDiskFreeGb GB). O Kokoro-FastAPI local precisa de cerca de 4-5 GB." -ForegroundColor Yellow
  $skipConfirm = Read-Host 'Deseja pular a instalacao do Kokoro local e usar voz em nuvem? (S/N)'
  if ($skipConfirm -in @('S', 's', 'SIM', 'sim')) {
    $installKokoro = $false
  }
}

# Garantir ~/.local/bin no PATH para localizar o uv
$LocalBin = Join-Path $env:USERPROFILE '.local\bin'
if ((Test-Path $LocalBin) -and ($env:PATH -notlike "*$LocalBin*")) {
  $env:PATH = "$LocalBin;$env:PATH"
}

# 1. Verificar pre-requisitos do sistema
$missing = @()
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { $missing += 'Node.js' }
if ($installKokoro -and (-not (Get-Command uv -ErrorAction SilentlyContinue))) { $missing += 'uv' }

if ($missing.Count -gt 0) {
  Write-Host "[!] Pre-requisitos faltando no sistema: $($missing -join ', ')" -ForegroundColor Yellow
  Write-Host ''
  Write-Host 'O instalador pode instalar automaticamente no sistema:'
  Write-Host '  - Node.js LTS via winget'
  Write-Host '  - uv via instalador oficial da Astral (https://astral.sh/uv)'
  Write-Host ''
  $confirm = Read-Host 'Deseja instalar os pre-requisitos faltando no sistema? (S/N)'
  if ($confirm -notin @('S', 's', 'SIM', 'sim')) {
    Write-Host "Instalacao cancelada. Instale manualmente ($($missing -join ', ')) e rode instalar.bat novamente." -ForegroundColor Yellow
    exit 1
  }

  if ($missing -contains 'Node.js') {
    Write-Host 'Instalando Node.js LTS via winget...'
    & winget install --id OpenJS.NodeJS.LTS -e --source winget
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar Node.js via winget.' }
  }
  if ($missing -contains 'uv') {
    Write-Host 'Instalando uv via instalador oficial...'
    & powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://astral.sh/uv/install.ps1 | iex"
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar uv.' }
    $env:PATH = "$LocalBin;$env:PATH"
  }
}

# 2. Instalar dependencias do app React/VRM
Write-Host ''
Write-Host '[1/4] Instalando dependencias do app (vtuber-ia)...' -ForegroundColor Cyan
Push-Location $AppDir
try {
  if ((Test-Path 'package-lock.json') -and (-not (Test-Path 'node_modules'))) {
    & npm.cmd ci
  } else {
    & npm.cmd install
  }
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar dependencias npm do app.' }
} finally {
  Pop-Location
}

if (-not $installKokoro) {
  Write-Host ''
  Write-Host '[INFO] Instalacao do Kokoro-FastAPI local pulada (-SkipKokoro ou espaco em disco).' -ForegroundColor Yellow
  Write-Host '       Voce podera usar voz em nuvem ou rodar instalar.bat depois para adicionar o Kokoro.' -ForegroundColor Yellow
  if (Test-Path $HardwareScript) {
    try { & powershell -NoProfile -ExecutionPolicy Bypass -File $HardwareScript 2>$null | Out-Null } catch {}
  }
  Write-Host ''
  Write-Host '========================================================' -ForegroundColor Green
  Write-Host '  Instalacao concluida com sucesso! (sem Kokoro local)' -ForegroundColor Green
  Write-Host '  Para iniciar o app, execute: iniciar.bat' -ForegroundColor Green
  Write-Host '========================================================' -ForegroundColor Green
  exit 0
}

# 3. Baixar Kokoro-FastAPI na versao fixada dentro do projeto (ignorado pelo Git)
Write-Host ''
Write-Host "[2/4] Preparando Kokoro-FastAPI ($KokoroTag) em kokoro-fastapi\..." -ForegroundColor Cyan
$kokoroPrepared = $false
if (Test-Path (Join-Path $KokoroDir 'pyproject.toml')) {
  if (Test-Path (Join-Path $KokoroDir '.git')) {
    $kokoroPrepared = $true
  } elseif (Test-Path $KokoroVersionFile) {
    $installedVersion = (Get-Content -Path $KokoroVersionFile -Raw -ErrorAction SilentlyContinue).Trim()
    if ($installedVersion -eq $KokoroTag) {
      $kokoroPrepared = $true
    }
  }
}

if ($kokoroPrepared) {
  Write-Host "[OK] Kokoro-FastAPI $KokoroTag ja preparado em kokoro-fastapi\." -ForegroundColor Green
} else {
  $tempId = [guid]::NewGuid().ToString('N')
  $tempWorkDir = Join-Path $RootDir ".tmp-kokoro-$tempId"
  $tempZip = Join-Path $tempWorkDir 'kokoro-fastapi.zip'
  $tempExtractDir = Join-Path $tempWorkDir 'extracted'
  $preservedVenv = $null

  try {
    New-Item -ItemType Directory -Path $tempExtractDir -Force | Out-Null
    Write-Host "Baixando arquivo oficial do Kokoro-FastAPI ($KokoroTag)..."
    Invoke-WebRequest -Uri $KokoroZipUrl -OutFile $tempZip -UseBasicParsing

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::ExtractToDirectory($tempZip, $tempExtractDir)

    $extractedDir = Get-ChildItem -Path $tempExtractDir -Directory |
      Where-Object { Test-Path (Join-Path $_.FullName 'pyproject.toml') } |
      Select-Object -First 1

    if (-not $extractedDir) {
      throw 'Arquivo do Kokoro-FastAPI extraido sem pyproject.toml.'
    }

    $requiredFiles = @(
      'pyproject.toml',
      'api\src\main.py',
      'docker\scripts\download_model.py'
    )
    foreach ($relPath in $requiredFiles) {
      if (-not (Test-Path (Join-Path $extractedDir.FullName $relPath))) {
        throw "Arquivo obrigatorio ausente no pacote do Kokoro-FastAPI: $relPath"
      }
    }

    if (Test-Path $KokoroDir) {
      $existingVenv = Join-Path $KokoroDir '.venv'
      if (Test-Path $existingVenv) {
        $preservedVenv = Join-Path $tempWorkDir 'preserved-venv'
        Move-Item -Path $existingVenv -Destination $preservedVenv -Force
      }
      Remove-Item -Path $KokoroDir -Recurse -Force
    }

    Move-Item -Path $extractedDir.FullName -Destination $KokoroDir -Force

    if ($preservedVenv -and (Test-Path $preservedVenv)) {
      Move-Item -Path $preservedVenv -Destination (Join-Path $KokoroDir '.venv') -Force
      $preservedVenv = $null
    }

    Set-Content -Path $KokoroVersionFile -Value $KokoroTag -NoNewline
  } finally {
    if ($preservedVenv -and (Test-Path $preservedVenv) -and (Test-Path $KokoroDir) -and (-not (Test-Path (Join-Path $KokoroDir '.venv')))) {
      Move-Item -Path $preservedVenv -Destination (Join-Path $KokoroDir '.venv') -Force -ErrorAction SilentlyContinue
    }
    if (Test-Path $tempWorkDir) {
      Remove-Item -Path $tempWorkDir -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
}

# 4. Detectar GPU NVIDIA ou fallback CPU
$DeviceMode = 'cpu'
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
  & nvidia-smi 2>$null | Out-Null
  if ($LASTEXITCODE -eq 0) {
    $DeviceMode = 'gpu'
  }
}
if ($DeviceMode -eq 'gpu') {
  Write-Host '[OK] GPU NVIDIA detectada. Instalando Kokoro com suporte CUDA (GPU).' -ForegroundColor Green
} else {
  Write-Host '[INFO] GPU NVIDIA nao detectada. Instalando Kokoro em modo CPU.' -ForegroundColor Yellow
}
Set-Content -Path (Join-Path $KokoroDir '.vtuber-device') -Value $DeviceMode -NoNewline

# 5. Criar ambiente virtual Python 3.12 com uv e instalar dependencias
Write-Host ''
Write-Host "[3/4] Criando ambiente Python $PythonVersion e instalando dependencias do Kokoro ($DeviceMode)..." -ForegroundColor Cyan
Push-Location $KokoroDir
try {
  $VenvPython = Join-Path $KokoroDir '.venv\Scripts\python.exe'
  if (-not (Test-Path $VenvPython)) {
    & uv venv --python $PythonVersion .venv
    if ($LASTEXITCODE -ne 0) { throw "Falha ao criar venv Python $PythonVersion com uv." }
  }
  & uv pip install --python $VenvPython -e ".[$DeviceMode]"
  if ($LASTEXITCODE -ne 0) { throw "Falha ao instalar dependencias do Kokoro ($DeviceMode)." }

  # No Windows, platform_machine e 'AMD64' (nao 'x86_64'), entao garantimos o wheel CUDA/CPU exato do PyTorch 2.8.0
  if ($DeviceMode -eq 'gpu') {
    Write-Host 'Instalando PyTorch 2.8.0 com CUDA 12.6 para GPU NVIDIA...' -ForegroundColor Cyan
    & uv pip install --python $VenvPython --reinstall --index-url https://download.pytorch.org/whl/cu126 'torch==2.8.0+cu126'
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar PyTorch CUDA (torch==2.8.0+cu126).' }
  } else {
    Write-Host 'Instalando PyTorch 2.8.0 (CPU)...' -ForegroundColor Cyan
    & uv pip install --python $VenvPython --reinstall --index-url https://download.pytorch.org/whl/cpu 'torch==2.8.0'
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar PyTorch CPU (torch==2.8.0).' }
  }

  # 6. Baixar modelo Kokoro-82M v1.0
  Write-Host ''
  Write-Host '[4/4] Baixando modelo Kokoro-82M v1.0 e vozes (inclui pf_dora pt-BR)...' -ForegroundColor Cyan
  $ModelOutDir = Join-Path $KokoroDir 'api\src\models\v1_0'
  Get-ChildItem -Path $ModelOutDir -Filter '*.download' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
  $env:PYTHONUTF8 = '1'
  & $VenvPython docker/scripts/download_model.py --output api/src/models/v1_0
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao baixar o modelo Kokoro-82M v1.0.' }
} finally {
  Pop-Location
}

if (Test-Path $HardwareScript) {
  try { & powershell -NoProfile -ExecutionPolicy Bypass -File $HardwareScript 2>$null | Out-Null } catch {}
}

Write-Host ''
Write-Host '========================================================' -ForegroundColor Green
Write-Host '  Instalacao concluida com sucesso!' -ForegroundColor Green
Write-Host "  Modo do Kokoro: $DeviceMode" -ForegroundColor Green
Write-Host '  Para iniciar tudo, execute: iniciar.bat' -ForegroundColor Green
Write-Host '========================================================' -ForegroundColor Green
