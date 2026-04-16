# =========================================================================
# AgenTrade Swarm — Stock Analysis Swarm (PowerShell / Windows)
# =========================================================================
# Spawns parallel API calls to analyze a stock, then synthesizes results.
#
# Usage: .\Analyze-Stock.ps1 -Ticker AAPL
# =========================================================================

param(
    [Parameter(Mandatory = $true)]
    [string]$Ticker
)

$ErrorActionPreference = "Stop"
$Ticker = $Ticker.ToUpper()
$ApiUrl = if ($env:AGENTRADE_API_URL) { $env:AGENTRADE_API_URL } else { "http://localhost:3001" }
$ApiKey = if ($env:AGENTRADE_API_KEY) { $env:AGENTRADE_API_KEY } else { "your_secure_trader_key_here" }
$OutputDir = ".\swarm-output\$Ticker-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

Write-Host "=== AgenTrade Swarm: Analyzing $Ticker ===" -ForegroundColor Cyan
Write-Host "Output: $OutputDir"

$Headers = @{
    "X-TRADER-KEY"  = $ApiKey
    "Content-Type"  = "application/json"
}

# ── Phase 1: Parallel Data Gathering ──────────────────────────────────
Write-Host "[Phase 1] Parallel data gathering..." -ForegroundColor Yellow

$Jobs = @()

# Agent 1: Price & quote
$Jobs += Start-Job -Name "Price" -ScriptBlock {
    param($url, $headers, $ticker, $dir)
    try {
        $r = Invoke-RestMethod -Uri "$url/prices/quote/$ticker" -Headers $headers -TimeoutSec 30
        $r | ConvertTo-Json -Depth 10 | Set-Content "$dir/price.json"
    } catch { "{}" | Set-Content "$dir/price.json" }
} -ArgumentList $ApiUrl, $Headers, $Ticker, $OutputDir

# Agent 2: News & sentiment
$Jobs += Start-Job -Name "News" -ScriptBlock {
    param($url, $headers, $ticker, $dir)
    try {
        $r = Invoke-RestMethod -Uri "$url/news/search?q=$ticker&limit=10" -Headers $headers -TimeoutSec 30
        $r | ConvertTo-Json -Depth 10 | Set-Content "$dir/news.json"
    } catch { "[]" | Set-Content "$dir/news.json" }
} -ArgumentList $ApiUrl, $Headers, $Ticker, $OutputDir

# Agent 3: GARCH volatility
$Jobs += Start-Job -Name "GARCH" -ScriptBlock {
    param($url, $headers, $ticker, $dir)
    try {
        $r = Invoke-RestMethod -Uri "$url/quant/garch/$ticker" -Headers $headers -TimeoutSec 60
        $r | ConvertTo-Json -Depth 10 | Set-Content "$dir/garch.json"
    } catch { "{}" | Set-Content "$dir/garch.json" }
} -ArgumentList $ApiUrl, $Headers, $Ticker, $OutputDir

# Agent 4: Kalman trend
$Jobs += Start-Job -Name "Kalman" -ScriptBlock {
    param($url, $headers, $ticker, $dir)
    try {
        $r = Invoke-RestMethod -Uri "$url/quant/kalman/$ticker" -Headers $headers -TimeoutSec 60
        $r | ConvertTo-Json -Depth 10 | Set-Content "$dir/kalman.json"
    } catch { "{}" | Set-Content "$dir/kalman.json" }
} -ArgumentList $ApiUrl, $Headers, $Ticker, $OutputDir

# Agent 5: HMM regime
$Jobs += Start-Job -Name "HMM" -ScriptBlock {
    param($url, $headers, $ticker, $dir)
    try {
        $r = Invoke-RestMethod -Uri "$url/quant/hmm/$ticker" -Headers $headers -TimeoutSec 60
        $r | ConvertTo-Json -Depth 10 | Set-Content "$dir/hmm.json"
    } catch { "{}" | Set-Content "$dir/hmm.json" }
} -ArgumentList $ApiUrl, $Headers, $Ticker, $OutputDir

