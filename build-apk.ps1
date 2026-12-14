# Builds out/Midas.apk, or out/Midas-Sweat.apk with -Edition sweat, with the Android command-line tools alone, no Gradle. Run `node build.mjs` first.
#   -Jdk          a JDK 17 folder
#   -BuildTools   Android build-tools 35
#   -Platform     Android platform 35 (the folder with android.jar)
#   -Keystore     your signing key, and -PasswordFile, a text file with its password. Keep both out of the repository.
param([Parameter(Mandatory)]$Jdk, [Parameter(Mandatory)]$BuildTools, [Parameter(Mandatory)]$Platform, [Parameter(Mandatory)]$Keystore, [Parameter(Mandatory)]$PasswordFile, [ValidateSet('simple', 'sweat')]$Edition = 'simple')
$ErrorActionPreference = 'Stop'
$env:JAVA_HOME = $Jdk; $env:PATH = "$Jdk\bin;$env:PATH"
$jar = "$Platform\android.jar"; $o = "$PSScriptRoot\out\apk-$Edition"; $a = "$PSScriptRoot\android"
$version = (Get-Content "$PSScriptRoot\site.json" -Raw | ConvertFrom-Json).version
$p = $version.Split('.'); $code = [int]$p[0] * 10000 + [int]$p[1] * 100 + [int]$p[2]
function Invoke-Step([string]$name, [scriptblock]$run) { & $run; if ($LASTEXITCODE -ne 0) { throw "$name failed" } }
if (Test-Path $o) { Remove-Item $o -Recurse -Force }
New-Item -ItemType Directory -Force "$o\gen", "$o\classes", "$o\dex" | Out-Null
# The sweat edition is the same app under another package name, label and icon colour, so both can be installed side by side.
$res = "$o\res"; Copy-Item "$a\res" $res -Recurse; $file = 'Midas'; $package = 'app.midas'
New-Item -ItemType Directory -Force "$res\drawable-nodpi" | Out-Null; Copy-Item "$PSScriptRoot\out\icons\$Edition-android.png" "$res\drawable-nodpi\icon_orb.png" # Drawn by build.mjs.
if ($Edition -eq 'sweat') {
    $file = 'Midas-Sweat'; $package = 'app.midas.sweat'
    foreach ($c in @("$res\values\values.xml", '>Midas<', '>Midas Sweat<'), @("$res\drawable\icon_ground.xml", '#3A2608', '#540A12'), @("$res\xml\shortcuts.xml", 'targetPackage="app.midas"', 'targetPackage="app.midas.sweat"')) {
        $text = [IO.File]::ReadAllText($c[0]); if (-not $text.Contains($c[1])) { throw "$($c[0]) has no $($c[1])" }
        [IO.File]::WriteAllText($c[0], $text.Replace($c[1], $c[2]))
    }
}
Invoke-Step 'aapt2 compile' { & "$BuildTools\aapt2.exe" compile --dir $res -o "$o\res.zip" }
Invoke-Step 'aapt2 link' { & "$BuildTools\aapt2.exe" link "$o\res.zip" -o "$o\raw.apk" -I $jar --manifest "$a\AndroidManifest.xml" --java "$o\gen" -A "$PSScriptRoot\out\assets\$Edition" --rename-manifest-package $package --min-sdk-version 26 --target-sdk-version 35 --version-code $code --version-name $version }
$src = @(Get-ChildItem "$a\java", "$o\gen" -Recurse -Filter *.java | ForEach-Object FullName)
Invoke-Step 'javac' { & "$Jdk\bin\javac.exe" -encoding UTF-8 -source 11 -target 11 -Xlint:-options -classpath $jar -d "$o\classes" $src }
$classes = @(Get-ChildItem "$o\classes" -Recurse -Filter *.class | ForEach-Object FullName)
Invoke-Step 'd8' { & "$Jdk\bin\java.exe" -cp "$BuildTools\lib\d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib $jar --output "$o\dex" $classes }
Invoke-Step 'jar' { & "$Jdk\bin\jar.exe" --update --no-compress --file "$o\raw.apk" -C "$o\dex" classes.dex }
Invoke-Step 'zipalign' { & "$BuildTools\zipalign.exe" -f -p 4 "$o\raw.apk" "$o\aligned.apk" }
Invoke-Step 'apksigner' { & "$Jdk\bin\java.exe" -jar "$BuildTools\lib\apksigner.jar" sign --ks $Keystore --ks-pass "file:$PasswordFile" --out "$PSScriptRoot\out\$file.apk" "$o\aligned.apk" }
"Built out\$file.apk ($package), version $version ($code)"