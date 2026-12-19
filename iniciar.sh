#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$ROOT_DIR/vtuber-ia"
KOKORO_DIR="$ROOT_DIR/kokoro-fastapi"
KOKORO_PYTHON="$KOKORO_DIR/.venv/bin/python"
DEVICE_FILE="$KOKORO_DIR/.vtuber-device"
HARDWARE_SCRIPT="$ROOT_DIR/scripts/detect_hardware.sh"

if [ ! -d "$APP_DIR/node_modules" ]; then
  echo "[ERRO] Dependências do app não encontradas. Execute ./instalar.sh primeiro."
  exit 1
fi

# Atualiza perfil de hardware silenciosamente (não-fatal)
if [ -f "$HARDWARE_SCRIPT" ]; then
  bash "$HARDWARE_SCRIPT" >/dev/null 2>&1 || true
fi

HAS_KOKORO=0
if [ -x "$KOKORO_PYTHON" ]; then
  HAS_KOKORO=1
else
  echo "[INFO] Kokoro-FastAPI local não instalado. Subindo apenas o aplicativo VTuber (voz em nuvem)."
fi

DEVICE_MODE="cpu"
if [ -f "$DEVICE_FILE" ]; then
  DEVICE_MODE="$(tr -d '[:space:]' < "$DEVICE_FILE" | tr '[:upper:]' '[:lower:]')"
elif command -v nvidia-smi >/dev/null 2>&1 && nvidia-smi >/dev/null 2>&1; then
  DEVICE_MODE="gpu"
fi

if [ "$DEVICE_MODE" = "gpu" ]; then
  USE_GPU="true"
else
  USE_GPU="false"
fi

echo "========================================================"
echo "  Iniciando IA VTuber + Kokoro-FastAPI (Linux)"
echo "  Modo de voz local: $DEVICE_MODE (USE_GPU=$USE_GPU)"
echo "========================================================"

KOKORO_PID=""
APP_PID=""

cleanup() {
  echo ""
  echo "Encerrando Kokoro-FastAPI e aplicativo VTuber..."
  if [ -n "$APP_PID" ] && kill -0 "$APP_PID" 2>/dev/null; then
    kill "$APP_PID" 2>/dev/null || true
    wait "$APP_PID" 2>/dev/null || true
  fi
  if [ -n "$KOKORO_PID" ] && kill -0 "$KOKORO_PID" 2>/dev/null; then
    kill "$KOKORO_PID" 2>/dev/null || true
    wait "$KOKORO_PID" 2>/dev/null || true
  fi
  echo "Tudo encerrado."
}

trap cleanup EXIT INT TERM

if [ "$HAS_KOKORO" -eq 1 ]; then
  echo "[1/2] Subindo servidor Kokoro-FastAPI em http://localhost:8880 ..."
  (
    cd "$KOKORO_DIR"
    export PYTHONUTF8=1
    export PROJECT_ROOT="$KOKORO_DIR"
    export USE_GPU="$USE_GPU"
    export PYTHONPATH="$KOKORO_DIR:$KOKORO_DIR/api"
    export MODEL_DIR="src/models"
    export VOICES_DIR="src/voices/v1_0"
    export WEB_PLAYER_PATH="$KOKORO_DIR/web"
    exec "$KOKORO_PYTHON" -m uvicorn api.src.main:app --host 127.0.0.1 --port 8880
  ) &
  KOKORO_PID=$!
fi

echo "[2/2] Subindo aplicativo VTuber em http://localhost:5173 ..."
(
  cd "$APP_DIR"
  exec npm run dev -- --host 127.0.0.1 --port 5173
) &
APP_PID=$!

APP_READY=0
KOKORO_READY=0
if [ "$HAS_KOKORO" -eq 0 ]; then
  KOKORO_READY=1
fi
for _ in $(seq 1 90); do
  if ! kill -0 "$APP_PID" 2>/dev/null; then
    echo "[ERRO] O aplicativo VTuber encerrou inesperadamente."
    exit 1
  fi
  if [ "$APP_READY" -eq 0 ] && curl -fsS http://127.0.0.1:5173 >/dev/null 2>&1; then
    APP_READY=1
    echo "[OK] Aplicativo pronto em http://localhost:5173"
  fi
  if [ "$KOKORO_READY" -eq 0 ] && curl -fsS http://127.0.0.1:8880/v1/models >/dev/null 2>&1; then
    KOKORO_READY=1
    echo "[OK] Kokoro-FastAPI pronto em http://localhost:8880/v1"
  fi
  if [ "$APP_READY" -eq 1 ] && [ "$KOKORO_READY" -eq 1 ]; then
    break
  fi
  sleep 1
done

if [ "$APP_READY" -eq 1 ]; then
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "http://localhost:5173" >/dev/null 2>&1 || true
  fi
fi

echo ""
echo "Servidores em execução. Pressione Ctrl+C para encerrar tudo."
wait "$APP_PID"
