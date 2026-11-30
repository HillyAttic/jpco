# JPCO Panel — mobile (Expo)

React Native client for https://jpcoca.in. The Next.js app stays the backend; this app
talks to its existing `/api/**` routes with the same Firebase Bearer tokens.

## Run

```bash
cd mobile
npm install
npx expo start        # scan the QR with Expo Go (SDK 58)
npx tsc --noEmit      # typecheck
```

From the repo root, `npx tsx mobile/scripts/check-document-html.ts` checks the PDF HTML rendering.

Optional `.env`:

```bash
EXPO_PUBLIC_API_URL=https://jpcoca.in   # default; no trailing slash
```

## How it works

- `src/lib/firebase.ts` — Firebase JS SDK with AsyncStorage persistence.
- `src/lib/api.ts` — `api.get/post/patch`; attaches `getIdToken()` and throws `ApiError`.
- `src/contexts/auth.tsx` — session + `role` from ID-token claims, profile from `/api/auth/profile`.
- `src/hooks/use-attendance.ts` — status, clock in/out, breaks, geolocation, last 14 days.
- `src/app/(tabs)/` — Home, Attendance, Tasks, Alerts, Profile.
- Stacked screens: task detail + comments, clients, leave, documents, team, vault.

Backend addition: `src/app/api/leave/types/route.ts` in the web app (leave type picker).

## Phase status

| Phase | What | Status |
|---|---|---|
| 0 | Backend on HTTPS, token auth verified | Done |
| 1 | Expo router, auth, role-gated nav, API client | Done |
| 2 | Employee core: attendance (geofenced), tasks, leave, alerts, profile | Done |
| 3 | Clients, team, vault; Kanban as list view | Done (board not ported) |
| 4 | Salary slips / relieving letters | Done — PDF built from slip JSON in `src/lib/pdf.ts` via `expo-print`, shared with `expo-sharing`. Admin password-manager screens stay web-only |
| 5 | Push, offline queue, release | Code done; needs credentials. Push tokens register through `/api/notifications/expo-token`; clock in/out queue offline in AsyncStorage and replay on refresh. `eas.json` is ready |

## Push setup (one-time)

1. `npx eas-cli login && npx eas-cli init` — writes `extra.eas.projectId`, which `src/lib/push.ts` requires.
2. Android: add `google-services.json` to `mobile/` and `android.googleServicesFile` in `app.json`.
3. iOS: `eas credentials` to upload the APNs key.
4. `npx eas-cli build --profile development` — Expo Go cannot receive remote push on Android.

## Release

```bash
npx eas-cli build --profile preview --platform android   # internal APK
npx eas-cli build --profile production --platform android
```
