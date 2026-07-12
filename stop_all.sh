#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PID_DIR="$ROOT/.run-pids"

stop_from_pidfile() {
  local name="$1"
  local pid_file="$PID_DIR/$name.pid"

  if [[ ! -f "$pid_file" ]]; then
    printf '%s pid file not found (%s)\n' "$name" "$pid_file"
    return 0
  fi

  local pid
  pid="$(cat "$pid_file")"
  if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
    kill "$pid" 2>/dev/null || true
    printf 'Stopped %s (PID %s)\n' "$name" "$pid"
  else
    printf '%s already stopped (PID %s)\n' "$name" "$pid"
  fi
}

stop_from_pidfile backend
stop_from_pidfile expo

adb -s emulator-5554 emu kill >/dev/null 2>&1 || true
adb -s emulator-5556 emu kill >/dev/null 2>&1 || true
printf 'Sent emulator shutdown to emulator-5554 and emulator-5556\n'
