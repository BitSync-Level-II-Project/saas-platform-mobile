# SiteTrace Mobile

SiteTrace is a field operations platform for managing warehouses, assigning work, collecting structured data, and reviewing results. This repository contains the worker app built with Expo, Expo Router, React Native, and TypeScript. It is designed to use the same SiteTrace API as the web workspace.

| Repository | Role | Integration branch |
| --- | --- | --- |
| [SiteTrace Web](https://github.com/BitSync-Level-II-Project/saas-platform-web) | Browser workspace for managers and supervisors | `chore/web-foundation` |
| [SiteTrace API](https://github.com/BitSync-Level-II-Project/saas-platform-api) | Shared backend and PostgreSQL database | `chore/api-foundation` |
| [SiteTrace Mobile](https://github.com/BitSync-Level-II-Project/saas-platform-mobile) | Worker task and form capture app | `main` |

## What works today

The worker demo uses tasks and form versions supplied by the app. The demo runs without a backend.

- Sign in to the demo workspace, view your assigned tasks, and review your captured answers on the device.
- Scan a barcode on a supported device or enter the code manually.
- Capture photo evidence on a supported device. Forms marked as requiring a photo block review until evidence is provided.
- Resume native drafts after closing the app. Draft records use SQLite-backed storage; saved photographs are copied into the app's local documents directory.
- Retry a simulated submission with the same attempt ID and payload, and display its local confirmation.

Demo confirmations stay on the device. Authenticated task retrieval, live submissions, server receipts, photo upload, and synchronization across devices are not available in this build. The [worker mobile API contract](https://github.com/BitSync-Level-II-Project/saas-platform-api/blob/chore/api-foundation/docs/worker-mobile-api-contract.md) describes the planned integration.

## Run locally

**Prerequisites:** Git, Node.js 24 (see [`.nvmrc`](./.nvmrc)), npm, and a supported client for the project's Expo SDK. The repository uses Expo SDK 58.

```bash
git clone https://github.com/BitSync-Level-II-Project/saas-platform-mobile.git
cd saas-platform-mobile
npm ci
```

Choose a way to run the app:

| Target | Command | What to expect |
| --- | --- | --- |
| Installed development build | `npm run start -- --dev-client` | Start Metro, then open the project from the development build on your device or emulator. |
| Android from source | `npm run android` | Build and run the native app with the Android SDK and a configured emulator or connected device. |
| iOS from source | `npm run ios` | Build and run on macOS with Xcode installed. |
| Browser preview | `npm run web` | Inspect screens and manual barcode entry. Storage is in memory; use a native device to verify persistence, scanning, and photo capture. |

For native verification, use a [development build](https://docs.expo.dev/develop/development-builds/use-development-builds/) that matches the project. Rebuild it when native dependencies or config plugins change. Use the project's [Expo SDK documentation](https://docs.expo.dev/versions/v58.0.0/) and [`AGENTS.md`](./AGENTS.md) before changing native features.

### API configuration for future integration

[`.env.example`](./.env.example) reserves `EXPO_PUBLIC_API_URL`. It is not required by the current demo and setting it does not activate live submissions. The example uses `http://10.0.2.2:3000/api/v1` for the Android Studio emulator. When testing the future integration on a physical phone, use a development API address reachable from that phone instead of the phone's `localhost`. Treat `EXPO_PUBLIC_*` values as public configuration.

## Project layout

| Path | Purpose |
| --- | --- |
| [`src/app/`](./src/app) | Expo Router screens for worker sign-in, the assigned task list, task details, and capture |
| [`src/features/worker/`](./src/features/worker) | Form capture, validation, review, and local attempt workflow |
| [`src/features/worker/worker-offline-store.native.ts`](./src/features/worker/worker-offline-store.native.ts) | Native SQLite and photo storage |
| [`src/features/worker/worker-offline-store.ts`](./src/features/worker/worker-offline-store.ts) | In-memory browser preview storage |
| [`test/`](./test) | Automated worker form and local storage tests |
| [`app.json`](./app.json) | Expo settings and native plugin configuration |

## Verify a change

```bash
npm run check
npm run lint
npm run test:worker
```

On Windows PowerShell, use `npm.cmd` if the PowerShell wrapper is blocked. The [mobile CI workflow](./.github/workflows/ci.yml) runs type checking, lint, and worker tests for changes targeting `main`.

### Worker demo on Android (SCRUM-116)

Use a development build with Metro running in development mode. The demo login is disabled in production bundles and when `EXPO_PUBLIC_WORKER_MODE=live`.

From `chore/mobile-foundation` on Windows, connect an Android phone with USB debugging enabled. Accept the phone's debugging prompt and check that `adb devices` reports it as `device`. With the Android SDK configured, run:

```powershell
npm.cmd ci
adb devices
npm.cmd run android
```

If the matching development build is already installed, run `npm.cmd run start -- --dev-client` and open the project from the development build. Keep Metro reachable when you reopen the app. Use a phone with fresh demo records to see **Start capture**. If a task already has a draft, **Resume draft** opens it.

1. On **Worker sign-in**, check for **Demo workspace**. Enter `kavindu@example.test` with an incorrect password and verify that sign-in stays on screen and shows a generic error. Sign in with the fictional password `WorkerDemo42!`. **My tasks** should greet Kavindu and show **Morning equipment check** as **Assigned** and **Loading bay inspection** as **In progress**.
2. Open **Morning equipment check** and tap **Start capture**. Confirm **Equipment inspection · v3**. Tap **Review answers** with the required fields empty and check that the form shows validation errors.
3. Open **Scan barcode**, tap **Allow camera**, deny the permission, and choose **Back to manual entry**. Enter equipment code `DEMO-001`, choose **Good**, enter temperature `28`, and enter note `Stand check`. Tap **Save draft** and wait for **Saved on this device**. Go back to **My tasks** and confirm that **Saved draft** appears alongside **Assigned**.
4. Force-stop the app without clearing its storage, then reopen it with Metro still running. Sign in again, open **Morning equipment check**, and tap **Resume draft** and **Review answers**. Verify all four values match. Local answer review is the walkthrough's completion point. **Simulate submission** is optional and keeps its result on the device.
5. Open **Loading bay inspection**, choose **Yes**, and tap **Review answers**. Check that the missing photo blocks review. Tap **Take photo**, grant Camera permission (use Android's app permission settings if needed), and tap **Capture photo**, then **Save draft**. Force-stop and reopen again, then sign in and resume the loading bay draft. Confirm the photo and **Yes** survive and **Review answers** opens.
6. Return to **My tasks**, tap **Sign out**, and press Android Back. Verify that protected content does not reappear. Open the capture link below while signed out and confirm the sign-in screen appears. Sign in and run the second link. Confirm **Task unavailable** offers **Back to My tasks** and displays no form or saved record.

```powershell
adb shell am force-stop com.anonymous.saasplatformmobile
# Reopen from the launcher for the restart checks.
adb shell am start -W -a android.intent.action.VIEW -d "saasplatformmobile:///tasks/equipment-check/capture" -p com.anonymous.saasplatformmobile
adb shell am start -W -a android.intent.action.VIEW -d "saasplatformmobile:///tasks/unassigned-check/capture" -p com.anonymous.saasplatformmobile
```

Record the phone model, date, build revision, and observed results. Capture the journey from sign-in through reopened draft review.

## Contribute

Use the existing mobile branch for your work (for example, `chore/mobile-foundation`) and open reviewed PRs against `main`. Link the Jira issue, document automated checks, and record the device or emulator used. Distinguish demo or fixture results from results verified against the shared API.

- [BitSync Jira board](https://gunasekarapdvp.atlassian.net/jira/software/projects/SCRUM/boards/1)
- [Repository license](./LICENSE)
