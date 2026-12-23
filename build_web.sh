#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIST_DIR="$PROJECT_ROOT/dist"
DEPS_DIR="$PROJECT_ROOT/.deps"
IMGUI_DIR="$DEPS_DIR/imgui"
IMGUI_TAG="v1.91.9b"
INDEX_SHELL_FILE="$PROJECT_ROOT/web/index.html"
RAYMARCHER_SHELL_FILE="$PROJECT_ROOT/web/raymarcher.html"

mkdir -p "$DIST_DIR"

if ! command -v em++ >/dev/null 2>&1; then
  if [ -f "$PROJECT_ROOT/emsdk/emsdk_env.sh" ]; then
    # Auto-load project-local emsdk path.
    # shellcheck source=/dev/null
    source "$PROJECT_ROOT/emsdk/emsdk_env.sh" >/dev/null 2>&1 || true
  elif [ -f "$HOME/emsdk/emsdk_env.sh" ]; then
    # Auto-load common emsdk path.
    # shellcheck source=/dev/null
    source "$HOME/emsdk/emsdk_env.sh" >/dev/null 2>&1 || true
  fi
fi

if ! command -v em++ >/dev/null 2>&1; then
  echo "Erreur: em++ introuvable." >&2
  echo "Active Emscripten dans ce terminal puis relance:" >&2
  echo "  source /chemin/vers/emsdk/emsdk_env.sh" >&2
  echo "Verification:" >&2
  echo "  em++ --version" >&2
  exit 127
fi

if [ ! -d "$IMGUI_DIR" ]; then
  if ! command -v git >/dev/null 2>&1; then
    echo "Erreur: git introuvable pour telecharger Dear ImGui." >&2
    exit 127
  fi

  mkdir -p "$DEPS_DIR"
  echo "Telechargement Dear ImGui ($IMGUI_TAG)..."
  git clone --depth 1 --branch "$IMGUI_TAG" https://github.com/ocornut/imgui.git "$IMGUI_DIR"
fi

if [ ! -f "$INDEX_SHELL_FILE" ]; then
  echo "Erreur: shell Emscripten introuvable: $INDEX_SHELL_FILE" >&2
  exit 1
fi

if [ ! -f "$RAYMARCHER_SHELL_FILE" ]; then
  echo "Erreur: shell Raymarcher introuvable: $RAYMARCHER_SHELL_FILE" >&2
  exit 1
fi

em++ \
  "$PROJECT_ROOT/src/main.cpp" \
  "$IMGUI_DIR/imgui.cpp" \
  "$IMGUI_DIR/imgui_draw.cpp" \
  "$IMGUI_DIR/imgui_tables.cpp" \
  "$IMGUI_DIR/imgui_widgets.cpp" \
  "$IMGUI_DIR/backends/imgui_impl_glfw.cpp" \
  "$IMGUI_DIR/backends/imgui_impl_opengl3.cpp" \
  -I"$IMGUI_DIR" \
  -I"$IMGUI_DIR/backends" \
  -DIMGUI_IMPL_OPENGL_ES3 \
  -std=c++20 \
  -O3 \
  -sUSE_GLFW=3 \
  -sFULL_ES3=1 \
  -sMIN_WEBGL_VERSION=2 \
  -sMAX_WEBGL_VERSION=2 \
  -sALLOW_MEMORY_GROWTH=1 \
  -sASSERTIONS=1 \
  --embed-file "$PROJECT_ROOT/src/shaders@/shaders" \
  --shell-file "$INDEX_SHELL_FILE" \
  -o "$DIST_DIR/index.html"

echo "Build termine: $DIST_DIR/index.html"

em++ \
  "$PROJECT_ROOT/src/main.cpp" \
  "$IMGUI_DIR/imgui.cpp" \
  "$IMGUI_DIR/imgui_draw.cpp" \
  "$IMGUI_DIR/imgui_tables.cpp" \
  "$IMGUI_DIR/imgui_widgets.cpp" \
  "$IMGUI_DIR/backends/imgui_impl_glfw.cpp" \
  "$IMGUI_DIR/backends/imgui_impl_opengl3.cpp" \
  -I"$IMGUI_DIR" \
  -I"$IMGUI_DIR/backends" \
  -DIMGUI_IMPL_OPENGL_ES3 \
  -std=c++20 \
  -O3 \
  -sUSE_GLFW=3 \
  -sFULL_ES3=1 \
  -sMIN_WEBGL_VERSION=2 \
  -sMAX_WEBGL_VERSION=2 \
  -sALLOW_MEMORY_GROWTH=1 \
  -sASSERTIONS=1 \
  --embed-file "$PROJECT_ROOT/src/shaders@/shaders" \
  --shell-file "$RAYMARCHER_SHELL_FILE" \
  -o "$DIST_DIR/raymarcher.html"

echo "Page raymarcher disponible: $DIST_DIR/raymarcher.html"

if [ -f "$PROJECT_ROOT/web/raytracer.html" ]; then
  cp "$PROJECT_ROOT/web/raytracer.html" "$DIST_DIR/raytracer.html"
  echo "Page raytracer copiee: $DIST_DIR/raytracer.html"
fi

if [ -f "$PROJECT_ROOT/web/raytracer.js" ]; then
  cp "$PROJECT_ROOT/web/raytracer.js" "$DIST_DIR/raytracer.js"
fi

# Copy stylesheets and static image assets referenced by HTML pages.
for asset in "$PROJECT_ROOT"/web/*.{css,png,jpg,jpeg,gif,webp,svg}; do
  if [ -f "$asset" ]; then
    cp "$asset" "$DIST_DIR/"
  fi
done
