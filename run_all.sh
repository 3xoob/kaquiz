#!/usr/bin/env bash
set -euo pipefail

# ----------------------------
# Config (edit if needed)
# ----------------------------
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT/backend"
MOBILE_DIR="$ROOT/mobile"

ADDR=":8080"
JWT_SECRET="dev-secret-change"
DB_PATH="./backend/data/app.db"
API_BASE_URL="http://10.0.2.2:8080/api"
APP_PACKAGE="com.anonymous.kaquiz"
EXPO_PORT="8081"

AVD_1="Medium_Phone_API_36.1"
AVD_2="Pixel_6_API_34_2"
DEV_1="emulator-5554"
DEV_2="emulator-5556"

LOG_DIR="$ROOT/.run-logs"
mkdir -p "$LOG_DIR"
PID_DIR="$ROOT/.run-pids"
mkdir -p "$PID_DIR"

# ----------------------------
# Helpers
# ----------------------------
require_cmd() {
  command -v "$1" >/dev/null 2>&1 || {
    printf 'Missing required command: %s\n' "$1"
    exit 1
  }
}

is_device_connected() {
  adb devices | awk 'NR>1 {print $1}' | grep -qx "$1"
}

wait_for_boot() {
  local dev="$1"
  printf 'Waiting for %s to finish booting...\n' "$dev"
  adb -s "$dev" wait-for-device >/dev/null 2>&1 || true
  for _ in $(seq 1 120); do
    local boot
    boot="$(adb -s "$dev" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')"
    if [[ "$boot" == "1" ]]; then
      printf '%s is booted.\n' "$dev"
      return 0
    fi
    sleep 2
  done
  printf 'Timeout waiting for %s boot.\n' "$dev"
  return 1
}

avd_exists() {
  emulator -list-avds | grep -qx "$1"
}

ensure_env_files() {
  if [[ ! -f "$ROOT/.env" ]]; then
    cat > "$ROOT/.env" <<EOF
ADDR=$ADDR
JWT_SECRET=$JWT_SECRET
DB_PATH=$DB_PATH
EXPO_PUBLIC_API_BASE_URL=$API_BASE_URL
EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID=
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=
EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=
EOF
    printf 'Created %s/.env\n' "$ROOT"
  fi

  if [[ ! -f "$MOBILE_DIR/.env" ]]; then
    cat > "$MOBILE_DIR/.env" <<EOF
EXPO_PUBLIC_API_BASE_URL=$API_BASE_URL
EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID=
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=
EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=
EOF
    printf 'Created %s/.env\n' "$MOBILE_DIR"
  fi
}

install_and_launch_on_device() {
  local dev="$1"
  local apk_path="$2"
  local install_output

  printf 'Installing APK on %s...\n' "$dev"
  install_output="$(adb -s "$dev" install -r "$apk_path" 2>&1 || true)"

  if [[ "$install_output" != *"Success"* ]]; then
    if [[ "$install_output" == *"INSTALL_FAILED_INSUFFICIENT_STORAGE"* ]]; then
      printf 'Insufficient storage on %s. Trying cleanup and reinstall...\n' "$dev"
      adb -s "$dev" uninstall "$APP_PACKAGE" >/dev/null 2>&1 || true
      adb -s "$dev" shell pm trim-caches 512M >/dev/null 2>&1 || true
      install_output="$(adb -s "$dev" install -r "$apk_path" 2>&1 || true)"
    fi
  fi

  if [[ "$install_output" != *"Success"* ]]; then
    printf 'Install failed on %s\n' "$dev"
    printf '%s\n' "$install_output"
    printf 'Storage status on %s:\n' "$dev"
    adb -s "$dev" shell df -h /data || true
    return 1
  fi

  printf 'Launching app on %s...\n' "$dev"
  adb -s "$dev" shell monkey -p "$APP_PACKAGE" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || true
}

save_pid() {
  local name="$1"
  local pid="$2"
  printf '%s\n' "$pid" > "$PID_DIR/$name.pid"
}

stop_listener_on_port() {
  local port="$1"
  if ! ss -ltn "sport = :$port" | grep -q LISTEN; then
    return 0
  fi

  local pid
  pid="$(ss -ltnp "sport = :$port" | grep -o 'pid=[0-9]\+' | head -n 1 | cut -d= -f2 || true)"
  if [[ -n "$pid" ]]; then
    printf 'Port %s is in use by PID %s. Stopping it...\n' "$port" "$pid"
    kill "$pid" 2>/dev/null || true
    sleep 1
  fi

  if ss -ltn "sport = :$port" | grep -q LISTEN; then
    printf 'Port %s is still busy. Please free it and rerun.\n' "$port"
    exit 1
  fi
}

# ----------------------------
# Preconditions
# ----------------------------
require_cmd go
require_cmd npm
require_cmd npx
require_cmd adb
require_cmd emulator
require_cmd ss
ensure_env_files

if ! avd_exists "$AVD_1"; then
  printf 'AVD_1 does not exist: %s\n' "$AVD_1"
  printf 'Available AVDs:\n'
  emulator -list-avds
  exit 1
fi

