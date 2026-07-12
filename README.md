# KaQuiz Friend Tracker

KaQuiz is a full-stack friend-tracking app with:
- a Go backend (REST API + SQLite)
- a React Native mobile app (Expo, Android-first)

Users can sign up, search friends by email, send/accept/decline invites, and see friends' last known location on a live map.

## Tech Stack

- **Backend:** Go, Chi router, SQLite (`modernc.org/sqlite`), JWT auth
- **Mobile:** React Native + Expo, TypeScript, React Navigation, Expo Location, WebView + Leaflet + OpenStreetMap

## Features

- Email authentication (`signup` / `login`)
- Google sign-in support (optional)
- Search users by email
- Send / accept / decline friend requests
- Friends list management (including delete)
- Live location upload every 5 seconds while app is active
- Map view showing friend markers + "You are here" pin
- User-friendly error messages and client-side action cooldowns for key buttons

## Project Structure

```text
kaquiz/
├── backend/
│   ├── cmd/server/            # API entrypoint
│   └── internal/              # handlers, db, middleware, services
├── mobile/
│   ├── src/
│   │   ├── screens/           # Login, Search, Requests, Friends, Map
│   │   ├── hooks/
│   │   └── api/
│   └── android/
├── swagger.yml                # API spec
├── run_all.sh                 # helper to run backend + mobile workflows
└── stop_all.sh
```

## Prerequisites

- Go 1.22+
- Node.js 20+ and npm
- Android Studio + SDK / emulator (or physical Android device with USB debugging)

## Environment

Use `.env.example` as the template.

### Root `.env`

```bash
# Physical device on same Wi-Fi:
EXPO_PUBLIC_API_BASE_URL=http://<YOUR_LAN_IP>:8080/api

# Optional Google OAuth IDs:
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=
EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID=
EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=
```

### Backend variables

- `ADDR` (default `:8080`)
- `JWT_SECRET` (default `dev-secret-change`)
- `DB_PATH` (default `./backend/data/app.db`)

## Quick Start

### 1) Run backend

```bash
cd backend
go mod tidy
go run ./cmd/server
```

### 2) Run mobile app

```bash
cd mobile
npm install
npx expo run:android
```

If testing on a physical phone, set `EXPO_PUBLIC_API_BASE_URL` to your machine LAN IP before running.

## API Overview

Base: `/api`

- `POST /auth/signup`
- `POST /auth/login`
- `PUT /users`
- `GET /users/search?email=...`
- `POST /invites/{user_id}`
- `GET /invites/{user_id}`
- `POST /invites/{user_id}/accept`
- `POST /invites/{user_id}/decline`
- `GET /friends`
- `DELETE /friends/{id}`
- `POST /locations`

See `swagger.yml` for the full schema.

## Functional Validation Checklist

- App launches and authenticates via email
- Two users can find each other by email
- Invite flow works (send, accept, decline)
- Accepted friend appears in `Friends`
- Friend can be deleted from `Friends`
- Location is sent every 5 seconds while app is active
- Friend last-known location is visible on `Map`

## Troubleshooting

- **`Cannot reach server` in app:** confirm backend is running and phone/emulator uses correct API URL.
- **Emulator can’t reach backend:** use `http://10.0.2.2:8080/api`.
- **Physical device can’t reach backend:** use `http://<LAN_IP>:8080/api` and ensure same Wi-Fi.
- **Map tiles not loading:** verify internet access on device (OpenStreetMap tiles are online).

## Notes

- This project uses OpenStreetMap (no Google Maps API key required).
- Local runtime files (`.run-logs`, `.run-pids`, SQLite db files, Android build outputs) are ignored by git.
