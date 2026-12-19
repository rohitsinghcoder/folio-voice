# Folio Voice for Android

[Download the latest signed APK](https://github.com/rohitsinghcoder/folio-voice/releases/latest/download/Folio-Voice.apk) · [Releases](https://github.com/rohitsinghcoder/folio-voice/releases)

Android 8+ with an up-to-date browser. The app opens the live Folio reader in a Trusted Web Activity. The browser handles sign-in, downloads, speech and storage. Existing account restrictions still apply. No Gemini credentials ship in the app.

## Development

Use JDK 17 and Android SDK 36 with build tools 35.0.0 and 36.0.0. From this directory run `./gradlew testReleaseUnitTest lintRelease assembleRelease`. GitHub Actions runs these same checks. A debug build uses a different package and may show a browser bar.

## Releasing

1. Increment versionCode and versionName in build.gradle and add the matching release notes in releases/. Keep the application ID and signing certificate stable.
2. On the original Windows signing account, run `pwsh -File android/release.ps1` from the repository root. Test the resulting APK in android/build/distribution. Verify links shared from another app, the New collection shortcut, sign-in, narration and PDF export.
3. With the intended commit on main and the associated site live, run `pwsh -File android/release.ps1 -Publish`. The script compares the signer to the Digital Asset Links entry and attaches a signed APK and SHA-256 checksum to the release. GitHub Actions independently checks the published files.

The signing material lives outside the repository under the signing account’s .android/folio-voice directory. The password file uses Windows DPAPI. Keep a secure, recoverable backup of the PKCS12 key and its password separately from GitHub. A DPAPI file by itself cannot restore the password on a new machine. The certificate fingerprint in public/.well-known/assetlinks.json is public.
