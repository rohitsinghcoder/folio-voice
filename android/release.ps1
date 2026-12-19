# PowerShell 7. Build first, then sign locally. The signing key never enters Gradle or GitHub.
[CmdletBinding()]
param([switch]$Publish)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$repo = 'rohitsinghcoder/folio-voice'
$site = 'https://folio-voice-six.vercel.app'
if (!$env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android/Sdk' }
$tools = Join-Path $env:ANDROID_HOME 'build-tools/36.0.0'
$keys = Join-Path $HOME '.android/folio-voice'
Push-Location -LiteralPath $PSScriptRoot
try {
    if ($Publish) {
        if (git status --porcelain --untracked-files=normal) { throw 'Commit the reviewed changes before publishing.' }
        $commit = git rev-parse HEAD
        $remote = (gh api "repos/$repo/commits/main" --jq .sha)
        if ($commit -ne $remote) { throw 'This checkout differs from GitHub main.' }
    }
    & .\gradlew.bat --console plain testReleaseUnitTest lintRelease assembleRelease
    if ($LASTEXITCODE) { throw 'Android build failed.' }
    $dir = 'build/outputs/apk/release'
    $meta = Get-Content -Raw "$dir/output-metadata.json" | ConvertFrom-Json
    $version = $meta.elements[0].versionName
    $output = 'build/distribution'
    New-Item -ItemType Directory -Force -Path $output | Out-Null
    $file = "$output/Folio-Voice.apk"
    $sha = "$output/SHA256SUMS.txt"
    $secure = Get-Content "$keys/password.dpapi" | ConvertTo-SecureString
    try {
        $env:FOLIO_STORE_PASS = [System.Net.NetworkCredential]::new('', $secure).Password
        & "$tools/apksigner.bat" sign --ks "$keys/release.p12" --ks-key-alias folio --ks-pass env:FOLIO_STORE_PASS --out $file "$dir/$($meta.elements[0].outputFile)"
        if ($LASTEXITCODE) { throw 'Signing failed.' }
    } finally {
        Remove-Item Env:FOLIO_STORE_PASS -ErrorAction SilentlyContinue
        $secure.Dispose()
    }
    $cert = & "$tools/apksigner.bat" verify --verbose --print-certs $file
    if ($LASTEXITCODE) { throw 'APK verification failed.' }
    & "$tools/zipalign.exe" -c -P 16 4 $file
    if ($LASTEXITCODE) { throw 'APK alignment check failed.' }
    $local = Get-Content -Raw '../public/.well-known/assetlinks.json' | ConvertFrom-Json
    $expected = $local.target.sha256_cert_fingerprints[0]
    $digest = $expected.Replace(':','')
    if ($local.target.package_name -ne $meta.applicationId -or !($cert -match "certificate SHA-256 digest: $digest")) {
        throw 'Package or signature does not match the website.'
    }
    $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  Folio-Voice.apk" | Set-Content -Encoding ascii -LiteralPath $sha
    Write-Output "Verified Folio Voice $version ($hash)"
    if ($Publish) {
        $live = Invoke-RestMethod "$site/.well-known/assetlinks.json" -MaximumRedirection 0
        if ($live.target.package_name -ne $meta.applicationId -or $live.target.sha256_cert_fingerprints -notcontains $expected) {
            throw 'Live Android website verification is missing.'
        }
        gh release create "android-v$version" $file $sha --repo $repo --target $commit --title "Folio Voice for Android $version" --notes-file "releases/$version.md" --latest
        if ($LASTEXITCODE) { throw 'GitHub release failed.' }
    }
} finally {
    Pop-Location
}
