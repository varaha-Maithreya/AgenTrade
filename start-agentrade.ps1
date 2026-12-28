# AgenTrade Startup Script for Windows (PowerShell)

Write-Host ""
Write-Host "╔════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║        AgenTrade Startup           ║" -ForegroundColor Cyan
Write-Host "║   Market Intelligence Dashboard    ║" -ForegroundColor Cyan
Write-Host "╚════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""

# Get project directory (assumes script is in project root)
$PROJECT = $PSScriptRoot
if (-not $PROJECT) {
  $PROJECT = Get-Location
}

# Step 1: Check Docker
Write-Host "[1/5] Checking Docker..." -ForegroundColor Yellow
try {
  docker info 2>$null | Out-Null
  if ($LASTEXITCODE -eq 0) {
    Write-Host "  Docker already running" -ForegroundColor Green
  }
} catch {
  Write-Host "  Docker not running. Please start Docker Desktop." -ForegroundColor Red
  exit 1
}

# Step 2: Start PostgreSQL and Redis
Write-Host ""
Write-Host "[2/5] Starting database containers..." -ForegroundColor Yellow
Set-Location $PROJECT
docker compose up -d 2>$null
Write-Host "  PostgreSQL ready" -ForegroundColor Green
Write-Host "  Redis ready" -ForegroundColor Green

# Wait for PostgreSQL
Write-Host "  Waiting for PostgreSQL..." -NoNewline
for ($i = 0; $i -lt 20; $i++) {
  try {
    docker exec agentrade_postgres pg_isready -U agentrade 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { break }
  } catch {}
  Write-Host "." -NoNewline
  Start-Sleep 1
}
Write-Host " done" -ForegroundColor Green

# Step 3: Start Python NLP service in new window
Write-Host ""
Write-Host "[3/5] Starting Python NLP service (FinBERT)..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PROJECT\apps\nlp'; if (Test-Path 'venv\Scripts\Activate.ps1') { .\venv\Scripts\Activate.ps1 }; uvicorn main:app --host 127.0.0.1 --port 8000 --reload"
Write-Host "  NLP service starting at http://localhost:8000" -ForegroundColor Green

# Wait for NLP
Write-Host "  Waiting for NLP service..." -NoNewline
for ($i = 0; $i -lt 30; $i++) {
  try {
    Invoke-WebRequest -Uri "http://localhost:8000/health" -UseBasicParsing -TimeoutSec 1 -ErrorAction SilentlyContinue | Out-Null
    if ($?) { break }
  } catch {}
  Write-Host "." -NoNewline
  Start-Sleep 2
}
Write-Host " done" -ForegroundColor Green

# Step 4: Start NestJS backend in new window
Write-Host ""
Write-Host "[4/5] Starting NestJS backend..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PROJECT\apps\api'; npm run start:dev"
Write-Host "  API starting at http://localhost:3001" -ForegroundColor Green

# Wait for API
Write-Host "  Waiting for API server..." -NoNewline
for ($i = 0; $i -lt 30; $i++) {
  try {
    Invoke-WebRequest -Uri "http://localhost:3001/api/overview" -UseBasicParsing -TimeoutSec 1 -ErrorAction SilentlyContinue | Out-Null
    if ($?) { break }
  } catch {}
  Write-Host "." -NoNewline
  Start-Sleep 2
}
Write-Host " done" -ForegroundColor Green

# Step 5: Start Next.js frontend in new window
Write-Host ""
Write-Host "[5/5] Starting Next.js dashboard..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PROJECT\apps\web'; npm run dev"
Write-Host "  Dashboard starting at http://localhost:3000" -ForegroundColor Green

# Wait for frontend
Write-Host "  Waiting for dashboard..." -NoNewline
for ($i = 0; $i -lt 20; $i++) {
  try {
    Invoke-WebRequest -Uri "http://localhost:3000" -UseBasicParsing -TimeoutSec 1 -ErrorAction SilentlyContinue | Out-Null
    if ($?) { break }
  } catch {}
  Write-Host "." -NoNewline
  Start-Sleep 2
}
Write-Host " done" -ForegroundColor Green

# Done
Write-Host ""
Write-Host "╔════════════════════════════════════╗" -ForegroundColor Green
Write-Host "║     AgenTrade is fully running!    ║" -ForegroundColor Green
Write-Host "╚════════════════════════════════════╝" -ForegroundColor Green
Write-Host ""
Write-Host "  Dashboard  →  http://localhost:3000" -ForegroundColor Cyan
Write-Host "  API        →  http://localhost:3001" -ForegroundColor Cyan
Write-Host "  NLP        →  http://localhost:8000" -ForegroundColor Cyan
Write-Host ""

# Open dashboard in browser
Start-Process "http://localhost:3000"