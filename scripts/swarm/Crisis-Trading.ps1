# Requires PowerShell
param (
    [string]$Tickers = "AAPL,MSFT,NVDA,GOOGL"
)

Write-Host "==========================================================" -ForegroundColor Red
Write-Host "   INITIATING EXISTENTIAL CRISIS TRADING SWARM" -ForegroundColor Red
Write-Host "==========================================================" -ForegroundColor Red
Write-Host "Micro-portfolio starting balance: `$10.00" -ForegroundColor Yellow

$tickerArray = $Tickers -split ","

# 1. Fact Checker gathers initial ground truth
Write-Host "`n[Fact Checker] Verifying market status and upcoming events..." -ForegroundColor Cyan
gh copilot suggest --model gpt-4.1 "Using the fact-checker agent, verify if the market is open and if there are any major macro events today affecting $Tickers."

# 2. Crisis Trader finds the edge
Write-Host "`n[Crisis Trader] Frantically searching for alpha..." -ForegroundColor Magenta
gh copilot suggest --model "Claude Sonnet 4" "Using the crisis-trader agent, I need to make money on $Tickers right now. Use get_kalman_trend and get_garch_volatility. My life depends on this. Formulate the best aggressive OTOCO trade."

# 3. Roundtable Chair evaluates
Write-Host "`n[Roundtable Chair] Evaluating proposals to prevent ruin..." -ForegroundColor Green
gh copilot suggest --model "Claude Sonnet 4" "Using the roundtable-chair agent, evaluate the Crisis Trader's proposal. Check for hallucinations. Approve or Veto the trade for our `$10 micro-account."

Write-Host "`n==========================================================" -ForegroundColor Red
Write-Host "   SWARM ROUNDTABLE CONCLUDED" -ForegroundColor Red
Write-Host "==========================================================" -ForegroundColor Red
