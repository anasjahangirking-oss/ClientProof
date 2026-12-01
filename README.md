# ClientProof

ClientProof 2.1.0 is a project workspace for independent creatives. The current Android app is based on the source in [`ClientProof-2.1.0-full.zip`](ClientProof-2.1.0-full.zip), extracted into [`ClientProof-CrossPlatform/`](ClientProof-CrossPlatform/).

Project records are stored locally in the app's WebView storage. Use the built-in JSON export/import controls to back up or transfer records.

## Android APK

The Android release workflow builds a debug/testing APK from `ClientProof-CrossPlatform/` and attaches it to the GitHub release. The app icon and splash screen are generated from the assets included with the 2.1.0 source.

**Back up project records before replacing or uninstalling an installed app.** Uninstalling clears local records, and debug APKs may not update over a build signed with a different key. This APK is for testing and is not production-signed.
