param(
    [string]$Voice = 'Microsoft Pavel',
    [ValidateSet('route-27', 'route-3')][string]$RouteId = 'route-27'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech

$route = Get-Content (Join-Path $PSScriptRoot "route/$RouteId.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$synth = [System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
    $synth.SelectVoice($Voice)
    $format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(
        16000,
        [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
        [System.Speech.AudioFormat.AudioChannel]::Mono
    )
    $clips = @($route.intro) + @($route.segments)
    foreach ($clip in $clips) {
        $path = Join-Path $PSScriptRoot $clip.audio
        $null = New-Item -ItemType Directory -Force (Split-Path -Parent $path)
        $narration = $clip.text -replace '№27', 'двадцать семь' -replace '№3', 'номер три'
        $narration = $narration -replace '2 раза', 'два раза' -replace '1993', 'тысяча девятьсот девяносто третьем' -replace '1978', 'тысяча девятьсот семьдесят восьмом'
        $synth.SetOutputToWaveFile($path, $format)
        $synth.Speak($narration)
        $synth.SetOutputToNull()
    }
}
finally {
    $synth.Dispose()
}
