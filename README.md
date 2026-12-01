# ClientProof

ClientProof is a private, local-first project workspace for independent creatives. Track client projects, agreed deliverables, revision requests and printable project records from one responsive interface.

The maintained cross-platform app is in [`ClientProof-CrossPlatform/`](ClientProof-CrossPlatform/). Android builds use native on-device preferences; web builds stay in browser storage. Use the built-in JSON export/import controls to back up or move records between devices.

## Android APK

The Android release workflow builds a debug/testing APK from the maintained `ClientProof-CrossPlatform/` project and attaches it to a GitHub pre-release. Run **Build and publish Android APK** from the Actions tab with a numeric release tag such as `v2.0.0`, or push a `v*` tag. The APK is installable for testing but is not production-signed.

**Before replacing an installed APK, export and verify a JSON backup.** These debug builds are not signed with a persistent release key, so Android may reject an in-place update; uninstalling the old app can erase its local records. A protected, persistent Android signing key is required for seamless future updates.
