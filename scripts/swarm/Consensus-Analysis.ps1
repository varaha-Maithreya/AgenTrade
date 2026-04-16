# =========================================================================
# AgenTrade Swarm — Consensus Analysis (Multi-Model Voting)
# =========================================================================
# Spawns 3 independent analysis agents using different approaches,
# then compares their conclusions for consensus or disagreement.
#
# Usage: .\Consensus-Analysis.ps1 -Ticker NVDA
# =========================================================================

param(
    [Parameter(Mandatory = $true)]
    [string]$Ticker
)

$ErrorActionPreference = "Stop"
$Ticker = $Ticker.ToUpper()
$ApiUrl = if ($env:AGENTRADE_API_URL) { $env:AGENTRADE_API_URL } else { "http://localhost:3001" }
$ApiKey = if ($env:AGENTRADE_API_KEY) { $env:AGENTRADE_API_KEY } else { "your_secure_trader_key_here" }
$OutputDir = ".\swarm-output\consensus-$Ticker-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$Headers = @{
    "X-TRADER-KEY" = $ApiKey
    "Content-Type" = "application/json"
}

Write-Host "=== AgenTrade Consensus Swarm: $Ticker ===" -ForegroundColor Cyan
Write-Host "Spawning 3 independent analysis agents..."

# ── Agent 1: Technical/Quant Analyst ──────────────────────────────────
$Agent1 = Start-Job -Name "TechnicalAgent" -ScriptBlock {
    param($url, $headers, $ticker, $dir)
    $h = @{ "X-TRADER-KEY" = $headers["X-TRADER-KEY"]; "Content-Type" = "application/json" }
    $body = @{
        message = "You are a TECHNICAL ANALYST. Analyze $ticker using ONLY quantitative models (GARCH volatility, Kalman trend, regression forecast, Monte Carlo simulation, HMM regime). Give a verdict: STRONG BUY, BUY, HOLD, SELL, or STRONG SELL. Include your confidence level 0-100%."
    } | ConvertTo-Json
    try {
        $r = Invoke-RestMethod -Uri "$url/chat" -Method POST -Headers $h -Body $body -TimeoutSec 120
        $r | ConvertTo-Json -Depth 10 | Set-Content "$dir/agent1-technical.json"
    } catch {
        @{ response = "Agent 1 failed: $($_.Exception.Message)" } | ConvertTo-Json | Set-Content "$dir/agent1-technical.json"
    }
} -ArgumentList $ApiUrl, $Headers, $Ticker, $OutputDir

# ── Agent 2: Fundamental/News Analyst ─────────────────────────────────
$Agent2 = Start-Job -Name "FundamentalAgent" -ScriptBlock {
    param($url, $headers, $ticker, $dir)
    $h = @{ "X-TRADER-KEY" = $headers["X-TRADER-KEY"]; "Content-Type" = "application/json" }
    $body = @{
        message = "You are a FUNDAMENTAL ANALYST. Analyze $ticker using news sentiment, web search for latest developments, and intelligence reports. Focus on catalysts, earnings, macro factors, and news flow. Give a verdict: STRONG BUY, BUY, HOLD, SELL, or STRONG SELL. Include your confidence level 0-100%."
    } | ConvertTo-Json
    try {
        $r = Invoke-RestMethod -Uri "$url/chat" -Method POST -Headers $h -Body $body -TimeoutSec 120
        $r | ConvertTo-Json -Depth 10 | Set-Content "$dir/agent2-fundamental.json"
    } catch {
        @{ response = "Agent 2 failed: $($_.Exception.Message)" } | ConvertTo-Json | Set-Content "$dir/agent2-fundamental.json"
    }
} -ArgumentList $ApiUrl, $Headers, $Ticker, $OutputDir

# ── Agent 3: Risk-First Analyst ───────────────────────────────────────
$Agent3 = Start-Job -Name "RiskAgent" -ScriptBlock {
    param($url, $headers, $ticker, $dir)
    $h = @{ "X-TRADER-KEY" = $headers["X-TRADER-KEY"]; "Content-Type" = "application/json" }
    $body = @{
        message = "You are a RISK MANAGER. Analyze $ticker focusing on downside risk: GARCH volatility, Monte Carlo worst-case scenarios, HMM regime (bear probability), news sentiment for negative catalysts. Give a verdict: STRONG BUY, BUY, HOLD, SELL, or STRONG SELL. Include your confidence level 0-100%. Be conservative."
    } | ConvertTo-Json
    try {
        $r = Invoke-RestMethod -Uri "$url/chat" -Method POST -Headers $h -Body $body -TimeoutSec 120
        $r | ConvertTo-Json -Depth 10 | Set-Content "$dir/agent3-risk.json"
    } catch {
        @{ response = "Agent 3 failed: $($_.Exception.Message)" } | ConvertTo-Json | Set-Content "$dir/agent3-risk.json"
    }
} -ArgumentList $ApiUrl, $Headers, $Ticker, $OutputDir

# Wait for all agents
Write-Host "Waiting for 3 agents..." -ForegroundColor Gray
@($Agent1, $Agent2, $Agent3) | Wait-Job | Out-Null
@($Agent1, $Agent2, $Agent3) | ForEach-Object {
    $j = $_
    $color = if ($j.State -eq 'Completed') { 'Green' } else { 'Red' }
    Write-Host "  [$($j.Name)] $(if ($j.State -eq 'Completed') { 'Done' } else { 'Failed' })" -ForegroundColor $color
}
@($Agent1, $Agent2, $Agent3) | Remove-Job

# ── Consensus Evaluation ──────────────────────────────────────────────
Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  CONSENSUS ANALYSIS: $Ticker" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan

$Results = @("agent1-technical", "agent2-fundamental", "agent3-risk") | ForEach-Object {
    $file = "$OutputDir/$_.json"
    if (Test-Path $file) {
        $data = Get-Content $file -Raw | ConvertFrom-Json
        @{ name = $_; response = $data.response; tools = $data.toolsUsed; toolCount = $data.toolsCount }
    } else {
        @{ name = $_; response = "No data"; tools = @(); toolCount = 0 }
    }
}

foreach ($r in $Results) {
    Write-Host ""
    Write-Host "--- $($r.name) ---" -ForegroundColor Yellow
    Write-Host "Tools used: $($r.toolCount)" -ForegroundColor Gray
    $response = $r.response
    if ($response.Length -gt 500) { $response = $response.Substring(0, 500) + "..." }
    Write-Host $response
}

Write-Host ""
Write-Host "Full reports in: $OutputDir/" -ForegroundColor Gray
Write-Host "============================================" -ForegroundColor Cyan
