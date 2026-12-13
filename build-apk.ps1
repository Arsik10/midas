# Builds out/Midas.apk with the Android command-line tools alone, no Gradle. Run `node build.mjs` first.
#   -Jdk          a JDK 17 folder
#   -BuildTools   Android build-tools 35
#   -Platform     Android platform 35 (the folder with android.jar)
#   -Keystore     your signing key, and -PasswordFile, a text file with its password. Keep both out of the repository.
param([Parameter(Mandatory)]$Jdk, [Parameter(Mandatory)]$BuildTools, [Parameter(Mandatory)]$Platform, [Parameter(Mandatory)]$Keystore, [Parameter(Mandatory)]$PasswordFile)
$ErrorActionPreference = 'Stop'
$env:JAVA_HOME = $Jdk; $env:PATH = "$Jdk\bin;$env:PATH"
$jar = "$Platform\android.jar"; $o = "$PSScriptRoot\out\apk"; $a = "$PSScriptRoot\android"
$version = (Get-Content "$PSScriptRoot\site.json" -Raw | ConvertFrom-Json).version
$p = $version.Split('.'); $code = [int]$p[0] * 10000 + [int]$p[1] * 100 + [int]$p[2]
function Invoke-Step([string]$name, [scriptblock]$run) { & $run; if ($LASTEXITCODE -ne 0) { throw "$name failed" } }
if (Test-Path $o) { Remove-Item $o -Recurse -Force }
New-Item -ItemType Directory -Force "$o\gen", "$o\classes", "$o\dex" | Out-Null
Invoke-Step 'aapt2 compile' { & "$BuildTools\aapt2.exe" compile --dir "$a\res" -o "$o\res.zip" }
Invoke-Step 'aapt2 link' { & "$BuildTools\aapt2.exe" link "$o\res.zip" -o "$o\raw.apk" -I $jar --manifest "$a\AndroidManifest.xml" --java "$o\gen" -A "$PSScriptRoot\out\assets" --min-sdk-version 26 --target-sdk-version 35 --version-code $code --version-name $version }
$src = @(Get-ChildItem "$a\java", "$o\gen" -Recurse -Filter *.java | ForEach-Object FullName)
Invoke-Step 'javac' { & "$Jdk\bin\javac.exe" -encoding UTF-8 -source 11 -target 11 -Xlint:-options -classpath $jar -d "$o\classes" $src }
$classes = @(Get-ChildItem "$o\classes" -Recurse -Filter *.class | ForEach-Object FullName)
Invoke-Step 'd8' { & "$Jdk\bin\java.exe" -cp "$BuildTools\lib\d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib $jar --output "$o\dex" $classes }
Invoke-Step 'jar' { & "$Jdk\bin\jar.exe" --update --no-compress --file "$o\raw.apk" -C "$o\dex" classes.dex }
Invoke-Step 'zipalign' { & "$BuildTools\zipalign.exe" -f -p 4 "$o\raw.apk" "$o\aligned.apk" }
Invoke-Step 'apksigner' { & "$Jdk\bin\java.exe" -jar "$BuildTools\lib\apksigner.jar" sign --ks $Keystore --ks-pass "file:$PasswordFile" --out "$PSScriptRoot\out\Midas.apk" "$o\aligned.apk" }
"Built out\Midas.apk, version $version ($code)"