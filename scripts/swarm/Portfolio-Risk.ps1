# =========================================================================
# AgenTrade Swarm — Portfolio Risk Swarm
# =========================================================================
# Runs parallel risk analysis across all portfolio holdings.
#
# Usage: .\Portfolio-Risk.ps1
#        .\Portfolio-Risk.ps1 -Tickers "AAPL,MSFT,NVDA,GOOGL,AMZN"
# =========================================================================

param(
    [string]$Tickers = ""
)

$ErrorActionPreference = "Stop"
$ApiUrl = if ($env:AGENTRADE_API_URL) { $env:AGENTRADE_API_URL } else { "http://localhost:3001" }
$ApiKey = if ($env:AGENTRADE_API_KEY) { $env:AGENTRADE_API_KEY } else { "your_secure_trader_key_here" }
$OutputDir = ".\swarm-output\portfolio-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$Headers = @{
    "X-TRADER-KEY" = $ApiKey
    "Content-Type" = "application/json"
}

Write-Host "=== AgenTrade Portfolio Risk Swarm ===" -ForegroundColor Cyan

# ── Phase 1: Get portfolio tickers ────────────────────────────────────
if (-not $Tickers) {
    Write-Host "Fetching portfolio holdings..." -ForegroundColor Yellow
    try {
        $Watchlist = Invoke-RestMethod -Uri "$ApiUrl/watchlist" -Headers $Headers -TimeoutSec 15
        $Tickers = ($Watchlist | ForEach-Object { $_.ticker }) -join ","
    } catch {
        Write-Host "Could not fetch watchlist. Using default tickers." -ForegroundColor Red
        $Tickers = "AAPL,MSFT,NVDA,GOOGL,AMZN"
    }
}

$TickerList = $Tickers -split "," | ForEach-Object { $_.Trim().ToUpper() } | Where-Object { $_ }
Write-Host "Analyzing: $($TickerList -join ', ')" -ForegroundColor Gray

# ── Phase 2: Parallel per-ticker volatility analysis ──────────────────
Write-Host "[Phase 2] Running per-ticker GARCH volatility..." -ForegroundColor Yellow

$VolJobs = @()
foreach ($t in $TickerList) {
    $VolJobs += Start-Job -Name "Vol-$t" -ScriptBlock {
        param($url, $headers, $ticker, $dir)
        try {
            $r = Invoke-RestMethod -Uri "$url/quant/garch/$ticker" -Headers $headers -TimeoutSec 60
            $r | ConvertTo-Json -Depth 10 | Set-Content "$dir/garch-$ticker.json"
        } catch { "{}" | Set-Content "$dir/garch-$ticker.json" }
    } -ArgumentList $ApiUrl, $Headers, $t, $OutputDir
}

# ── Phase 3: Portfolio-level risk (parallel with per-ticker) ──────────
Write-Host "[Phase 3] Running portfolio-level risk..." -ForegroundColor Yellow

$RiskJob = Start-Job -Name "PortfolioRisk" -ScriptBlock {
    param($url, $headers, $dir)
    try {
        $r = Invoke-RestMethod -Uri "$url/quant/portfolio-risk" -Headers $headers -TimeoutSec 60
        $r | ConvertTo-Json -Depth 10 | Set-Content "$dir/portfolio-risk.json"
    } catch { "{}" | Set-Content "$dir/portfolio-risk.json" }
} -ArgumentList $ApiUrl, $Headers, $OutputDir

$CorrJob = Start-Job -Name "Correlation" -ScriptBlock {
    param($url, $headers, $tickers, $dir)
    try {
        $r = Invoke-RestMethod -Uri "$url/quant/correlation?tickers=$tickers" -Headers $headers -TimeoutSec 60
        $r | ConvertTo-Json -Depth 10 | Set-Content "$dir/correlation.json"
    } catch { "{}" | Set-Content "$dir/correlation.json" }
} -ArgumentList $ApiUrl, $Headers, $Tickers, $OutputDir

# Wait for everything
$AllJobs = $VolJobs + @($RiskJob, $CorrJob)
$AllJobs | Wait-Job | Out-Null

$AllJobs | ForEach-Object {
    $j = $_
    $status = if ($j.State -eq 'Completed') { 'OK' } else { 'FAILED' }
    $color = if ($j.State -eq 'Completed') { 'Green' } else { 'Red' }
    Write-Host "  [$($j.Name)] $status" -ForegroundColor $color
}
$AllJobs | Remove-Job

# ── Phase 4: Synthesis ────────────────────────────────────────────────
Write-Host "[Phase 4] Synthesizing risk report..." -ForegroundColor Yellow

$Body = @{
    message = "Generate a comprehensive portfolio risk report for tickers: $Tickers. Include: aggregate risk metrics, per-ticker volatility, correlation analysis, concentration risk, and rebalancing recommendations."
} | ConvertTo-Json

try {
    $Report = Invoke-RestMethod -Uri "$ApiUrl/chat" -Method POST -Headers $Headers -Body $Body -TimeoutSec 120
    
    Write-Host ""
    Write-Host "============================================" -ForegroundColor Cyan
    Write-Host "  PORTFOLIO RISK REPORT" -ForegroundColor Cyan
    Write-Host "============================================" -ForegroundColor Cyan
    Write-Host $Report.response
    Write-Host ""
    Write-Host "Full output: $OutputDir/" -ForegroundColor Gray
} catch {
    Write-Host "Synthesis failed: $($_.Exception.Message)" -ForegroundColor Red
}
