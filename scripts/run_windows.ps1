$ErrorActionPreference = 'Stop'

$RootDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$AppDir = Join-Path $RootDir 'vtuber-ia'
$KokoroDir = Join-Path $RootDir 'kokoro-fastapi'
$KokoroPython = Join-Path $KokoroDir '.venv\Scripts\python.exe'
$DeviceFile = Join-Path $KokoroDir '.vtuber-device'
$HardwareScript = Join-Path $PSScriptRoot 'detect_hardware.ps1'

if (-not (Test-Path (Join-Path $AppDir 'node_modules'))) {
  Write-Host '[ERRO] Dependencias do app nao encontradas. Execute instalar.bat primeiro.' -ForegroundColor Red
  exit 1
}

# Atualiza perfil de hardware em segundo plano/nao-fatal antes de abrir o app
if (Test-Path $HardwareScript) {
  try { & powershell -NoProfile -ExecutionPolicy Bypass -File $HardwareScript 2>$null | Out-Null } catch {}
}

$HasKokoro = Test-Path $KokoroPython
if (-not $HasKokoro) {
  Write-Host '[INFO] Kokoro-FastAPI local nao instalado. Subindo apenas o aplicativo VTuber (voz em nuvem).' -ForegroundColor Yellow
}

# Windows Job Object com JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE (0x2000):
# garante que, ao fechar a janela do CMD (botao X), Ctrl+C ou ENTER,
# o proprio kernel do Windows encerre instantaneamente o Kokoro, o Vite/Node e todos os filhos.
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public sealed class VtuberProcessJob : IDisposable
{
    private const int JobObjectExtendedLimitInformation = 9;
    private const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000;

    [StructLayout(LayoutKind.Sequential)]
    private struct JOBOBJECT_BASIC_LIMIT_INFORMATION
    {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct IO_COUNTERS
    {
        public ulong ReadOperationCount;
        public ulong WriteOperationCount;
        public ulong OtherOperationCount;
        public ulong ReadTransferCount;
        public ulong WriteTransferCount;
        public ulong OtherTransferCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
        public IO_COUNTERS IoInfo;
        public UIntPtr ProcessMemoryLimit;
        public UIntPtr JobMemoryLimit;
        public UIntPtr PeakProcessMemoryUsed;
        public UIntPtr PeakJobMemoryUsed;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateJobObject(IntPtr lpJobAttributes, string lpName);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetInformationJobObject(
        IntPtr hJob,
        int infoClass,
        ref JOBOBJECT_EXTENDED_LIMIT_INFORMATION lpJobObjectInfo,
        uint cbJobObjectInfoLength);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr hObject);

    private IntPtr _jobHandle;

    public VtuberProcessJob()
    {
        _jobHandle = CreateJobObject(IntPtr.Zero, null);
        if (_jobHandle == IntPtr.Zero)
        {
            throw new InvalidOperationException("CreateJobObject falhou: " + Marshal.GetLastWin32Error());
        }

        var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        uint length = (uint)Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION));

        if (!SetInformationJobObject(_jobHandle, JobObjectExtendedLimitInformation, ref info, length))
        {
            int err = Marshal.GetLastWin32Error();
            CloseHandle(_jobHandle);
            _jobHandle = IntPtr.Zero;
            throw new InvalidOperationException("SetInformationJobObject falhou: " + err);
        }
    }

    public bool AddProcess(IntPtr processHandle)
    {
        if (_jobHandle == IntPtr.Zero || processHandle == IntPtr.Zero)
        {
            return false;
        }
        return AssignProcessToJobObject(_jobHandle, processHandle);
    }

    public void Dispose()
    {
        if (_jobHandle != IntPtr.Zero)
        {
            CloseHandle(_jobHandle);
            _jobHandle = IntPtr.Zero;
        }
    }
}
"@

$DeviceMode = 'cpu'
if (Test-Path $DeviceFile) {
  $DeviceMode = (Get-Content $DeviceFile -Raw).Trim().ToLowerInvariant()
} elseif (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
  $DeviceMode = 'gpu'
}
$UseGpu = if ($DeviceMode -eq 'gpu') { 'true' } else { 'false' }

Write-Host '========================================================' -ForegroundColor Cyan
Write-Host '  Iniciando IA VTuber + Kokoro-FastAPI' -ForegroundColor Cyan
Write-Host "  Modo de voz local: $DeviceMode (USE_GPU=$UseGpu)" -ForegroundColor Cyan
Write-Host '========================================================' -ForegroundColor Cyan
Write-Host ''

# Configurar variaveis do Kokoro-FastAPI conforme README oficial
$env:PYTHONUTF8 = '1'
$env:PROJECT_ROOT = $KokoroDir
$env:USE_GPU = $UseGpu
$env:PYTHONPATH = "$KokoroDir;$KokoroDir\api"
$env:MODEL_DIR = 'src/models'
$env:VOICES_DIR = 'src/voices/v1_0'
$env:WEB_PLAYER_PATH = "$KokoroDir\web"

