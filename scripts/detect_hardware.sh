#!/usr/bin/env bash
set -euo pipefail
export LC_NUMERIC=C

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUTPUT_PATH="$ROOT_DIR/.vtuber-system-profile.json"

OS_NAME="linux"
if [ "$(uname -s 2>/dev/null || echo Linux)" = "Darwin" ]; then
  OS_NAME="macos"
fi

DETECTED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ" 2>/dev/null || echo "1970-01-01T00:00:00Z")"

# CPU
CPU_MODEL="Desconhecido"
CPU_CORES=1
CPU_THREADS=1

if [ -r /proc/cpuinfo ]; then
  CPU_MODEL="$(awk -F: '/model name/ {gsub(/^[ \t]+|[ \t]+$/, "", $2); print $2; exit}' /proc/cpuinfo 2>/dev/null || echo "Desconhecido")"
  CPU_CORES="$(awk -F: '/cpu cores/ {gsub(/^[ \t]+|[ \t]+$/, "", $2); print $2; exit}' /proc/cpuinfo 2>/dev/null || echo "0")"
fi
if command -v nproc >/dev/null 2>&1; then
  CPU_THREADS="$(nproc 2>/dev/null || echo "1")"
fi
if [ -z "$CPU_CORES" ] || [ "$CPU_CORES" -le 0 ] 2>/dev/null; then
  CPU_CORES="$CPU_THREADS"
fi

# RAM
RAM_TOTAL_GB="0"
RAM_AVAILABLE_GB="0"
if [ -r /proc/meminfo ]; then
  RAM_TOTAL_KB="$(awk '/^MemTotal:/ {print $2; exit}' /proc/meminfo 2>/dev/null || echo "0")"
  RAM_AVAIL_KB="$(awk '/^MemAvailable:/ {print $2; exit}' /proc/meminfo 2>/dev/null || echo "0")"
  RAM_TOTAL_GB="$(awk -v kb="$RAM_TOTAL_KB" 'BEGIN { printf "%.1f", kb / 1048576 }')"
  RAM_AVAILABLE_GB="$(awk -v kb="$RAM_AVAIL_KB" 'BEGIN { printf "%.1f", kb / 1048576 }')"
fi

# Disco livre na pasta do projeto
DISK_FREE_GB="0"
if command -v df >/dev/null 2>&1; then
  DISK_FREE_KB="$(df -Pk "$ROOT_DIR" 2>/dev/null | awk 'NR==2 {print $4}' || echo "0")"
  if [ -n "$DISK_FREE_KB" ] && [ "$DISK_FREE_KB" -gt 0 ] 2>/dev/null; then
    DISK_FREE_GB="$(awk -v kb="$DISK_FREE_KB" 'BEGIN { printf "%.1f", kb / 1048576 }')"
  fi
fi

# Helper para escapar strings JSON
json_escape() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\n'/ }"
  s="${s//$'\r'/ }"
  printf '%s' "$s"
}

GPU_ENTRIES=()
NVIDIA_FOUND=0

# 1) NVIDIA via nvidia-smi
if command -v nvidia-smi >/dev/null 2>&1; then
  while IFS=, read -r gpu_name gpu_mem_mb _driver; do
    gpu_name="$(printf '%s' "$gpu_name" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"
    gpu_mem_mb="$(printf '%s' "$gpu_mem_mb" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"
    if [ -n "$gpu_name" ]; then
      vram_gb="$(awk -v mb="${gpu_mem_mb:-0}" 'BEGIN { printf "%.1f", mb / 1024 }')"
      GPU_ENTRIES+=("{\"vendor\":\"nvidia\",\"name\":\"$(json_escape "$gpu_name")\",\"vramGb\":$vram_gb,\"cudaSupported\":true}")
      NVIDIA_FOUND=1
    fi
  done < <(nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader,nounits 2>/dev/null || true)
fi