# Agent 6: Regression forecast
$Jobs += Start-Job -Name "Regression" -ScriptBlock {
    param($url, $headers, $ticker, $dir)
    try {
        $r = Invoke-RestMethod -Uri "$url/quant/regression/$ticker" -Headers $headers -TimeoutSec 60
        $r | ConvertTo-Json -Depth 10 | Set-Content "$dir/regression.json"
    } catch { "{}" | Set-Content "$dir/regression.json" }
} -ArgumentList $ApiUrl, $Headers, $Ticker, $OutputDir

# Agent 7: Monte Carlo
$Jobs += Start-Job -Name "MonteCarlo" -ScriptBlock {
    param($url, $headers, $ticker, $dir)
    try {
        $r = Invoke-RestMethod -Uri "$url/quant/monte-carlo/$ticker" -Headers $headers -TimeoutSec 120
        $r | ConvertTo-Json -Depth 10 | Set-Content "$dir/montecarlo.json"
    } catch { "{}" | Set-Content "$dir/montecarlo.json" }
} -ArgumentList $ApiUrl, $Headers, $Ticker, $OutputDir

# Wait for all agents
Write-Host "Waiting for $($Jobs.Count) parallel agents..." -ForegroundColor Gray
$Jobs | Wait-Job | Out-Null
$Jobs | ForEach-Object {
    $j = $_
    Write-Host "  [$($j.Name)] $(if ($j.State -eq 'Completed') { 'OK' } else { 'FAILED' })" -ForegroundColor $(if ($j.State -eq 'Completed') { 'Green' } else { 'Red' })
}
$Jobs | Remove-Job

Write-Host "[Phase 1] All agents completed" -ForegroundColor Green

# ── Phase 2: Synthesis ────────────────────────────────────────────────
Write-Host "[Phase 2] Synthesizing analysis..." -ForegroundColor Yellow

$Context = @{
    ticker     = $Ticker
    timestamp  = (Get-Date -Format "o")
    price      = (Get-Content "$OutputDir/price.json" -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json -ErrorAction SilentlyContinue)
    news       = (Get-Content "$OutputDir/news.json" -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json -ErrorAction SilentlyContinue)
    garch      = (Get-Content "$OutputDir/garch.json" -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json -ErrorAction SilentlyContinue)
    kalman     = (Get-Content "$OutputDir/kalman.json" -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json -ErrorAction SilentlyContinue)
    hmm        = (Get-Content "$OutputDir/hmm.json" -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json -ErrorAction SilentlyContinue)
    regression = (Get-Content "$OutputDir/regression.json" -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json -ErrorAction SilentlyContinue)
    montecarlo = (Get-Content "$OutputDir/montecarlo.json" -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json -ErrorAction SilentlyContinue)
} | ConvertTo-Json -Depth 10

$Context | Set-Content "$OutputDir/context.json"

# Use AgenTrade chat for AI synthesis
try {
    $Body = @{
        message = "Analyze $Ticker comprehensively. Give a BUY/HOLD/SELL verdict with confidence, key signals, risk factors, and price targets."
    } | ConvertTo-Json

    $Synthesis = Invoke-RestMethod -Uri "$ApiUrl/chat" -Method POST -Headers $Headers -Body $Body -TimeoutSec 120
    $Synthesis | ConvertTo-Json -Depth 10 | Set-Content "$OutputDir/report.json"

    Write-Host ""
    Write-Host "============================================" -ForegroundColor Cyan
    Write-Host "  AGENTRADE SWARM REPORT: $Ticker" -ForegroundColor Cyan
    Write-Host "============================================" -ForegroundColor Cyan
    Write-Host $Synthesis.response
    Write-Host ""
    Write-Host "Full output: $OutputDir/" -ForegroundColor Gray
    Write-Host "============================================" -ForegroundColor Cyan
} catch {
    Write-Host "Synthesis failed: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Raw data available in: $OutputDir/" -ForegroundColor Yellow
}
