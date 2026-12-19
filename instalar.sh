#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
KOKORO_TAG="v0.10.0"
KOKORO_TARBALL_URL="https://github.com/remsky/Kokoro-FastAPI/archive/refs/tags/$KOKORO_TAG.tar.gz"
PYTHON_VERSION="3.12"
KOKORO_DIR="$ROOT_DIR/kokoro-fastapi"
KOKORO_VERSION_FILE="$KOKORO_DIR/.vtuber-kokoro-version"
APP_DIR="$ROOT_DIR/vtuber-ia"
MODULES_DIR="$ROOT_DIR/modules"
HARDWARE_SCRIPT="$ROOT_DIR/scripts/detect_hardware.sh"
SYSTEM_PROFILE_FILE="$ROOT_DIR/.vtuber-system-profile.json"

SKIP_KOKORO=0
for arg in "$@"; do
  case "$arg" in
    --sem-kokoro|--skip-kokoro)
      SKIP_KOKORO=1
      ;;
  esac
done

echo "========================================================"
echo "  Instalador portátil - IA VTuber (Linux)"
echo "========================================================"
echo ""
echo "Pasta do projeto: $ROOT_DIR"
echo "Versão fixada do Kokoro-FastAPI: $KOKORO_TAG (Python $PYTHON_VERSION)"
echo ""

# Garante pasta modular (sem instalar módulos pesados por padrão)
mkdir -p "$MODULES_DIR"

