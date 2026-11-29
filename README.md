# Aawaz Khata — Android (Expo, TypeScript)

Voice-first udhaar ledger for kirana shops. This app owns **no database** —
a separate web app owns the central DB; this app reads/writes only through
its REST API (see [docs/API_CONTRACT.md](docs/API_CONTRACT.md)).

> Requires a **development build** (NOT Expo Go): `expo-speech-recognition`
> and `expo-audio` need native code.

## 1. Install

```bash
npm install
cp .env.example .env   # then edit EXPO_PUBLIC_API_BASE_URL
```

Server URL values:

| Where the server runs | URL to use |
|---|---|
| Mock / web on this PC, app in Android emulator | `http://10.0.2.2:3000` |
| Real phone + laptop on same Wi-Fi | `http://<laptop-LAN-IP>:3000` |
| Deployed | `https://<your-domain>` |

The URL can also be changed at runtime in **Settings → Server URL** (stored
in AsyncStorage) with a **Test connection** button (`GET /api/health`).
Cleartext HTTP is allowed in dev/preview builds only; production requires HTTPS.

## 2. Run the mock server (before the real API is ready)

```bash
npm run mock
# mock-server on http://localhost:3000
```

Demo login: shop `demo`, owner PIN `1234`, helper PIN `0000`.

### Android native build: use `npm run build:android` (Windows)

The NDK's bundled ninja (1.10.2 via CMake 3.22.1) cannot create object
directories once the absolute project path passes ~260 chars. This project
often lives under a path with spaces (`.../KhataBook App/App`), which trips
it (`ninja: error: mkdir(...): No such file or directory` in
`react-native-reanimated` / codegen CMake steps; the Gradle problems-report
only shows unrelated deprecation warnings).

Fix applied:
- `npm run build:android` (`build-android.bat`) mirrors sources to the short
  path `C:\AK`, builds there, and copies `app-debug.apk` back.
- The SDK's ninja was upgraded to **1.12.1**
  (`%LOCALAPPDATA%\Android\Sdk\cmake\3.22.1\bin\ninja.exe`, old binary kept
  as `ninja.exe.bak`) — required even on the short path for the
  `react_codegen_rngesturehandler` object dir.
- `npx expo run:android` works only if the project itself is already on a
  short, space-free path.

## 3. Build & run on Android

```bash
npx expo prebuild
npm run build:android   # builds via C:\AK, copies app-debug.apk back here
```

Or, if the project is on a short space-free path, the standard command works:

```bash
npx expo run:android        # development build on device/emulator
```

Installable APK via EAS:

```bash
eas build -p android --profile preview
```

`eas.json` provides `development` and `preview` profiles (plus production).

## 4. Verify the real server matches the contract

```bash
npm run check:api -- http://10.0.2.2:3000
# PASS/FAIL table per endpoint
```

Point the app at the real server by changing only the Server URL in Settings.

## 5. Tests / typecheck

```bash
npm test          # Jest: api client, reducer, outbox, components
npx tsc --noEmit
```

## Screens

Login → Home (mic, today's totals, chips, demo) → Confirm card → Customers →
Ledger (balance, credit-limit bar, promise date, WhatsApp reminder link) →
Dues → Daily summary → Stock → Settings → About. Connection dot: green /
amber / red.

## Demo mode

Tap **▶ Demo** on Home: fetches `GET /api/demo/script` (bundled fallback of
8 utterances) and plays each through the real pipeline — parse → confirm →
save → speak — including two-Suresh disambiguation, sau/saath choice, undo
and daily summary.

## Offline

Airplane mode: cached lists show "पुराना डेटा"; the keypad queue stores
confirmed entries with idempotency keys ("sync pending") and syncs in order
on reconnect with no duplicates.
