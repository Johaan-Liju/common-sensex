Add-Type -AssemblyName System.Speech
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$out = Join-Path $dir 'audio'
New-Item -ItemType Directory -Force $out | Out-Null
$items = Get-Content (Join-Path $dir 'narration.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('Microsoft Zira Desktop')
$s.Rate = 0
foreach ($i in $items) {
  $s.SetOutputToWaveFile((Join-Path $out ($i.id + '.wav')))
  $s.Speak($i.text)
  $s.SetOutputToNull()
}
$s.Dispose()
