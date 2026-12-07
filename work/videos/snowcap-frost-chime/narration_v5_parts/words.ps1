param([string]$Dir)
Add-Type -AssemblyName System.Speech
$out = @()
Get-ChildItem $Dir -Filter 's??.txt' | Sort-Object Name | ForEach-Object {
  $s = [System.Speech.Synthesis.SpeechSynthesizer]::new(); $s.Rate = 0; $s.Volume = 95
  $tmp = [System.IO.Path]::GetTempFileName() + '.wav'
  $s.SetOutputToWaveFile($tmp)
  $script:w = @()
  $s.add_SpeakProgress({ param($o,$e) $script:w += ,@($e.AudioPosition.TotalSeconds, $e.Text) })
  $s.Speak([System.IO.File]::ReadAllText($_.FullName))
  $s.SetOutputToNull(); $s.Dispose(); Remove-Item $tmp
  $out += [pscustomobject]@{ file = $_.BaseName; words = $script:w }
}
$out | ConvertTo-Json -Depth 5
