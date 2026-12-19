$ErrorActionPreference = 'SilentlyContinue'

$RootDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$OutputPath = Join-Path $RootDir '.vtuber-system-profile.json'

# CPU
$cpuModel = 'Desconhecido'
$cpuCores = 1
$cpuThreads = [Environment]::ProcessorCount
try {
  $cpuInfo = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($cpuInfo) {
    if ($cpuInfo.Name) { $cpuModel = $cpuInfo.Name.Trim() }
    if ($cpuInfo.NumberOfCores -gt 0) { $cpuCores = [int]$cpuInfo.NumberOfCores }
    if ($cpuInfo.NumberOfLogicalProcessors -gt 0) { $cpuThreads = [int]$cpuInfo.NumberOfLogicalProcessors }
  }
} catch {}

# RAM
$ramTotalGb = 0.0
$ramAvailableGb = 0.0
try {
  $osInfo = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
  if ($osInfo) {
    if ($osInfo.TotalVisibleMemorySize -gt 0) {
      $ramTotalGb = [math]::Round(($osInfo.TotalVisibleMemorySize / 1MB), 1)
    }
    if ($osInfo.FreePhysicalMemory -gt 0) {
      $ramAvailableGb = [math]::Round(($osInfo.FreePhysicalMemory / 1MB), 1)
    }
  }
} catch {}

# Disco livre na unidade do projeto
$diskFreeGb = 0.0
try {
  $driveLetter = ([System.IO.Path]::GetPathRoot($RootDir)).TrimEnd('\', ':')
  if ($driveLetter) {
    $psDrive = Get-PSDrive -Name $driveLetter -ErrorAction SilentlyContinue
    if ($psDrive -and $null -ne $psDrive.Free) {
      $diskFreeGb = [math]::Round(($psDrive.Free / 1GB), 1)
    }
  }
} catch {}

# GPUs
$gpus = @()
$nvidiaDetected = $false

# 1) NVIDIA via nvidia-smi (mais preciso, sem limite de 4 GB do AdapterRAM)
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
  try {
    $smiOut = & nvidia-smi '--query-gpu=name,memory.total,driver_version' '--format=csv,noheader,nounits' 2>$null
    if ($LASTEXITCODE -eq 0 -and $smiOut) {
      foreach ($line in @($smiOut)) {
        $trimmed = "$line".Trim()
        if (-not $trimmed) { continue }
        $parts = $trimmed -split ','
        if ($parts.Count -ge 2) {
          $name = $parts[0].Trim()
          $vramMb = 0.0
          [void][double]::TryParse($parts[1].Trim(), [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$vramMb)
          $vramGb = [math]::Round(($vramMb / 1024.0), 1)
          $gpus += [ordered]@{
            vendor = 'nvidia'
            name = $name
            vramGb = $vramGb
            cudaSupported = $true
          }
          $nvidiaDetected = $true
        }
      }
    }
  } catch {}
}

# 2) Leitura segura do registro 64-bit para VRAM real de GPUs AMD/Intel (contorna estouro uint32 de 4 GB do Win32_VideoController.AdapterRAM)
$regVramByDesc = @{}
try {
  $classPath = 'HKLM:\SYSTEM\ControlSet001\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}'
  if (Test-Path $classPath) {
    $subKeys = Get-ChildItem -Path $classPath -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match '^\d{4}$' }
    foreach ($key in $subKeys) {
      $props = Get-ItemProperty -Path $key.PSPath -ErrorAction SilentlyContinue
      if (-not $props) { continue }
      $desc = $props.DriverDesc
      $qwMem = $props.'HardwareInformation.qwMemorySize'
      if ($desc -and $null -ne $qwMem) {
        $bytes = 0.0
        if ($qwMem -is [byte[]]) {
          if ($qwMem.Length -ge 8) {
            $bytes = [double][BitConverter]::ToUInt64($qwMem, 0)
          } elseif ($qwMem.Length -ge 4) {
            $bytes = [double][BitConverter]::ToUInt32($qwMem, 0)
          }
        } else {
          $bytes = [double]$qwMem
        }
        if ($bytes -gt 0) {
          $regVramByDesc[$desc.Trim().ToLowerInvariant()] = [math]::Round(($bytes / 1GB), 1)
        }
      }
    }
  }
} catch {}

# 3) Win32_VideoController para AMD / Intel / outras GPUs
try {
  $controllers = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue
  foreach ($ctrl in @($controllers)) {
    $name = if ($ctrl.Name) { $ctrl.Name.Trim() } else { '' }
    if (-not $name) { continue }

    $lower = $name.ToLowerInvariant()
    # Ignorar adaptadores virtuais basicos sem aceleracao
    if ($lower -like '*microsoft basic*' -or $lower -like '*parsec*' -or $lower -like '*virtual*') {
      continue
    }

    $vendor = 'unknown'
    if ($lower -like '*nvidia*' -or $lower -like '*geforce*' -or $lower -like '*rtx*' -or $lower -like '*gtx*' -or $lower -like '*quadro*') {
      $vendor = 'nvidia'
      if ($nvidiaDetected) { continue }
    } elseif ($lower -like '*amd*' -or $lower -like '*radeon*') {
      $vendor = 'amd'
    } elseif ($lower -like '*intel*' -or $lower -like '*arc*' -or $lower -like '*iris*' -or $lower -like '*uhd*') {
      $vendor = 'intel'
    }

    $vramGb = 0.0
    if ($regVramByDesc.ContainsKey($lower)) {
      $vramGb = $regVramByDesc[$lower]
    } elseif ($ctrl.AdapterRAM -and $ctrl.AdapterRAM -gt 0) {
      $vramGb = [math]::Round(([double]$ctrl.AdapterRAM / 1GB), 1)
    }

    $gpus += [ordered]@{
      vendor = $vendor
      name = $name
      vramGb = $vramGb
      cudaSupported = $false
    }
  }
} catch {}

# Modulos locais instalados
$kokoroInstalled = (Test-Path (Join-Path $RootDir 'kokoro-fastapi\.venv\Scripts\python.exe'))
$whisperInstalled = (Test-Path (Join-Path $RootDir 'modules\whisper\.venv\Scripts\python.exe'))
$chatterboxInstalled = (Test-Path (Join-Path $RootDir 'modules\chatterbox\.venv\Scripts\python.exe'))

$profile = [ordered]@{
  os = 'windows'
  detectedAt = (Get-Date).ToUniversalTime().ToString('o')
  cpu = [ordered]@{
    model = $cpuModel
    cores = $cpuCores
    threads = $cpuThreads
  }
  ram = [ordered]@{
    totalGb = $ramTotalGb
    availableGb = $ramAvailableGb
  }
  diskFreeGb = $diskFreeGb
  gpus = @($gpus)
  installedModules = [ordered]@{
    kokoro = [bool]$kokoroInstalled
    whisper = [bool]$whisperInstalled
    chatterbox = [bool]$chatterboxInstalled
  }
}

$json = $profile | ConvertTo-Json -Depth 5
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($OutputPath, $json, $utf8NoBom)
