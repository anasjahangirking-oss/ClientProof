# ClientProof — Cross-platform packaging starter

This repository packages the existing ClientProof HTML/CSS/JavaScript app for:

- **Android:** Capacitor project; the included GitHub Actions workflow builds a debug APK for testing.
- **iOS:** Capacitor project; create and sign the iOS target on macOS with Xcode. Distribution to ordinary users should use TestFlight or the App Store.
- **Windows:** Tauri 2 installer (NSIS and MSI).
- **Linux:** Tauri 2 AppImage and Debian package.

The web application is shared from `www/`. Project records are stored in browser/WebView `localStorage`; there is no account system, cloud sync or client/freelancer live collaboration. Users on different devices have separate data and must exchange JSON backups/documents manually. Uninstalling the Android app clears its local records.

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
npx capacitor-assets generate --android
npx cap sync android
cd android
./gradlew --no-daemon assembleDebug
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
- `Build Android APK (testing)` produces a debug APK artifact.
- Run workflows manually from Actions or push a `v*` tag.

The workflows upload artifacts to the Actions run; they do **not** automatically create a GitHub Release or sign a production Android APK. Add a secure signing workflow only after creating and protecting a release keystore. Never commit keystores, passwords, Apple certificates or provisioning profiles to the repository.

## Before public release

1. Test project creation/editing, revisions, print-to-PDF, JSON import/export and data persistence on every target.
2. Verify app icons, splash screens, accessibility, keyboard behaviour and small-screen layout.
3. Add a privacy policy and explain local-only storage accurately.
4. Add automated tests and a release checklist.
5. Set up signed Android release builds and Apple distribution.
6. Check platform-specific licensing, signing and store requirements.

## Original app

The original web app files are in `www/`. See `ORIGINAL-WEB-README.md` for the original local-web usage notes.
