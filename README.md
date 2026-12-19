# SiteTrace Mobile

SiteTrace is a field operations platform for managing warehouses, assigning work, collecting structured data, and reviewing results. The worker app uses React Native Community CLI for Android builds. Expo SDK 58 supplies Router, Metro integration, camera, SQLite and file storage. It is designed to use the same SiteTrace API as the web workspace.

| Repository | Role | Integration branch |
| --- | --- | --- |
| [SiteTrace Web](https://github.com/BitSync-Level-II-Project/saas-platform-web) | Browser workspace for managers and supervisors | `chore/web-foundation` |
| [SiteTrace API](https://github.com/BitSync-Level-II-Project/saas-platform-api) | Shared backend and PostgreSQL database | `chore/api-foundation` |
| [SiteTrace Mobile](https://github.com/BitSync-Level-II-Project/saas-platform-mobile) | Worker task and form capture app | `chore/mobile-foundation` |

## What works today

The worker demo uses tasks and form versions supplied by the app. The demo runs without a backend.

- Sign in to the demo workspace, view your assigned tasks, and review your captured answers on the device.
- Scan a barcode on a supported device or enter the code manually.
- Capture photo evidence on a supported device. Forms marked as requiring a photo block review until evidence is provided.
- Resume native drafts after closing the app. Draft records use SQLite-backed storage; saved photographs are copied into the app's local documents directory.
- Retry a simulated submission with the same attempt ID and payload, and display its local confirmation.

Demo confirmations stay on the device. The regular app supports API login, assigned tasks and live submission with a saved pending request. A saved request does not make live login or the live task list available offline. Check [the API contract](https://github.com/BitSync-Level-II-Project/saas-platform-api/blob/chore/api-foundation/docs/worker-mobile-api-contract.md) before changing this flow.

## Standalone Android demo (SCRUM-125)

Use Node 24, JDK 17, Android SDK Platform 37 and Build Tools 37.0.0. Install the Android NDK 27.1.12297006 and CMake if Android Studio prompts. Connect one authorized USB debugging phone. Keep the computer online during the first build.

```powershell
npm.cmd ci
adb devices
npm.cmd run android:demo
```

The demo command builds for the connected device's CPU. Use `npm.cmd run apk:demo` for a standalone APK covering all configured architectures. On Windows, Gradle keeps CMake staging files under `GRADLE_USER_HOME/cxx` to avoid Ninja's path length limit.

Open **SiteTrace Worker Demo**. This internal app has its own ID, `com.anonymous.saasplatformmobile.demo`. It ignores the live API setting and uses sample data. It can run with USB disconnected, Metro stopped and airplane mode on. Existing Expo Go, development and regular installs keep their own data. Start a new sample draft here. Never clear an older app to test migration.

| Task | Command |
| --- | --- |
| Build the demo APK without a phone | `npm run apk:demo` |
| Install that APK manually | `adb install -r android/app/build/outputs/apk/demo/app-demo.apk` |
| Develop with hot reload | `npm start` in one terminal, then `npm run android` in another |
| Build the regular APK for live API tests | `npm run apk:release` |
| iOS development on macOS | `npm run ios` |
| Browser preview with temporary in-memory storage | `npm run web` |

For a regular live APK, set `$env:EXPO_PUBLIC_API_URL = 'https://YOUR-API-HOST/api/v1'` in PowerShell using a real reachable HTTPS host before building. Rebuild after changing it. Install `android/app/build/outputs/apk/release/app-release.apk` on the test device. Sign in with a test account and check a text-only assignment and receipt against the API. The ordinary release disables the fixture login. Without the URL, sign-in is unavailable. Never put secrets into EXPO_PUBLIC variables. The HTTP emulator address in .env.example is for local development.

Both APKs are for internal testing and use Android's local debug signing key. Keep that key on the same PC for updates. If Android reports a signature mismatch, preserve the installed app and recover the original signing key. Distribution signing is separate.

Android native files are tracked. The Expo config plugin in `plugins/withWorkerAndroid.js` generates the demo build type and label. Run `npx expo prebuild --platform android --no-install` only when updating native configuration in a clean working tree. Review generated changes. Keep signing keys and local SDK paths outside version control. iOS keeps the existing Expo workflow.

## Live worker check on Android (SCRUM-100)

Use only the team's test environment and synthetic answers. The test account maps to one worker. The regular app needs connectivity to sign in and load tasks. The offline demo remains a separate install.

1. In the web repository on `chore/web-foundation`, set `$env:VITE_API_URL` to the shared HTTPS API base ending in `/api/v1`. Run `npm.cmd ci` and `npm.cmd run dev -- --port 5173 --strictPort`. Open http://localhost:5173.
2. In **Templates**, create and publish a uniquely named test template with short text, number and yes/no fields. Select a site. Click **Assign**, choose an active site and location, set a future due date and check the test worker ID. Note the new task code. Site and location are assignment details. Skip location, date-time and photo form controls for this check.
3. From the Android CLI branch in the mobile repository, run the following in one PowerShell terminal. Replace the example URL with the same test API base. Keep credentials, tokens and private keys out of the app configuration.

```powershell
npm.cmd ci
$env:EXPO_PUBLIC_API_URL = "https://YOUR-API-HOST/api/v1"
npm.cmd run apk:release
# Continue only after BUILD SUCCESSFUL.
adb devices
adb install -r .\android\app\build\outputs\apk\release\app-release.apk
```

4. Open **SiteTrace Worker** and confirm **Live workspace**. Sign in with the test worker, refresh **My tasks**, and match the task code. Open **Start capture**, enter synthetic values, **Review answers**, and **Submit form** once. Record the submission and attempt IDs and check for **IN_REVIEW**.
5. Refresh **Collected data** on the web and check one record with matching answers. Restart the app online, sign in and confirm the same task is still in review.
6. For a separate retry check, use another new task. Disconnect after review, then submit. If the app shows a pending submission, reconnect and use **Retry submit**. After restart, sign in online and use **Retry pending submission** for the same task. Verify one server record. Pending storage starts when submitting. Unsaved edits, offline login, automatic sync and photo upload are outside this check.

Record the mobile revision, device model, Android version, test task code and result in SCRUM-100. Redact credentials and tokens from evidence.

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

On Windows PowerShell, use `npm.cmd` if the PowerShell wrapper is blocked. The [mobile CI workflow](./.github/workflows/ci.yml) runs type checking, lint, and worker tests for PRs into `chore/mobile-foundation` or `main`, then checks that the demo APK contains its JavaScript bundle.

### Worker demo on Android (SCRUM-116)

Start the installed demo in airplane mode. Keep Metro stopped for this entire test. Sign in again after force-stop. The session is in memory, while the draft is saved in SQLite.

1. On **Worker sign-in**, check for **Demo workspace**. Enter `kavindu@example.test` with an incorrect password and verify that sign-in stays on screen and shows a generic error. Sign in with the fictional password `WorkerDemo42!`. **My tasks** should greet Kavindu and show **Morning equipment check** as **Assigned** and **Loading bay inspection** as **In progress**.
2. Open **Morning equipment check** and tap **Start capture**. Confirm **Equipment inspection · v3**. Tap **Review answers** with the required fields empty and check that the form shows validation errors.
3. Open **Scan barcode**, tap **Allow camera**, deny the permission, and choose **Back to manual entry**. Enter equipment code `DEMO-001`, choose **Good**, enter temperature `28`, and enter note `Stand check`. Tap **Save draft** and wait for **Saved on this device**. Go back to **My tasks** and confirm that **Saved draft** appears alongside **Assigned**.
4. Force-stop the app without clearing its storage, then reopen it in airplane mode. Sign in again, open **Morning equipment check**, and tap **Resume draft** and **Review answers**. Verify all four values match. Local answer review is the walkthrough's completion point. **Simulate submission** is optional and keeps its result on the device.
5. Open **Loading bay inspection**, choose **Yes**, and tap **Review answers**. Check that the missing photo blocks review. Tap **Take photo**, grant Camera permission (use Android's app permission settings if needed), and tap **Capture photo**, then **Save draft**. Force-stop and reopen again, then sign in and resume the loading bay draft. Confirm the photo and **Yes** survive and **Review answers** opens.
6. Return to **My tasks**, tap **Sign out**, and press Android Back. Verify that protected content does not reappear. Open the capture link below while signed out and confirm the sign-in screen appears. Sign in and run the second link. Confirm **Task unavailable** offers **Back to My tasks** and displays no form or saved record.

```powershell
adb shell am force-stop com.anonymous.saasplatformmobile.demo
# Reopen from the launcher for the restart checks.
adb shell am start -W -a android.intent.action.VIEW -d "saasplatformmobile:///tasks/equipment-check/capture" -p com.anonymous.saasplatformmobile.demo
adb shell am start -W -a android.intent.action.VIEW -d "saasplatformmobile:///tasks/unassigned-check/capture" -p com.anonymous.saasplatformmobile.demo
```

Record the phone model, date, build revision, and observed results. Capture the journey from sign-in through reopened draft review.

## Contribute

Branch from `chore/mobile-foundation` and open the worker PR against that branch. Review promotion to `main` separately. Link the Jira issue, document automated checks, and record the device or emulator used. Distinguish demo or fixture results from results verified against the shared API.

- [BitSync Jira board](https://gunasekarapdvp.atlassian.net/jira/software/projects/SCRUM/boards/1)
- [Repository license](./LICENSE)