# Detecta hardware (não-fatal)
DISK_FREE_GB=""
if [ -f "$HARDWARE_SCRIPT" ]; then
  bash "$HARDWARE_SCRIPT" >/dev/null 2>&1 || true
  if [ -f "$SYSTEM_PROFILE_FILE" ]; then
    DISK_FREE_GB="$(grep -oE '"diskFreeGb":[[:space:]]*[0-9.]+' "$SYSTEM_PROFILE_FILE" | head -n 1 | awk -F: '{gsub(/[[:space:]]/, "", $2); print $2}' || true)"
    CPU_SUMMARY="$(grep -oE '"model":[[:space:]]*"[^"]*"' "$SYSTEM_PROFILE_FILE" | head -n 1 | sed 's/.*"model":[[:space:]]*"//;s/"$//' || true)"
    RAM_SUMMARY="$(grep -oE '"totalGb":[[:space:]]*[0-9.]+' "$SYSTEM_PROFILE_FILE" | head -n 1 | awk -F: '{gsub(/[[:space:]]/, "", $2); print $2}' || true)"
    echo "[HARDWARE] CPU: ${CPU_SUMMARY:-Desconhecido} | RAM: ${RAM_SUMMARY:-?} GB | Disco livre: ${DISK_FREE_GB:-?} GB"
    echo ""
  fi
fi

if [ "$SKIP_KOKORO" -eq 0 ] && [ -n "$DISK_FREE_GB" ]; then
  LOW_DISK="$(awk -v d="$DISK_FREE_GB" 'BEGIN { print (d > 0 && d < 5.0) ? 1 : 0 }')"
  if [ "$LOW_DISK" -eq 1 ]; then
    echo "[AVISO] Espaço livre em disco baixo (${DISK_FREE_GB} GB). O Kokoro-FastAPI local precisa de cerca de 4-5 GB."
    read -r -p "Deseja pular a instalação do Kokoro local e usar voz em nuvem? (s/N): " CONFIRM_SKIP
    if [[ "$CONFIRM_SKIP" =~ ^[Ss]$ ]]; then
      SKIP_KOKORO=1
    fi
  fi
fi

# Garante ~/.local/bin no PATH para o uv
export PATH="$HOME/.local/bin:$PATH"

# 1. Verificar pré-requisitos
MISSING=()
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  MISSING+=("nodejs/npm")
fi
if [ "$SKIP_KOKORO" -eq 0 ]; then
  command -v uv >/dev/null 2>&1 || MISSING+=("uv")
  command -v curl >/dev/null 2>&1 || MISSING+=("curl")
  command -v tar >/dev/null 2>&1 || MISSING+=("tar")
fi

if [ "${#MISSING[@]}" -gt 0 ]; then
  echo "[!] Pré-requisitos faltando no sistema: ${MISSING[*]}"
  echo ""
  echo "O instalador pode tentar instalar esses programas agora:"
  echo "  - nodejs/npm, espeak-ng, curl e tar pelo gerenciador de pacotes do sistema (apt/dnf/pacman)"
  echo "  - uv pelo instalador oficial da Astral (https://astral.sh/uv)"
  echo ""
  read -r -p "Deseja instalar os pré-requisitos faltando no sistema? (s/N): " CONFIRM_SYS
  if [[ ! "$CONFIRM_SYS" =~ ^[Ss]$ ]]; then
    echo "Instalação cancelada. Instale manualmente (${MISSING[*]}) e rode ./instalar.sh novamente."
    exit 1
  fi

  if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1 || ! command -v curl >/dev/null 2>&1 || ! command -v tar >/dev/null 2>&1; then
    if command -v apt-get >/dev/null 2>&1; then
      sudo apt-get update && sudo apt-get install -y nodejs npm espeak-ng curl tar
    elif command -v dnf >/dev/null 2>&1; then
      sudo dnf install -y nodejs npm espeak-ng curl tar
    elif command -v pacman >/dev/null 2>&1; then
      sudo pacman -S --noconfirm nodejs npm espeak-ng curl tar
    else
      echo "[ERRO] Gerenciador de pacotes não reconhecido. Instale Node.js LTS, curl e tar manualmente."
      exit 1
    fi
  fi

  if ! command -v uv >/dev/null 2>&1; then
    curl -LsSf https://astral.sh/uv/install.sh | sh
    export PATH="$HOME/.local/bin:$PATH"
  fi
fi

# 2. Instalar dependências do app
echo ""
echo "[1/4] Instalando dependências do app React/VRM..."
cd "$APP_DIR"
if [ -f "package-lock.json" ] && [ ! -d "node_modules" ]; then
  npm ci
else
  npm install
fi

if [ "$SKIP_KOKORO" -eq 1 ]; then
  echo ""
  echo "[INFO] Instalação do Kokoro-FastAPI local pulada (--sem-kokoro ou espaço em disco)."
  echo "       Você poderá usar voz em nuvem ou rodar ./instalar.sh depois para adicionar o Kokoro."
  if [ -f "$HARDWARE_SCRIPT" ]; then
    bash "$HARDWARE_SCRIPT" >/dev/null 2>&1 || true
  fi
  echo ""
  echo "========================================================"
  echo "  Instalação concluída com sucesso! (sem Kokoro local)"
  echo "  Para iniciar o app, execute: ./iniciar.sh"
  echo "========================================================"
  exit 0
fi

# 3. Baixar Kokoro-FastAPI na versão fixada
echo ""
echo "[2/4] Preparando Kokoro-FastAPI ($KOKORO_TAG) em kokoro-fastapi/..."
KOKORO_PREPARED=0
if [ -f "$KOKORO_DIR/pyproject.toml" ]; then
  if [ -d "$KOKORO_DIR/.git" ]; then
    KOKORO_PREPARED=1
  elif [ -f "$KOKORO_VERSION_FILE" ] && [ "$(tr -d '[:space:]' < "$KOKORO_VERSION_FILE")" = "$KOKORO_TAG" ]; then
    KOKORO_PREPARED=1
  fi
fi

if [ "$KOKORO_PREPARED" -eq 1 ]; then
  echo "[OK] Kokoro-FastAPI $KOKORO_TAG já preparado em kokoro-fastapi/."
else
  TMP_DIR="$(mktemp -d "$ROOT_DIR/.tmp-kokoro-XXXXXX")"
  trap 'rm -rf "$TMP_DIR"' EXIT
  TARBALL="$TMP_DIR/kokoro-fastapi.tar.gz"
  EXTRACT_DIR="$TMP_DIR/extracted"
  mkdir -p "$EXTRACT_DIR"

  echo "Baixando arquivo oficial do Kokoro-FastAPI ($KOKORO_TAG)..."
  curl -fsSL "$KOKORO_TARBALL_URL" -o "$TARBALL"
  tar -xzf "$TARBALL" -C "$EXTRACT_DIR"

  EXTRACTED_SRC=""
  for candidate in "$EXTRACT_DIR"/*; do
    if [ -d "$candidate" ] && [ -f "$candidate/pyproject.toml" ]; then
      EXTRACTED_SRC="$candidate"
      break
    fi
  done

  if [ -z "$EXTRACTED_SRC" ]; then
    echo "[ERRO] Arquivo do Kokoro-FastAPI extraído sem pyproject.toml."
    exit 1
  fi

  for rel in "pyproject.toml" "api/src/main.py" "docker/scripts/download_model.py"; do
    if [ ! -f "$EXTRACTED_SRC/$rel" ]; then
      echo "[ERRO] Arquivo obrigatório ausente no pacote do Kokoro-FastAPI: $rel"
      exit 1
    fi
  done

  PRESERVED_VENV=""
  if [ -d "$KOKORO_DIR" ]; then
    if [ -d "$KOKORO_DIR/.venv" ]; then
      PRESERVED_VENV="$TMP_DIR/preserved-venv"
      mv "$KOKORO_DIR/.venv" "$PRESERVED_VENV"
    fi
    rm -rf "$KOKORO_DIR"
  fi

  mv "$EXTRACTED_SRC" "$KOKORO_DIR"
  if [ -n "$PRESERVED_VENV" ] && [ -d "$PRESERVED_VENV" ]; then
    mv "$PRESERVED_VENV" "$KOKORO_DIR/.venv"
  fi

  printf '%s' "$KOKORO_TAG" > "$KOKORO_VERSION_FILE"
  rm -rf "$TMP_DIR"
  trap - EXIT
fi

# 4. Detectar GPU NVIDIA ou fallback CPU
DEVICE_MODE="cpu"
if command -v nvidia-smi >/dev/null 2>&1 && nvidia-smi >/dev/null 2>&1; then
  DEVICE_MODE="gpu"
  echo "[OK] GPU NVIDIA detectada. Instalando Kokoro com suporte CUDA (GPU)."
else
  echo "[INFO] GPU NVIDIA não detectada. Instalando Kokoro em modo CPU."
fi
printf '%s\n' "$DEVICE_MODE" > "$KOKORO_DIR/.vtuber-device"

# 5. Criar ambiente virtual Python 3.12 com uv e instalar dependências
echo ""
echo "[3/4] Criando ambiente Python $PYTHON_VERSION e instalando dependências do Kokoro ($DEVICE_MODE)..."
cd "$KOKORO_DIR"
if [ ! -x ".venv/bin/python" ]; then
  uv venv --python "$PYTHON_VERSION" .venv
fi
uv sync --python "$PYTHON_VERSION" --extra "$DEVICE_MODE" --no-dev

# 6. Baixar modelo Kokoro-82M v1.0
echo ""
echo "[4/4] Baixando modelo Kokoro-82M v1.0 e vozes (inclui pf_dora pt-BR)..."
rm -f "$KOKORO_DIR/api/src/models/v1_0"/*.download
PYTHONUTF8=1 .venv/bin/python docker/scripts/download_model.py --output api/src/models/v1_0

if [ -f "$HARDWARE_SCRIPT" ]; then
  bash "$HARDWARE_SCRIPT" >/dev/null 2>&1 || true
fi

echo ""
echo "========================================================"
echo "  Instalação concluída com sucesso!"
echo "  Modo do Kokoro: $DEVICE_MODE"
echo "  Para iniciar tudo, execute: ./iniciar.sh"
echo "========================================================"
