# ClientProof

ClientProof is a private, local-first project workspace for independent creatives. Track client projects, agreed deliverables, revision requests and printable project records from one responsive interface.

The maintained cross-platform app is in [`ClientProof-CrossPlatform/`](ClientProof-CrossPlatform/). Project records stay in the current browser or device; use the built-in JSON export/import controls to back them up or move them between devices.

## Android APK

The Android release workflow builds a debug/testing APK from the maintained `ClientProof-CrossPlatform/` project and attaches it to a GitHub pre-release. Run **Build and publish Android APK** from the Actions tab with a numeric release tag such as `v2.0.0`, or push a `v*` tag. The APK is installable for testing but is not production-signed.
