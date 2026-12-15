# Re-record the live runs shown in the README and the video. Each file starts with the command it ran.
#   powershell -File docs\capture\record.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$out = $PSScriptRoot
$utf8 = New-Object Text.UTF8Encoding $false
$runs = @(
  @{ name = 'allow';    show = 'quoteguard check SOL USDC 1';                                            args = @('check', 'SOL', 'USDC', '1') },
  @{ name = 'block';    show = 'quoteguard check SOL BONK 5000';                                         args = @('check', 'SOL', 'BONK', '5000') },
  @{ name = 'token';    show = 'quoteguard token 2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo';         args = @('token', '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo') },
  @{ name = 'longtail'; show = 'quoteguard check SOL DHoLTtC6dYryFKSnaLu81c2yUAdVmtdSUUYMRYFpump 5';    args = @('check', 'SOL', 'DHoLTtC6dYryFKSnaLu81c2yUAdVmtdSUUYMRYFpump', '5') }
)
foreach ($r in $runs) {
  $text = (& node (Join-Path $root 'bin\quoteguard.js') @($r.args) 2>&1 | Out-String).TrimEnd()
  [IO.File]::WriteAllText((Join-Path $out "$($r.name).txt"), "`$ $($r.show)`n$($text -replace "`r`n", "`n")`n", $utf8)
  Write-Output "recorded $($r.name)"
  Start-Sleep -Seconds 45   # stay inside the keyless CoinGecko and GeckoTerminal rate limits
}
Start-Sleep -Seconds 30
$demo = (& node (Join-Path $root 'examples\agent-demo.js') 2>&1 | Out-String).TrimEnd()
[IO.File]::WriteAllText((Join-Path $out 'agent-demo.txt'), ($demo -replace "`r`n", "`n") + "`n", $utf8)
Write-Output "recorded agent-demo at $(Get-Date -Format 'yyyy-MM-dd HH:mm') local time"
