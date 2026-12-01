import { readFile, writeFile } from 'node:fs/promises';

const manifestPath = new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url);
let manifest = await readFile(manifestPath, 'utf8');

const permissions = [
  '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
  '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />'
];

for (const permission of permissions) {
  const name = permission.match(/android:name="([^"]+)"/)[1];
  if (!manifest.includes(name)) {
    manifest = manifest.replace(/(<manifest\b[^>]*>)/, `$1\n    ${permission}`);
  }
}

if (!manifest.includes('android:requestLegacyExternalStorage=')) {
  manifest = manifest.replace(/<application\b/, '<application android:requestLegacyExternalStorage="true"');
}

await writeFile(manifestPath, manifest);