# 2) AMD via /sys/class/drm ou lspci
AMD_FOUND=0
for card_vram in /sys/class/drm/card*/device/mem_info_vram_total; do
  if [ -r "$card_vram" ]; then
    vram_bytes="$(cat "$card_vram" 2>/dev/null || echo "0")"
    if [ -n "$vram_bytes" ] && [ "$vram_bytes" -gt 0 ] 2>/dev/null; then
      vram_gb="$(awk -v b="$vram_bytes" 'BEGIN { printf "%.1f", b / 1073741824 }')"
      gpu_name="AMD Radeon GPU"
      if command -v lspci >/dev/null 2>&1; then
        detected_amd="$(lspci 2>/dev/null | grep -iE 'vga|3d|display' | grep -iE 'amd|ati|radeon' | head -n 1 | sed 's/^[^:]*: //')"
        if [ -n "$detected_amd" ]; then
          gpu_name="$detected_amd"
        fi
      fi
      GPU_ENTRIES+=("{\"vendor\":\"amd\",\"name\":\"$(json_escape "$gpu_name")\",\"vramGb\":$vram_gb,\"cudaSupported\":false}")
      AMD_FOUND=1
    fi
  fi
done

# 3) Fallback lspci para AMD/Intel se ainda nao detectados
if command -v lspci >/dev/null 2>&1; then
  while IFS= read -r line; do
    [ -z "$line" ] && continue
    lower="$(printf '%s' "$line" | tr '[:upper:]' '[:lower:]')"
    if printf '%s' "$lower" | grep -qE 'nvidia|geforce|rtx|gtx'; then
      [ "$NVIDIA_FOUND" -eq 1 ] && continue
      GPU_ENTRIES+=("{\"vendor\":\"nvidia\",\"name\":\"$(json_escape "$line")\",\"vramGb\":0,\"cudaSupported\":false}")
    elif printf '%s' "$lower" | grep -qE 'amd|ati|radeon'; then
      [ "$AMD_FOUND" -eq 1 ] && continue
      GPU_ENTRIES+=("{\"vendor\":\"amd\",\"name\":\"$(json_escape "$line")\",\"vramGb\":0,\"cudaSupported\":false}")
    elif printf '%s' "$lower" | grep -qE 'intel|arc|iris|uhd'; then
      GPU_ENTRIES+=("{\"vendor\":\"intel\",\"name\":\"$(json_escape "$line")\",\"vramGb\":0,\"cudaSupported\":false}")
    fi
  done < <(lspci 2>/dev/null | grep -iE 'vga|3d|display' | sed 's/^[^:]*: //' || true)
fi

GPUS_JSON=""
for i in "${!GPU_ENTRIES[@]}"; do
  if [ "$i" -gt 0 ]; then
    GPUS_JSON="${GPUS_JSON},"
  fi
  GPUS_JSON="${GPUS_JSON}${GPU_ENTRIES[$i]}"
done

KOKORO_INSTALLED="false"
[ -x "$ROOT_DIR/kokoro-fastapi/.venv/bin/python" ] && KOKORO_INSTALLED="true"
WHISPER_INSTALLED="false"
[ -x "$ROOT_DIR/modules/whisper/.venv/bin/python" ] && WHISPER_INSTALLED="true"
CHATTERBOX_INSTALLED="false"
[ -x "$ROOT_DIR/modules/chatterbox/.venv/bin/python" ] && CHATTERBOX_INSTALLED="true"

cat > "$OUTPUT_PATH" <<EOF
{
  "os": "$OS_NAME",
  "detectedAt": "$DETECTED_AT",
  "cpu": {
    "model": "$(json_escape "$CPU_MODEL")",
    "cores": $CPU_CORES,
    "threads": $CPU_THREADS
  },
  "ram": {
    "totalGb": $RAM_TOTAL_GB,
    "availableGb": $RAM_AVAILABLE_GB
  },
  "diskFreeGb": $DISK_FREE_GB,
  "gpus": [$GPUS_JSON],
  "installedModules": {
    "kokoro": $KOKORO_INSTALLED,
    "whisper": $WHISPER_INSTALLED,
    "chatterbox": $CHATTERBOX_INSTALLED
  }
}
EOF
