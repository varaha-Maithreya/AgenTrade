# =========================================================================
# AgenTrade Swarm — Market Scanner (Multi-Ticker Parallel)
# =========================================================================
# Scans multiple tickers in parallel to find the best opportunities.
# Uses HMM regime + GARCH volatility for rapid screening.
#
# Usage: .\Market-Scanner.ps1 -Tickers "AAPL,MSFT,NVDA,GOOGL,AMZN,META,TSLA,AMD"
# =========================================================================

param(
    [string]$Tickers = "AAPL,MSFT,NVDA,GOOGL,AMZN,META,TSLA,AMD"
)

$ErrorActionPreference = "Stop"
$ApiUrl = if ($env:AGENTRADE_API_URL) { $env:AGENTRADE_API_URL } else { "http://localhost:3001" }
$ApiKey = if ($env:AGENTRADE_API_KEY) { $env:AGENTRADE_API_KEY } else { "your_secure_trader_key_here" }

$Headers = @{
    "X-TRADER-KEY" = $ApiKey
    "Content-Type" = "application/json"
}

$TickerList = $Tickers -split "," | ForEach-Object { $_.Trim().ToUpper() } | Where-Object { $_ }

Write-Host "=== AgenTrade Market Scanner ===" -ForegroundColor Cyan
Write-Host "Scanning $($TickerList.Count) tickers: $($TickerList -join ', ')"
Write-Host ""

# ── Parallel scan all tickers ─────────────────────────────────────────
$Jobs = @()
foreach ($t in $TickerList) {
    $Jobs += Start-Job -Name $t -ScriptBlock {
        param($url, $headers, $ticker)
        $h = @{ "X-TRADER-KEY" = $headers["X-TRADER-KEY"]; "Content-Type" = "application/json" }
        $result = @{ ticker = $ticker; price = $null; regime = $null; volatility = $null; error = $null }
        
        try {
            $price = Invoke-RestMethod -Uri "$url/prices/quote/$ticker" -Headers $h -TimeoutSec 15
            $result.price = $price
        } catch { $result.error = "Price: $($_.Exception.Message)" }
        
        try {
            $hmm = Invoke-RestMethod -Uri "$url/quant/hmm/$ticker" -Headers $h -TimeoutSec 30
            $result.regime = $hmm
        } catch {}
        
        try {
            $garch = Invoke-RestMethod -Uri "$url/quant/garch/$ticker" -Headers $h -TimeoutSec 30
            $result.volatility = $garch
        } catch {}
        
        $result
    } -ArgumentList $ApiUrl, $Headers, $t
}

$Jobs | Wait-Job | Out-Null

# ── Display results ───────────────────────────────────────────────────
Write-Host ("{0,-8} {1,10} {2,8} {3,10} {4,12} {5}" -f "TICKER", "PRICE", "CHG%", "REGIME", "VOLATILITY", "SIGNAL") -ForegroundColor White
Write-Host ("{0,-8} {1,10} {2,8} {3,10} {4,12} {5}" -f "------", "-----", "----", "------", "----------", "------") -ForegroundColor Gray

foreach ($j in $Jobs) {
    $r = Receive-Job $j
    $ticker = $r.ticker
    $priceVal = if ($r.price.price) { "{0:N2}" -f $r.price.price } else { "N/A" }
    $changeVal = if ($r.price.changesPercentage -ne $null) { "{0:N2}%" -f $r.price.changesPercentage } else { "N/A" }
    $regime = if ($r.regime.currentRegime) { $r.regime.currentRegime } else { "N/A" }
    $vol = if ($r.volatility.annualizedVol) { "{0:N1}%" -f ($r.volatility.annualizedVol * 100) } else { "N/A" }
    
    # Simple signal logic
    $signal = "HOLD"
    if ($regime -eq "bull" -and $r.price.changesPercentage -gt 0) { $signal = "BUY" }
    if ($regime -eq "bear" -and $r.price.changesPercentage -lt 0) { $signal = "SELL" }
    
    $changeColor = if ($r.price.changesPercentage -gt 0) { "Green" } elseif ($r.price.changesPercentage -lt 0) { "Red" } else { "Gray" }
    $signalColor = switch ($signal) { "BUY" { "Green" } "SELL" { "Red" } default { "Yellow" } }
    
    Write-Host ("{0,-8} {1,10} " -f $ticker, $priceVal) -NoNewline
    Write-Host ("{0,8} " -f $changeVal) -ForegroundColor $changeColor -NoNewline
    Write-Host ("{0,10} {1,12} " -f $regime, $vol) -NoNewline
    Write-Host ("{0}" -f $signal) -ForegroundColor $signalColor
}

$Jobs | Remove-Job
Write-Host ""
Write-Host "Scan complete." -ForegroundColor Cyan