$EspeakDll = 'C:\Program Files\eSpeak NG\libespeak-ng.dll'
if (Test-Path $EspeakDll) {
  $env:PHONEMIZER_ESPEAK_LIBRARY = $EspeakDll
}

$processJob = New-Object VtuberProcessJob
$kokoroProc = $null
$appProc = $null

function Stop-ProcessTree([int]$ProcessId) {
  if ($ProcessId -gt 0) {
    try {
      & taskkill.exe /PID $ProcessId /T /F 2>$null | Out-Null
    } catch {
      # Already stopped
    }
  }
}

function Stop-ProjectOrphanProcesses {
  try {
    $procs = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
      $_.ProcessId -ne $PID -and
      $_.CommandLine -and (
        $_.CommandLine.IndexOf($KokoroDir, [System.StringComparison]::OrdinalIgnoreCase) -ge 0 -or
        $_.CommandLine.IndexOf($AppDir, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
      ) -and (
        $_.Name -in @('python.exe', 'pythonw.exe', 'node.exe', 'esbuild.exe', 'uvicorn.exe')
      )
    }
    foreach ($p in $procs) {
      Stop-ProcessTree $p.ProcessId
    }
  } catch {
    # Ignore CIM query errors on shutdown
  }
}

try {
  if ($HasKokoro) {
    Write-Host '[1/2] Subindo servidor Kokoro-FastAPI em http://localhost:8880 ...'
    $kokoroProc = Start-Process -FilePath $KokoroPython `
      -ArgumentList '-m', 'uvicorn', 'api.src.main:app', '--host', '127.0.0.1', '--port', '8880' `
      -WorkingDirectory $KokoroDir `
      -NoNewWindow `
      -PassThru
    $null = $processJob.AddProcess($kokoroProc.Handle)
  }

  Write-Host '[2/2] Subindo aplicativo VTuber em http://localhost:5173 ...'
  $appProc = Start-Process -FilePath 'npm.cmd' `
    -ArgumentList 'run', 'dev', '--', '--host', '127.0.0.1', '--port', '5173' `
    -WorkingDirectory $AppDir `
    -NoNewWindow `
    -PassThru
  $null = $processJob.AddProcess($appProc.Handle)

  # Aguardar o app ficar acessivel (ate 45s) e o Kokoro carregar (ate 90s)
  $appReady = $false
  $kokoroReady = -not $HasKokoro
  $deadline = (Get-Date).AddSeconds(90)

  while ((Get-Date) -lt $deadline) {
    if ($HasKokoro -and $kokoroProc -and $kokoroProc.HasExited) {
      Write-Host '[AVISO] O servidor Kokoro encerrou inesperadamente.' -ForegroundColor Yellow
      break
    }
    if ($appProc.HasExited) {
      Write-Host '[ERRO] O aplicativo VTuber encerrou inesperadamente.' -ForegroundColor Red
      break
    }

    if (-not $appReady) {
      try {
        $null = Invoke-WebRequest -Uri 'http://127.0.0.1:5173' -TimeoutSec 2 -UseBasicParsing
        $appReady = $true
        Write-Host '[OK] Aplicativo pronto em http://localhost:5173' -ForegroundColor Green
      } catch {}
    }

    if (-not $kokoroReady) {
      try {
        $null = Invoke-WebRequest -Uri 'http://127.0.0.1:8880/v1/models' -TimeoutSec 2 -UseBasicParsing
        $kokoroReady = $true
        Write-Host '[OK] Kokoro-FastAPI pronto em http://localhost:8880/v1' -ForegroundColor Green
      } catch {}
    }

    if ($appReady -and $kokoroReady) {
      break
    }
    Start-Sleep -Seconds 1
  }

  if ($appReady -and -not $env:VTUBER_NO_BROWSER) {
    Write-Host 'Abrindo o navegador em http://localhost:5173 ...' -ForegroundColor Cyan
    Start-Process 'http://localhost:5173'
  }

  Write-Host ''
  Write-Host 'Servidores em execucao. Pressione ENTER ou feche esta janela para encerrar tudo.' -ForegroundColor Green
  $null = Read-Host
} finally {
  Write-Host ''
  Write-Host 'Encerrando Kokoro-FastAPI e aplicativo VTuber...' -ForegroundColor Yellow
  if ($processJob) { $processJob.Dispose() }
  if ($appProc) { Stop-ProcessTree $appProc.Id }
  if ($kokoroProc) { Stop-ProcessTree $kokoroProc.Id }
  Stop-ProjectOrphanProcesses
  Write-Host 'Tudo encerrado.' -ForegroundColor Green
}