if ! avd_exists "$AVD_2"; then
  printf 'AVD_2 does not exist: %s\n' "$AVD_2"
  printf 'Available AVDs:\n'
  emulator -list-avds
  exit 1
fi

# ----------------------------
# Start backend (or reuse existing)
# ----------------------------
BACKEND_PORT="${ADDR#:}"
if ss -ltn "sport = :$BACKEND_PORT" | grep -q LISTEN; then
  EXISTING_BACKEND_PID="$(ss -ltnp "sport = :$BACKEND_PORT" | grep -o 'pid=[0-9]\+' | head -n 1 | cut -d= -f2 || true)"
  printf 'Backend already running on %s (PID: %s). Reusing existing process.\n' "$ADDR" "${EXISTING_BACKEND_PID:-unknown}"
  if [[ -n "$EXISTING_BACKEND_PID" ]]; then
    printf 'To stop it manually: kill %s\n' "$EXISTING_BACKEND_PID"
  fi
  rm -f "$PID_DIR/backend.pid"
else
  printf 'Starting backend...\n'
  (
    cd "$BACKEND_DIR"
    ADDR="$ADDR" JWT_SECRET="$JWT_SECRET" DB_PATH="$DB_PATH" \
      go run ./cmd/server > "$LOG_DIR/backend.log" 2>&1
  ) &
  BACKEND_PID=$!
  save_pid backend "$BACKEND_PID"
  printf 'Backend PID: %s (log: %s/backend.log)\n' "$BACKEND_PID" "$LOG_DIR"
  sleep 2
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
    printf 'Backend failed to start. Check %s/backend.log\n' "$LOG_DIR"
    exit 1
  fi
fi

# ----------------------------
# Start emulators (if needed)
# ----------------------------
if ! is_device_connected "$DEV_1"; then
  printf 'Starting %s on %s...\n' "$AVD_1" "$DEV_1"
  nohup emulator -avd "$AVD_1" -port 5554 > "$LOG_DIR/$DEV_1.log" 2>&1 &
  save_pid "$DEV_1" "$!"
else
  printf '%s already connected.\n' "$DEV_1"
fi

if ! is_device_connected "$DEV_2"; then
  printf 'Starting %s on %s...\n' "$AVD_2" "$DEV_2"
  nohup emulator -avd "$AVD_2" -port 5556 > "$LOG_DIR/$DEV_2.log" 2>&1 &
  save_pid "$DEV_2" "$!"
else
  printf '%s already connected.\n' "$DEV_2"
fi

wait_for_boot "$DEV_1"
wait_for_boot "$DEV_2"

printf 'Connected devices:\n'
adb devices

# ----------------------------
# Mobile deps + Metro
# ----------------------------
printf 'Installing mobile dependencies...\n'
cd "$MOBILE_DIR"
npm install

printf 'Starting Expo Metro...\n'
stop_listener_on_port "$EXPO_PORT"
EXPO_PUBLIC_API_BASE_URL="$API_BASE_URL" \
  nohup npx expo start --clear --dev-client --scheme kaquiz --port "$EXPO_PORT" > "$LOG_DIR/expo.log" 2>&1 &
EXPO_PID=$!
save_pid expo "$EXPO_PID"
printf 'Expo PID: %s on port %s (log: %s/expo.log)\n' "$EXPO_PID" "$EXPO_PORT" "$LOG_DIR"

sleep 5

# ----------------------------
# Build once, install/run on both emulators
# ----------------------------
printf 'Building Android debug APK...\n'
(
  cd "$MOBILE_DIR/android"
  ./gradlew app:assembleDebug > "$LOG_DIR/gradle-build.log" 2>&1
)

APK_PATH="$MOBILE_DIR/android/app/build/outputs/apk/debug/app-debug.apk"
if [[ ! -f "$APK_PATH" ]]; then
  printf 'APK not found at %s\n' "$APK_PATH"
  printf 'See gradle log: %s/gradle-build.log\n' "$LOG_DIR"
  exit 1
fi

install_and_launch_on_device "$DEV_1" "$APK_PATH"
install_and_launch_on_device "$DEV_2" "$APK_PATH"

printf '\nAll services started.\n'
printf 'Backend log: %s/backend.log\n' "$LOG_DIR"
printf 'Expo log:    %s/expo.log\n\n' "$LOG_DIR"
printf 'Gradle log:  %s/gradle-build.log\n\n' "$LOG_DIR"
printf 'Use Ctrl+C to stop log streaming (services keep running).\n'
printf 'To stop background services later:\n'
printf "  ./stop_all.sh\n"
printf 'Or run manually:\n'
printf "  kill \"\$(cat '$PID_DIR/backend.pid')\" 2>/dev/null || true\n"
printf "  kill \"\$(cat '$PID_DIR/expo.pid')\" 2>/dev/null || true\n"
printf "  adb -s '$DEV_1' emu kill 2>/dev/null || true\n"
printf "  adb -s '$DEV_2' emu kill 2>/dev/null || true\n"

printf '\nStreaming logs now...\n\n'
tail -n 80 -F "$LOG_DIR/backend.log" "$LOG_DIR/expo.log"
