# ClientProof — Cross-platform project workspace

ClientProof gives independent creatives a polished, private workspace for tracking project scope, deliverables, revision requests and project records. The maintained web app lives in `www/`.

The app is packaged for:

- **Android:** Capacitor project; the repository workflow publishes a versioned debug APK for testing.
- **iOS:** Capacitor project; create and sign the iOS target on macOS with Xcode. Distribution to ordinary users should use TestFlight or the App Store.
- **Windows:** Tauri 2 installer (NSIS and MSI).
- **Linux:** Tauri 2 AppImage and Debian package.

Android builds store records in native app-private device preferences and migrate existing WebView records on first launch. Web builds use browser storage. There is no account system, cloud sync or client/freelancer live collaboration. Users on different devices have separate data and should use JSON backups to transfer records.

Android PDF and JSON exports are generated on-device, saved under `Documents/ClientProof`, and opened in Android's share sheet for saving or sharing elsewhere. Uninstalling the app or clearing its app data removes local project records; export backups regularly.

## Requirements

- Node.js 22 or newer and npm
- Rust stable (desktop builds)
- Android SDK + JDK 21 for Android
- macOS + Xcode for iOS builds
- Platform-specific Tauri prerequisites: https://v2.tauri.app/start/prerequisites/

## Run/build desktop locally

```bash
npm install
npm run build
npx tauri dev
npx tauri build
```

## Build Android debug APK

```bash
npm ci
npx cap add android   # only once
npx cap sync android
npm run prepare:android
cd android
./gradlew assembleDebug
```

APK output: `android/app/build/outputs/apk/debug/`. This is a **debug/testing build**, not a production-signed release. Do not describe it as a verified production release.

## Prepare iOS

On a Mac with Xcode:

```bash
npm install
npm install @capacitor/cli@^8 @capacitor/ios@^8
npx cap add ios       # only once
npx cap sync ios
npx cap open ios
```

Configure signing in Xcode. For public distribution, use Apple's App Store Connect/TestFlight workflow and the applicable Apple developer account. An IPA on GitHub is not a universal one-tap installation method for iPhones.

## GitHub Actions

- `Build desktop installers` produces Windows and Linux artifacts.
- `Build and publish Android APK` publishes versioned APKs to GitHub pre-releases.
- Run the Android workflow manually with a numeric tag such as `v2.0.0`, or push a `v*` tag.

The Android workflow creates a debug/testing APK, not a production-signed release. Add a secure signing workflow only after creating and protecting a release keystore. Never commit keystores, passwords, Apple certificates or provisioning profiles to the repository.

Debug APKs may be signed with different keys by separate CI runs. Export and verify a JSON backup before replacing an installed build; uninstalling can erase its local records. A protected, persistent Android signing key is required for in-place updates.

## Before public release

1. Test project creation/editing, revisions, print-to-PDF, JSON import/export and data persistence on every target.
2. Verify app icons, splash screens, accessibility, keyboard behaviour and small-screen layout.
3. Add a privacy policy and explain local-only storage accurately.
4. Add automated tests and a release checklist.
5. Set up signed Android release builds and Apple distribution.
6. Check platform-specific licensing, signing and store requirements.

## Original app

The original web app files are in `www/`. See `ORIGINAL-WEB-README.md` for the original local-web usage notes.
