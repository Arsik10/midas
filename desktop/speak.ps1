# Turns the text on standard input into a WAV file with one of the voices that come with Windows. Works offline.
param([Parameter(Mandatory)][string]$Out, [Parameter(Mandatory)][string]$Lang, [string]$Gender = 'Male', [double]$Rate = 1, [double]$Pitch = 1)
$ErrorActionPreference = 'Stop'
$reader = New-Object IO.StreamReader([Console]::OpenStandardInput(), [Text.Encoding]::UTF8)
$text = $reader.ReadToEnd()
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = [WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Wait-Async($operation, $type) { $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation)); $task.Wait(); $task.Result }

# The exact language first (a British voice for a butler, if there is one), then any voice of that language.
$all = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
$voices = @($all | Where-Object { $_.Language -like "$($Lang.Substring(0, 2))-*" } | Sort-Object { $_.Gender.ToString() -ne $Gender }, { $_.Language -ne $Lang }, { $_.DisplayName -notmatch 'Mark|Pavel|George|Ryan' })
if (-not $voices.Count) { Write-Error "no voice for $Lang"; exit 3 }
$speaker = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$speaker.Voice = $voices[0]
$speaker.Options.SpeakingRate = $Rate
$speaker.Options.AudioPitch = $Pitch
$stream = Wait-Async ($speaker.SynthesizeTextToStreamAsync($text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
$size = [uint32]$stream.Size
$data = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
$null = Wait-Async ($data.LoadAsync($size)) ([uint32])
$bytes = New-Object byte[] $size
$data.ReadBytes($bytes)
[IO.File]::WriteAllBytes($Out, $bytes)
"$($voices[0].Gender) $($voices[0].DisplayName)"
