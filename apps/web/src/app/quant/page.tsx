'use client'

import { useState, useEffect, useRef, useCallback, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { cn } from '@/lib/utils'

// ── Types ──

interface AlgoDoc {
  id: string
  category: string
  title: string
  subtitle: string
  formula: string
  explanation: string
  howToRead: string
  example: string
  params: { name: string; desc: string }[]
  endpoint: string
  color: string
  icon: string
}

// ── Data ──

const ALGOS: AlgoDoc[] = [
  {
    id: 'backtest',
    category: 'Backtesting',
    title: 'Strategy Backtesting',
    subtitle: 'Test trading strategies against historical data',
    formula: 'P&L = Σ(exit_price − entry_price) × shares',
    explanation:
      'Simulates executing trades based on a strategy\'s rules using historical price data. Three strategies are available: Signal Follow (buys on STRONG_BUY/BUY signals, sells on SELL/STRONG_SELL), Moving Average Crossover (buys when SMA20 crosses above SMA50), and RSI Reversion (buys when RSI < 30, sells when RSI > 70). Each trade\'s entry/exit price, holding period, and P&L are tracked.',
    howToRead:
      'Look at Win Rate (>55% is good), Sharpe Ratio (>1.0 is excellent), Max Drawdown (<20% is acceptable), and Profit Factor (>1.5 is strong). A strategy with high win rate but low Sharpe may have small wins and catastrophic losses.',
    example: 'STRONG_BUY on NVDA at $120 → SELL at $135 → +12.5% return in 14 days',
    params: [
      { name: 'strategy', desc: 'signal_follow | ma_cross | rsi_reversion' },
      { name: 'ticker', desc: 'Stock symbol to backtest' },
      { name: 'startDate', desc: 'Backtest start date' },
      { name: 'endDate', desc: 'Backtest end date' },
      { name: 'initialCapital', desc: 'Starting portfolio value' },
    ],
    endpoint: 'POST /api/quant/backtest',
    color: '#3b82f6',
    icon: '📊',
  },
  {
    id: 'montecarlo',
    category: 'Simulation',
    title: 'Monte Carlo Simulation',
    subtitle: 'Project future returns using Geometric Brownian Motion',
    formula: 'dS = μ·dt + σ·dW  where  dW ~ N(0, √dt)',
    explanation:
      'Runs thousands of random price paths using Geometric Brownian Motion (GBM). Each path uses the stock\'s historical mean return (μ) and volatility (σ) with random normal shocks. With 10,000 simulations, you get a probability distribution of possible outcomes — not a single prediction but a range of what could happen.',
    howToRead:
      'The median (P50) is the most likely outcome. P5 shows the worst-case at 95% confidence — if P5 = -15%, there\'s only a 5% chance of losing more than 15%. The cone of uncertainty widens over time, reflecting increasing uncertainty. If P95 and P5 are far apart, the stock is highly unpredictable.',
    example: 'NVDA 30-day: P50 = +3.2%, P5 = -8.1%, P95 = +14.7%. 78% probability of positive return.',
    params: [
      { name: 'ticker', desc: 'Stock symbol' },
      { name: 'days', desc: 'Forecast horizon (default 30)' },
      { name: 'numSimulations', desc: 'Number of paths (default 10,000)' },
    ],
    endpoint: 'POST /api/quant/montecarlo/stock',
    color: '#8b5cf6',
    icon: '🎲',
  },
  {
    id: 'mvo',
    category: 'Optimization',
    title: 'Mean-Variance Optimization',
    subtitle: 'Find the optimal portfolio weights (Markowitz)',
    formula: 'max w\'μ − (λ/2) · w\'Σw  s.t.  Σwᵢ = 1',
    explanation:
      'Harry Markowitz\'s Nobel Prize-winning framework. Finds the portfolio weights that maximize expected return for a given level of risk (or minimize risk for a given return). Uses the covariance matrix of asset returns to account for diversification benefits — assets that move differently together reduce overall portfolio risk.',
    howToRead:
      'The Efficient Frontier shows the best possible return for each risk level. The tangency portfolio (max Sharpe) is the optimal risk-adjusted mix. Points below the frontier are suboptimal — you could get more return for the same risk. The minimum variance point is the safest portfolio.',
    example: 'Optimal mix: 40% AAPL, 25% NVDA, 20% MSFT, 15% GOOGL → Sharpe 1.8, Vol 12%',
    params: [
      { name: 'tickers', desc: 'Array of stock symbols' },
      { name: 'targetReturn', desc: 'Desired annual return % (optional)' },
      { name: 'riskAversion', desc: 'Risk tolerance 1-10 (default 3)' },
    ],
    endpoint: 'POST /api/quant/optimize/mvo',
    color: '#06b6d4',
    icon: '⚖️',
  },
  {
    id: 'black-scholes',
    category: 'Options',
    title: 'Black-Scholes Pricing',
    subtitle: 'Fair value of European options with Greeks',
    formula: 'C = S·N(d₁) − K·e⁻ʳᵀ·N(d₂)',
    explanation:
      'The foundational options pricing model. Calculates the theoretical fair value of European-style options based on spot price, strike, time to expiry, risk-free rate, and volatility. Also computes the "Greeks" — Delta (price sensitivity), Gamma (delta\'s rate of change), Theta (time decay), Vega (volatility sensitivity), and Rho (interest rate sensitivity).',
    howToRead:
      'If market price > BS price, the option is overvalued (sell). If market price < BS price, it\'s undervalued (buy). Delta of 0.60 means the option moves $0.60 for every $1 move in the stock. Theta of -0.05 means the option loses $0.05/day to time decay. High Gamma means delta changes rapidly — risky near expiry.',
    example: 'AAPL $200 call, 30 DTE, 25% vol → Price: $8.42, Delta: 0.58, Theta: -0.04',
    params: [
      { name: 'spot', desc: 'Current stock price' },
      { name: 'strike', desc: 'Option strike price' },
      { name: 'timeToExpiry', desc: 'Years to expiration' },
      { name: 'volatility', desc: 'Annualized volatility' },
      { name: 'riskFreeRate', desc: 'Risk-free rate (default 0.05)' },
    ],
    endpoint: 'POST /api/quant/options/bs',
    color: '#f59e0b',
    icon: '📈',
  },
  {
    id: 'factor-exposure',
    category: 'Analysis',
    title: 'Factor Exposure Analysis',
    subtitle: 'Decompose returns into style factor contributions',
    formula: 'z = (x − μ) / σ  for each factor dimension',
    explanation:
      'Measures how your portfolio tilts toward classic investment factors: Value (low P/E, P/B), Momentum (price trends), Quality (high ROE, margins), Size (market cap), Volatility (price stability), and Growth (revenue/EPS growth). Each factor is expressed as a z-score — how many standard deviations from the market average.',
    howToRead:
      'Positive z-score = tilted toward that factor. A value z-score of -1.5 means your portfolio is 1.5 standard deviations more "value-oriented" than the market. Momentum z of +2.0 means you\'re heavily tilted toward trending stocks. A well-diversified portfolio has moderate scores across factors, not extreme concentration in one.',
    example: 'Portfolio: Value z=-1.2, Momentum z=+1.8, Quality z=+0.5 → Growth-momentum tilt',
    params: [
      { name: 'tickers', desc: 'Portfolio holdings' },
      { name: 'weights', desc: 'Position weights (optional, equal if omitted)' },
    ],
    endpoint: 'POST /api/quant/factors/exposure',
    color: '#10b981',
    icon: '🔬',
  },
  {
    id: 'regime',
    category: 'Detection',
    title: 'Regime-Switching Detection',
    subtitle: 'Identify market states using k-means clustering',
    formula: 'Cluster: argmin ||x − cᵢ||²  on (return_mean, return_vol)',
    explanation:
      'Markets behave differently in different regimes. This algorithm clusters historical data into three states: Bull (high returns, low volatility), Bear (negative returns, high volatility), and Neutral (moderate both). Uses k-means clustering on annualized mean return and volatility. The Markov transition matrix shows the probability of switching between regimes.',
    howToRead:
      'Current regime tells you the market\'s current "mood." Transition matrix: if Bull→Bear = 0.15, there\'s a 15% chance of a bull-to-bear switch next period. High regime alignment (>70% of holdings in same regime) means concentrated systematic risk. Low alignment means diversification is working.',
    example: 'Current: BULL regime. Transition: Bull→Bull 72%, Bull→Neutral 20%, Bull→Bear 8%',
    params: [
      { name: 'ticker', desc: 'Stock symbol' },
      { name: 'lookbackDays', desc: 'History window (default 252)' },
    ],
    endpoint: 'POST /api/quant/regime/switching',
    color: '#ef4444',
    icon: '🔄',
  },
  {
    id: 'kelly',
    category: 'Sizing',
    title: 'Kelly Criterion',
    subtitle: 'Optimal position sizing based on edge',
    formula: 'f* = (p·b − q) / b  where b = win/loss ratio',
    explanation:
      'The Kelly Criterion tells you what fraction of your bankroll to bet when you have an edge. It maximizes long-term geometric growth. p = win probability, q = 1-p, b = average win / average loss. Full Kelly is aggressive — most practitioners use Half Kelly or Quarter Kelly to reduce volatility while still capturing most of the growth benefit.',
    howToRead:
      'Kelly fraction > 0 means you have an edge — bet that fraction. Kelly < 0 means no edge — don\'t bet. Half Kelly (Kelly/2) is the sweet spot for most traders: ~75% of full Kelly growth with 50% of the volatility. Never bet more than 25% on a single position regardless of Kelly.',
    example: 'Win rate 60%, avg win $200, avg loss $150 → Full Kelly: 26.7%, Half Kelly: 13.3%',
    params: [
      { name: 'ticker', desc: 'Stock symbol' },
      { name: 'winRate', desc: 'Historical win rate (0-1)' },
      { name: 'avgWin', desc: 'Average winning trade $' },
      { name: 'avgLoss', desc: 'Average losing trade $' },
    ],
    endpoint: 'POST /api/quant/optimize/kelly',
    color: '#ec4899',
    icon: '🎯',
  },
  {
    id: 'correlation',
    category: 'Risk',
    title: 'Correlation Matrix',
    subtitle: 'Pairwise Pearson correlation between assets',
    formula: 'ρ(X,Y) = Cov(X,Y) / (σₓ · σᵧ)',
    explanation:
      'Measures how asset returns move together. Pearson correlation ranges from -1 (perfect inverse) to +1 (perfect correlation). A correlation of 0 means no linear relationship. Low or negative correlations between holdings provide diversification benefits — when one asset falls, another may rise or stay stable.',
    howToRead:
      'Correlations > 0.7 mean assets move together — limited diversification benefit. Correlations < 0.3 provide good diversification. Negative correlations are rare but powerful hedging tools. During crises, correlations tend to converge toward 1.0 (everything falls together), which is why diversification can fail when you need it most.',
    example: 'AAPL-NVDA: 0.72 (high), AAPL-TLT: -0.15 (low neg), NVDA-GOLD: 0.08 (uncorrelated)',
    params: [
      { name: 'tickers', desc: 'Comma-separated symbols (min 2)' },
    ],
    endpoint: 'GET /api/quant/correlation?tickers=AAPL,NVDA,MSFT',
    color: '#6366f1',
    icon: '🔗',
  },
  {
    id: 'regression',
    category: 'Forecasting',
    title: 'Linear Regression Forecast',
    subtitle: 'OLS trend line with confidence intervals',
    formula: 'log(Pₜ) = α + β·t + εₜ  →  E[Pₜ₊ₙ] = e^(α + β·(t+n))',
    explanation:
      'Fits an OLS (Ordinary Least Squares) regression on the log-price time series. We use log prices because price movements are multiplicative, making log-linear regression more accurate for financial data. The slope β represents the expected daily drift in log-price space. Confidence intervals widen as the forecast horizon extends, reflecting increasing uncertainty.',
    howToRead:
      'The center line is the model\'s best estimate. The shaded band is the 95% prediction interval — there\'s a 95% chance the actual price falls within this range. A high R² (>0.70) means the trend is strong and the model fits well. A low R² (<0.40) means the price is noisy and the regression trend is unreliable.',
    example: 'NVDA 90d lookback: β=+0.003/day (+108% annualized), R²=0.82 → strong uptrend with reliable signal',
    params: [
      { name: 'ticker', desc: 'Stock symbol' },
      { name: 'lookbackDays', desc: 'History to fit regression on (default 90)' },
      { name: 'forecastDays', desc: 'Days to project forward (default 30)' },
    ],
    endpoint: 'POST /api/quant/regression/forecast',
    color: '#0ea5e9',
    icon: '📉',
  },
  {
    id: 'hmm',
    category: 'Detection',
    title: 'Hidden Markov Model',
    subtitle: 'Gaussian HMM with Baum-Welch + Viterbi decoding',
    formula: 'P(O|λ) via Forward-Backward · q* = argmax P(q|O,λ) via Viterbi',
    explanation:
      'A Hidden Markov Model assumes the market is always in one of K hidden regimes (e.g. Bull/Bear), each with its own Gaussian return distribution. We train the model using the Baum-Welch algorithm (an EM variant) to find emission parameters (μ,σ per state) and the transition matrix. The Viterbi algorithm then decodes the most likely state sequence. Unlike k-means, HMM is probabilistic and captures regime persistence.',
    howToRead:
      'Current State shows which regime the model believes the market is in right now. Transition Matrix: row=from state, col=to state — the diagonal shows regime persistence. High diagonal values (>0.85) mean regimes are sticky. State volatility tells you the risk level of each regime. Compare with simple Regime Detection (k-means) for convergence.',
    example: 'AAPL: Bull state (μ=+22%/yr, σ=14%), Bear state (μ=-18%/yr, σ=28%). Current: BULL. Transition: Bull→Bear: 8%',
    params: [
      { name: 'ticker', desc: 'Stock symbol' },
      { name: 'lookbackDays', desc: 'Training window (default 252)' },
      { name: 'numStates', desc: '2 (Bull/Bear) or 3 (Bull/Neutral/Bear)' },
    ],
    endpoint: 'POST /api/quant/hmm/analyze',
    color: '#a855f7',
    icon: '🧠',
  },
  {
    id: 'timesfm',
    category: 'Foundation Model',
    title: 'TimesFM Zero-Shot Forecast',
    subtitle: "Google Research's Time-series Foundation Model",
    formula: 'PatchTransformer(x) → Forecast(y)',
    explanation:
      "TimesFM (Time-series Foundation Model) is a 200M parameter transformer model trained by Google on 100 billion real-world time points. Unlike traditional models (ARIMA, LSTM) that need training on specific stocks, TimesFM is 'zero-shot' — it has learned the universal patterns of time series and can forecast any stock immediately without retraining. It uses a patch-based architecture to capture both local trends and long-term seasonalities.",
    howToRead:
      "The forecast line shows the model's point estimate. Shaded regions represent uncertainty patches. High confidence (>0.8) means the stock follows a pattern the model has seen many times before. TimesFM is particularly good at spotting trend reversals that traditional linear models miss.",
    example: 'NVDA: Trend continuation expected for 14 days, then consolidation. Confidence 0.92.',
    params: [
      { name: 'ticker', desc: 'Stock symbol' },
      { name: 'horizon', desc: 'Forecast horizon (default 32 days)' },
    ],
    endpoint: 'GET /api/quant/timesfm/forecast',
    color: '#4285F4',
    icon: '🤖',
  },
]

const CATEGORIES = ['All', 'Backtesting', 'Simulation', 'Optimization', 'Options', 'Analysis', 'Detection', 'Sizing', 'Risk', 'Forecasting', 'Foundation Model']

// ── 3D Canvas Component ──

function SimulationCanvas({ algoId }: { algoId: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const animRef = useRef<number>(0)
  const timeRef = useRef(0)

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const w = canvas.width
    const h = canvas.height
    timeRef.current += 0.016

    ctx.clearRect(0, 0, w, h)

    switch (algoId) {
      case 'montecarlo':
        drawMonteCarlo(ctx, w, h, timeRef.current)
        break
      case 'mvo':
        drawEfficientFrontier(ctx, w, h, timeRef.current)
        break
      case 'black-scholes':
        drawOptionsSurface(ctx, w, h, timeRef.current)
        break
      case 'regime':
        drawRegimeClusters(ctx, w, h, timeRef.current)
        break
      case 'backtest':
        drawBacktestEquity(ctx, w, h, timeRef.current)
        break
      case 'correlation':
        drawCorrelationHeatmap(ctx, w, h, timeRef.current)
        break
      case 'factor-exposure':
        drawFactorRadar(ctx, w, h, timeRef.current)
        break
      case 'kelly':
        drawKellyCurve(ctx, w, h, timeRef.current)
        break
      case 'regression':
        drawRegressionForecast(ctx, w, h, timeRef.current)
        break
      case 'hmm':
        drawHMMStates(ctx, w, h, timeRef.current)
        break
      default:
        drawMonteCarlo(ctx, w, h, timeRef.current)
    }

    animRef.current = requestAnimationFrame(draw)
  }, [algoId])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect()
      if (rect) {
        canvas.width = rect.width * (window.devicePixelRatio || 1)
        canvas.height = rect.height * (window.devicePixelRatio || 1)
        ctxScale(canvas)
      }
    }
    resize()
    window.addEventListener('resize', resize)
    animRef.current = requestAnimationFrame(draw)
    return () => {
      window.removeEventListener('resize', resize)
      cancelAnimationFrame(animRef.current)
    }
  }, [draw])

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full rounded-lg"
      style={{ imageRendering: 'auto' }}
    />
  )
}

function ctxScale(canvas: HTMLCanvasElement) {
  const dpr = window.devicePixelRatio || 1
  const ctx = canvas.getContext('2d')
  if (ctx) ctx.scale(dpr, dpr)
}

function drawMonteCarlo(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const numPaths = 80
  const days = 60
  const margin = 40
  const plotW = w - margin * 2
  const plotH = h - margin * 2

  // Grid
  ctx.strokeStyle = 'rgba(255,255,255,0.06)'
  ctx.lineWidth = 1
  for (let i = 0; i <= 5; i++) {
    const y = margin + (plotH / 5) * i
    ctx.beginPath()
    ctx.moveTo(margin, y)
    ctx.lineTo(w - margin, y)
    ctx.stroke()
  }

  // Simulated paths
  for (let p = 0; p < numPaths; p++) {
    const seed = p * 137.508
    ctx.beginPath()
    ctx.strokeStyle = `hsla(${220 + p * 1.5}, 70%, 65%, 0.25)`
    ctx.lineWidth = 1

    let price = 100
    for (let d = 0; d <= days; d++) {
      const x = margin + (d / days) * plotW
      const noise = Math.sin(seed + d * 0.3 + t * 0.5) * 2 + Math.cos(seed * 0.7 + d * 0.5) * 1.5
      price = Math.max(60, Math.min(160, price + noise * 0.3 + 0.05))
      const y = margin + plotH - ((price - 60) / 100) * plotH

      if (d === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }

  // Median line
  ctx.beginPath()
  ctx.strokeStyle = 'rgba(34, 197, 94, 0.8)'
  ctx.lineWidth = 2.5
  let median = 100
  for (let d = 0; d <= days; d++) {
    const x = margin + (d / days) * plotW
    median += 0.08 + Math.sin(t + d * 0.1) * 0.02
    const y = margin + plotH - ((median - 60) / 100) * plotH
    if (d === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()

  // Confidence band
  ctx.fillStyle = 'rgba(139, 92, 246, 0.1)'
  ctx.beginPath()
  for (let d = 0; d <= days; d++) {
    const x = margin + (d / days) * plotW
    const spread = 5 + d * 0.8
    const y = margin + plotH - ((median - 60 + spread) / 100) * plotH
    if (d === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  for (let d = days; d >= 0; d--) {
    const x = margin + (d / days) * plotW
    const spread = 5 + d * 0.8
    const y = margin + plotH - ((median - 60 - spread) / 100) * plotH
    ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.fill()

  // Labels
  ctx.fillStyle = 'rgba(255,255,255,0.4)'
  ctx.font = '11px monospace'
  ctx.fillText('P95', margin + 5, margin + 15)
  ctx.fillText('P50', margin + 5, margin + plotH / 2)
  ctx.fillText('P5', margin + 5, margin + plotH - 10)
  ctx.fillText('Day 0', margin, h - 10)
  ctx.fillText(`Day ${days}`, w - margin - 30, h - 10)
}

function drawEfficientFrontier(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const margin = 50
  const plotW = w - margin * 2
  const plotH = h - margin * 2

  // Axes
  ctx.strokeStyle = 'rgba(255,255,255,0.15)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(margin, margin)
  ctx.lineTo(margin, h - margin)
  ctx.lineTo(w - margin, h - margin)
  ctx.stroke()

  ctx.fillStyle = 'rgba(255,255,255,0.4)'
  ctx.font = '11px monospace'
  ctx.fillText('Return →', w / 2 - 20, h - 10)
  ctx.save()
  ctx.translate(12, h / 2)
  ctx.rotate(-Math.PI / 2)
  ctx.fillText('Risk →', 0, 0)
  ctx.restore()

  // Random portfolios
  for (let i = 0; i < 200; i++) {
    const seed = i * 73.7
    const risk = 5 + Math.abs(Math.sin(seed + t * 0.3)) * 20
    const maxReturn = 2 + risk * 0.8 - risk * risk * 0.01
    const return_ = maxReturn * (0.3 + Math.abs(Math.cos(seed * 1.3)) * 0.7)
    const x = margin + (risk / 25) * plotW
    const y = margin + plotH - (return_ / 20) * plotH

    ctx.beginPath()
    ctx.arc(x, y, 2, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(99, 102, 241, 0.3)'
    ctx.fill()
  }

  // Efficient frontier curve
  ctx.beginPath()
  ctx.strokeStyle = '#22c55e'
  ctx.lineWidth = 3
  for (let i = 0; i <= 50; i++) {
    const risk = 5 + (i / 50) * 20
    const return_ = 2 + risk * 0.8 - risk * risk * 0.01 + Math.sin(t + i * 0.2) * 0.1
    const x = margin + (risk / 25) * plotW
    const y = margin + plotH - (return_ / 20) * plotH
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()

  // Tangency point
  const tangencyRisk = 12
  const tangencyReturn = 2 + tangencyRisk * 0.8 - tangencyRisk * tangencyRisk * 0.01
  const tx = margin + (tangencyRisk / 25) * plotW
  const ty = margin + plotH - (tangencyReturn / 20) * plotH
  const pulse = 8 + Math.sin(t * 3) * 3
  ctx.beginPath()
  ctx.arc(tx, ty, pulse, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(245, 158, 11, 0.3)'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(tx, ty, 5, 0, Math.PI * 2)
  ctx.fillStyle = '#f59e0b'
  ctx.fill()
  ctx.fillStyle = '#f59e0b'
  ctx.font = 'bold 11px monospace'
  ctx.fillText('Max Sharpe', tx + 12, ty - 8)

  // Min variance point
  const mvRisk = 5
  const mvReturn = 2 + mvRisk * 0.8 - mvRisk * mvRisk * 0.01
  const mx = margin + (mvRisk / 25) * plotW
  const my = margin + plotH - (mvReturn / 20) * plotH
  ctx.beginPath()
  ctx.arc(mx, my, 4, 0, Math.PI * 2)
  ctx.fillStyle = '#3b82f6'
  ctx.fill()
  ctx.fillStyle = '#3b82f6'
  ctx.font = '10px monospace'
  ctx.fillText('Min Var', mx + 8, my + 15)
}

function drawOptionsSurface(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const margin = 40
  const plotW = w - margin * 2
  const plotH = h - margin * 2
  const gridSize = 20

  // 3D-like surface plot of option price vs strike and time
  for (let i = 0; i < gridSize; i++) {
    for (let j = 0; j < gridSize; j++) {
      const x = margin + (i / gridSize) * plotW
      const y = margin + (j / gridSize) * plotH

      const strike = 150 + i * 5
      const time = 0.1 + (j / gridSize) * 0.9
      const spot = 200
      const vol = 0.25
      const r = 0.05

      // Simplified BS call price
      const d1 = (Math.log(spot / strike) + (r + vol * vol / 2) * time) / (vol * Math.sqrt(time))
      const price = Math.max(0, spot * normalCDF(d1) - strike * Math.exp(-r * time) * normalCDF(d1 - vol * Math.sqrt(time)))

      const hue = Math.min(240, price * 15)
      const alpha = 0.6 + Math.sin(t + i * 0.3 + j * 0.2) * 0.2

      ctx.fillStyle = `hsla(${hue}, 80%, 55%, ${alpha})`
      const cellW = plotW / gridSize - 2
      const cellH = plotH / gridSize - 2
      ctx.fillRect(x, y, cellW, cellH)
    }
  }

  ctx.fillStyle = 'rgba(255,255,255,0.4)'
  ctx.font = '11px monospace'
  ctx.fillText('Strike →', w / 2 - 20, h - 10)
  ctx.save()
  ctx.translate(12, h / 2)
  ctx.rotate(-Math.PI / 2)
  ctx.fillText('Time →', 0, 0)
  ctx.restore()
}

function normalCDF(x: number): number {
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741
  const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911
  const sign = x < 0 ? -1 : 1
  const ax = Math.abs(x) / Math.sqrt(2)
  const t = 1.0 / (1.0 + p * ax)
  const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-ax * ax)
  return 0.5 * (1.0 + sign * y)
}

function drawRegimeClusters(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const cx = w / 2
  const cy = h / 2
  const maxR = Math.min(w, h) * 0.35

  // Three regime centers
  const regimes = [
    { label: 'BULL', x: 0.3, y: -0.3, color: '#22c55e', mean: 0.25, vol: 0.12 },
    { label: 'NEUTRAL', x: 0, y: 0.1, color: '#f59e0b', mean: 0.05, vol: 0.18 },
    { label: 'BEAR', x: -0.3, y: -0.2, color: '#ef4444', mean: -0.15, vol: 0.30 },
  ]

  // Scatter points
  for (let i = 0; i < 150; i++) {
    const seed = i * 97.3
    const regimeIdx = Math.floor(Math.abs(Math.sin(seed)) * 3) % 3
    const regime = regimes[regimeIdx]
    const spread = regime.vol * 2
    const px = regime.x + Math.sin(seed + t * 0.5) * spread * 0.3
    const py = regime.y + Math.cos(seed * 1.7 + t * 0.3) * spread * 0.3

    const x = cx + px * maxR * 2
    const y = cy + py * maxR * 2

    ctx.beginPath()
    ctx.arc(x, y, 3, 0, Math.PI * 2)
    ctx.fillStyle = regime.color + '60'
    ctx.fill()
  }

  // Regime centers with pulse
  for (const regime of regimes) {
    const x = cx + regime.x * maxR * 2
    const y = cy + regime.y * maxR * 2
    const pulse = 12 + Math.sin(t * 2) * 4

    ctx.beginPath()
    ctx.arc(x, y, pulse, 0, Math.PI * 2)
    ctx.fillStyle = regime.color + '20'
    ctx.fill()

    ctx.beginPath()
    ctx.arc(x, y, 6, 0, Math.PI * 2)
    ctx.fillStyle = regime.color
    ctx.fill()

    ctx.fillStyle = regime.color
    ctx.font = 'bold 12px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(regime.label, x, y - 18)
    ctx.font = '10px monospace'
    ctx.fillText(`μ=${(regime.mean * 100).toFixed(0)}% σ=${(regime.vol * 100).toFixed(0)}%`, x, y + 25)
    ctx.textAlign = 'start'
  }

  ctx.fillStyle = 'rgba(255,255,255,0.3)'
  ctx.font = '10px monospace'
  ctx.fillText('Return Mean →', cx + maxR * 1.2, cy + maxR * 1.5)
}

function drawBacktestEquity(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const margin = 40
  const plotW = w - margin * 2
  const plotH = h - margin * 2

  // Benchmark line
  ctx.beginPath()
  ctx.strokeStyle = 'rgba(255,255,255,0.2)'
  ctx.lineWidth = 1.5
  ctx.setLineDash([5, 5])
  let bench = 100
  for (let d = 0; d <= 252; d++) {
    const x = margin + (d / 252) * plotW
    bench *= 1 + 0.0003 + Math.sin(d * 0.05) * 0.005
    const y = margin + plotH - ((bench - 70) / 80) * plotH
    if (d === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()
  ctx.setLineDash([])

  // Strategy equity
  ctx.beginPath()
  ctx.strokeStyle = '#22c55e'
  ctx.lineWidth = 2.5
  let equity = 100
  for (let d = 0; d <= 252; d++) {
    const x = margin + (d / 252) * plotW
    const signal = Math.sin(d * 0.08 + t) > 0.3 ? 0.003 : -0.001
    equity *= 1 + signal + Math.sin(d * 0.1 + t * 2) * 0.008
    equity = Math.max(60, equity)
    const y = margin + plotH - ((equity - 60) / 90) * plotH
    if (d === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()

  // Fill under curve
  ctx.lineTo(margin + plotW, margin + plotH)
  ctx.lineTo(margin, margin + plotH)
  ctx.closePath()
  ctx.fillStyle = 'rgba(34, 197, 94, 0.08)'
  ctx.fill()

  ctx.fillStyle = 'rgba(255,255,255,0.3)'
  ctx.font = '10px monospace'
  ctx.fillText('Strategy', margin + 5, margin + 15)
  ctx.fillText('Benchmark', margin + 5, margin + 30)
}

function drawCorrelationHeatmap(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const tickers = ['AAPL', 'NVDA', 'MSFT', 'GOOGL', 'TSLA', 'AMZN']
  const n = tickers.length
  const margin = 60
  const cellSize = Math.min((w - margin * 2) / n, (h - margin * 2) / n)
  const offsetX = (w - cellSize * n) / 2
  const offsetY = (h - cellSize * n) / 2

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const seed = i * 31 + j * 17
      let corr = i === j ? 1 : Math.sin(seed + t * 0.5) * 0.5 + 0.2
      corr = Math.max(-1, Math.min(1, corr))

      const x = offsetX + j * cellSize
      const y = offsetY + i * cellSize

      const hue = corr > 0 ? 120 : 0
      const sat = Math.abs(corr) * 80
      const light = 30 + Math.abs(corr) * 20

      ctx.fillStyle = `hsl(${hue}, ${sat}%, ${light}%)`
      ctx.fillRect(x + 1, y + 1, cellSize - 2, cellSize - 2)

      ctx.fillStyle = 'rgba(255,255,255,0.8)'
      ctx.font = 'bold 11px monospace'
      ctx.textAlign = 'center'
      ctx.fillText(corr.toFixed(2), x + cellSize / 2, y + cellSize / 2 + 4)

      if (i === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)'
        ctx.font = '10px monospace'
        ctx.fillText(tickers[j], x + cellSize / 2, offsetY - 8)
      }
      if (j === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)'
        ctx.font = '10px monospace'
        ctx.textAlign = 'right'
        ctx.fillText(tickers[i], offsetX - 8, y + cellSize / 2 + 4)
        ctx.textAlign = 'start'
      }
    }
  }
}

function drawFactorRadar(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const cx = w / 2
  const cy = h / 2
  const maxR = Math.min(w, h) * 0.35
  const factors = ['Value', 'Momentum', 'Quality', 'Size', 'Volatility', 'Growth']
  const n = factors.length
  const angleStep = (Math.PI * 2) / n

  // Grid rings
  for (let ring = 1; ring <= 3; ring++) {
    const r = (maxR / 3) * ring
    ctx.beginPath()
    for (let i = 0; i <= n; i++) {
      const angle = angleStep * i - Math.PI / 2
      const x = cx + Math.cos(angle) * r
      const y = cy + Math.sin(angle) * r
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'
    ctx.lineWidth = 1
    ctx.stroke()
  }

  // Axes
  for (let i = 0; i < n; i++) {
    const angle = angleStep * i - Math.PI / 2
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(cx + Math.cos(angle) * maxR, cy + Math.sin(angle) * maxR)
    ctx.strokeStyle = 'rgba(255,255,255,0.1)'
    ctx.stroke()

    const lx = cx + Math.cos(angle) * (maxR + 18)
    const ly = cy + Math.sin(angle) * (maxR + 18)
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.font = '10px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(factors[i], lx, ly + 4)
  }

  // Data polygon
  ctx.beginPath()
  for (let i = 0; i <= n; i++) {
    const idx = i % n
    const angle = angleStep * idx - Math.PI / 2
    const val = 0.3 + Math.abs(Math.sin(idx * 2.1 + t * 0.5)) * 0.7
    const r = val * maxR
    const x = cx + Math.cos(angle) * r
    const y = cy + Math.sin(angle) * r
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.strokeStyle = '#10b981'
  ctx.lineWidth = 2.5
  ctx.stroke()
  ctx.fillStyle = 'rgba(16, 185, 129, 0.15)'
  ctx.fill()

  // Data points
  for (let i = 0; i < n; i++) {
    const angle = angleStep * i - Math.PI / 2
    const val = 0.3 + Math.abs(Math.sin(i * 2.1 + t * 0.5)) * 0.7
    const r = val * maxR
    const x = cx + Math.cos(angle) * r
    const y = cy + Math.sin(angle) * r
    ctx.beginPath()
    ctx.arc(x, y, 4, 0, Math.PI * 2)
    ctx.fillStyle = '#10b981'
    ctx.fill()
  }
}

function drawKellyCurve(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const margin = 50
  const plotW = w - margin * 2
  const plotH = h - margin * 2

  // Axes
  ctx.strokeStyle = 'rgba(255,255,255,0.15)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(margin, margin)
  ctx.lineTo(margin, h - margin)
  ctx.lineTo(w - margin, h - margin)
  ctx.stroke()

  ctx.fillStyle = 'rgba(255,255,255,0.4)'
  ctx.font = '11px monospace'
  ctx.fillText('Bet Size →', w / 2 - 20, h - 10)
  ctx.save()
  ctx.translate(12, h / 2)
  ctx.rotate(-Math.PI / 2)
  ctx.fillText('Growth Rate →', 0, 0)
  ctx.restore()

  // Kelly growth curve: G(f) = p·ln(1+f·b) + q·ln(1-f)
  const p = 0.6
  const b = 1.5
  const q = 1 - p
  const kellyF = (p * b - q) / b

  ctx.beginPath()
  ctx.strokeStyle = '#ec4899'
  ctx.lineWidth = 2.5
  for (let i = 0; i <= 100; i++) {
    const f = i / 100
    const growth = p * Math.log(1 + f * b) + q * Math.log(Math.max(0.01, 1 - f))
    const x = margin + f * plotW
    const y = margin + plotH / 2 - growth * plotH * 2
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()

  // Kelly optimal point
  const kellyGrowth = p * Math.log(1 + kellyF * b) + q * Math.log(1 - kellyF)
  const kx = margin + kellyF * plotW
  const ky = margin + plotH / 2 - kellyGrowth * plotH * 2
  const pulse = 8 + Math.sin(t * 3) * 3

  ctx.beginPath()
  ctx.arc(kx, ky, pulse, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(236, 72, 153, 0.3)'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(kx, ky, 5, 0, Math.PI * 2)
  ctx.fillStyle = '#ec4899'
  ctx.fill()

  ctx.fillStyle = '#ec4899'
  ctx.font = 'bold 11px monospace'
  ctx.fillText(`Kelly f*=${(kellyF * 100).toFixed(1)}%`, kx + 12, ky - 10)

  // Half Kelly
  const halfF = kellyF / 2
  const halfGrowth = p * Math.log(1 + halfF * b) + q * Math.log(1 - halfF)
  const hx = margin + halfF * plotW
  const hy = margin + plotH / 2 - halfGrowth * plotH * 2
  ctx.beginPath()
  ctx.arc(hx, hy, 4, 0, Math.PI * 2)
  ctx.fillStyle = '#3b82f6'
  ctx.fill()
  ctx.fillStyle = '#3b82f6'
  ctx.font = '10px monospace'
  ctx.fillText(`Half Kelly`, hx + 8, hy + 15)

  // Zero growth line
  ctx.beginPath()
  ctx.setLineDash([5, 5])
  ctx.strokeStyle = 'rgba(255,255,255,0.15)'
  ctx.moveTo(margin, margin + plotH / 2)
  ctx.lineTo(w - margin, margin + plotH / 2)
  ctx.stroke()
  ctx.setLineDash([])
}

function drawRegressionForecast(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const margin = 45
  const plotW = w - margin * 2
  const plotH = h - margin * 2
  const histDays = 60, forecastDays = 20, total = histDays + forecastDays

  // Axes
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'
  ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(margin, margin); ctx.lineTo(margin, h - margin); ctx.lineTo(w - margin, h - margin); ctx.stroke()

  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.font = '10px monospace'
  ctx.fillText('← History', margin + 4, margin + 14)
  ctx.fillText('Forecast →', w - margin - 60, margin + 14)

  // Vertical divider at history/forecast boundary
  const divX = margin + (histDays / total) * plotW
  ctx.setLineDash([4, 4])
  ctx.strokeStyle = 'rgba(255,255,255,0.2)'
  ctx.beginPath(); ctx.moveTo(divX, margin); ctx.lineTo(divX, h - margin); ctx.stroke()
  ctx.setLineDash([])

  // Simulate historical price
  let price = 100; const hist: number[] = []
  for (let d = 0; d < histDays; d++) {
    price += Math.sin(d * 0.15 + t * 0.4) * 1.5 + 0.08
    price = Math.max(70, price)
    hist.push(price)
  }

  // Fit slope visually
  const slope = (hist[hist.length - 1] - hist[0]) / histDays

  // Historical price path
  const minP = Math.min(...hist) - 5, maxP = Math.max(...hist) + 15
  const toY = (p: number) => margin + plotH - ((p - minP) / (maxP - minP)) * plotH
  const toX = (d: number) => margin + (d / total) * plotW

  ctx.beginPath(); ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5
  hist.forEach((p, d) => { if (d === 0) ctx.moveTo(toX(d), toY(p)); else ctx.lineTo(toX(d), toY(p)) })
  ctx.stroke()

  // OLS line (historical)
  const intercept = hist[0]
  ctx.beginPath(); ctx.strokeStyle = '#0ea5e9'; ctx.lineWidth = 2
  for (let d = 0; d < histDays; d++) {
    const p = intercept + slope * d
    if (d === 0) ctx.moveTo(toX(d), toY(p)); else ctx.lineTo(toX(d), toY(p))
  }
  ctx.stroke()

  // Forecast line + confidence cone
  const lastFit = intercept + slope * (histDays - 1)
  ctx.beginPath(); ctx.strokeStyle = '#0ea5e9'; ctx.lineWidth = 2; ctx.setLineDash([5, 3])
  for (let d = 0; d <= forecastDays; d++) {
    const p = lastFit + slope * d
    if (d === 0) ctx.moveTo(toX(histDays - 1 + d), toY(p)); else ctx.lineTo(toX(histDays - 1 + d), toY(p))
  }
  ctx.stroke(); ctx.setLineDash([])

  // Confidence band
  ctx.fillStyle = 'rgba(14, 165, 233, 0.12)'
  ctx.beginPath()
  for (let d = 0; d <= forecastDays; d++) {
    const x = toX(histDays - 1 + d); const spread = 1.96 * 2 * Math.sqrt(d + 1)
    if (d === 0) ctx.moveTo(x, toY(lastFit + slope * d + spread))
    else ctx.lineTo(x, toY(lastFit + slope * d + spread))
  }
  for (let d = forecastDays; d >= 0; d--) {
    const x = toX(histDays - 1 + d); const spread = 1.96 * 2 * Math.sqrt(d + 1)
    ctx.lineTo(x, toY(lastFit + slope * d - spread))
  }
  ctx.closePath(); ctx.fill()

  // R² label
  ctx.fillStyle = '#0ea5e9'; ctx.font = 'bold 11px monospace'
  ctx.fillText('R²=0.81', margin + 5, h - margin - 5)
  ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.font = '10px monospace'
  ctx.fillText('95% CI', w - margin - 45, h - margin - 5)
}

function drawHMMStates(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const margin = 40
  const plotW = w - margin * 2
  const plotH = h - margin * 2
  const days = 80

  // State sequence bar
  const barH = 18
  const barY  = margin + plotH * 0.15
  ctx.fillStyle = 'rgba(255,255,255,0.1)'
  ctx.fillRect(margin, barY, plotW, barH)

  const stateColors = ['#22c55e', '#ef4444']
  const stateLabels = ['BULL', 'BEAR']
  let state = 0
  for (let d = 0; d < days; d++) {
    const switchProb = Math.abs(Math.sin(d * 0.3 + t * 0.2)) > 0.85
    if (switchProb) state = 1 - state
    const x = margin + (d / days) * plotW
    const segW = plotW / days
    ctx.fillStyle = stateColors[state] + '90'
    ctx.fillRect(x, barY, segW + 1, barH)
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1
  ctx.strokeRect(margin, barY, plotW, barH)

  // Legend
  stateColors.forEach((col, i) => {
    const lx = margin + i * 80
    ctx.fillStyle = col; ctx.fillRect(lx, barY + barH + 6, 12, 10)
    ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = '10px monospace'
    ctx.fillText(stateLabels[i], lx + 16, barY + barH + 15)
  })

  // Emission distributions
  const distY = margin + plotH * 0.5
  const distH = plotH * 0.45
  const params = [{ mean: 0.22, vol: 0.14, color: '#22c55e' }, { mean: -0.18, vol: 0.28, color: '#ef4444' }]

  ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.font = '10px monospace'
  ctx.fillText('Return Distributions:', margin, distY - 6)

  params.forEach((p, i) => {
    const offsetX = margin + (i * plotW * 0.5)
    const distW = plotW * 0.45
    // Draw Gaussian curve
    ctx.beginPath(); ctx.strokeStyle = p.color; ctx.lineWidth = 2
    for (let xi = 0; xi < 60; xi++) {
      const x = offsetX + (xi / 60) * distW
      const returnVal = -0.6 + (xi / 60) * 1.2
      const pdf = Math.exp(-0.5 * ((returnVal - p.mean) / p.vol) ** 2) / (p.vol * Math.sqrt(2 * Math.PI))
      const y = distY + distH - Math.min(pdf * distH * p.vol * 2.5, distH - 5)
      if (xi === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
    }
    ctx.stroke()
    ctx.fillStyle = p.color
    ctx.font = 'bold 10px monospace'
    ctx.fillText(`${stateLabels[i]}: μ=${(p.mean * 100).toFixed(0)}% σ=${(p.vol * 100).toFixed(0)}%`, offsetX, distY + distH + 14)
  })

  // Transition matrix mini-display
  const tmX = w - margin - 80, tmY = barY
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.font = '9px monospace'
  ctx.fillText('Trans. Matrix', tmX, tmY - 4)
  const matrix = [[0.92, 0.08], [0.12, 0.88]]
  matrix.forEach((row, r) => {
    row.forEach((val, c2) => {
      const cx2 = tmX + c2 * 38, cy2 = tmY + r * 20
      const hue = val > 0.5 ? 120 : 0
      ctx.fillStyle = `hsla(${hue}, 60%, 40%, 0.8)`
      ctx.fillRect(cx2, cy2, 36, 18)
      ctx.fillStyle = 'white'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'
      ctx.fillText(val.toFixed(2), cx2 + 18, cy2 + 12)
      ctx.textAlign = 'start'
    })
  })
}

// ── Tool Card Shared Styles ──

const inputCls = 'w-full bg-bg-primary border border-border rounded-md px-3 py-1.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent'
const labelCls = 'block text-xs text-text-secondary mb-1'
const statCardCls = 'bg-bg-primary rounded-md border border-border p-3 text-center'

function StatBox({ label, value, color = 'text-text-primary' }: { label: string; value: string; color?: string }) {
  return (
    <div className={statCardCls}>
      <p className="text-xs text-text-muted mb-1">{label}</p>
      <p className={cn('text-sm font-semibold tabular-nums', color)}>{value}</p>
    </div>
  )
}

function Spinner() {
  return (
    <span className="inline-flex items-center justify-center gap-2">
      <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
      </svg>
      Running...
    </span>
  )
}

// ── Backtest Tool ──

interface BacktestResult {
  totalReturn: number
  winRate: number
  sharpeRatio: number
  maxDrawdown: number
  totalTrades: number
  profitFactor: number
}

function BacktestTool({ defaultTicker }: { defaultTicker?: string | null }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<BacktestResult | null>(null)
  const [form, setForm] = useState({
    ticker: defaultTicker || 'AAPL',
    strategy: 'ma_cross',
    startDate: '2025-01-01',
    endDate: new Date().toISOString().split('T')[0],
    initialCapital: '10000',
  })

  useEffect(() => {
    if (defaultTicker) {
      setForm(f => ({ ...f, ticker: defaultTicker }))
      setOpen(true) // Auto-open if a ticker is provided
    }
  }, [defaultTicker])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setResult(null)
    try {
      const res = await fetch('/api/quant/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticker: form.ticker.toUpperCase(),
          strategy: form.strategy,
          startDate: form.startDate,
          endDate: form.endDate,
          initialCapital: Number(form.initialCapital),
        }),
      })
      if (!res.ok) {
        const msg = await res.text()
        throw new Error(msg || `HTTP ${res.status}`)
      }
      const data = await res.json(); if (data.error) throw new Error(data.error); setResult(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-bg-secondary rounded-lg border border-border p-4">
      <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-xl">📊</span>
          <div className="text-left">
            <h3 className="text-sm font-semibold text-text-primary">Backtest</h3>
            <p className="text-xs text-text-secondary">Test strategies against historical data</p>
          </div>
        </div>
        <span className="text-text-muted text-lg">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div className="mt-4 space-y-4">
          <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Ticker</label>
              <input className={inputCls} value={form.ticker} onChange={(e) => setForm({ ...form, ticker: e.target.value })} placeholder="AAPL" required />
            </div>
            <div>
              <label className={labelCls}>Strategy</label>
              <select className={inputCls} value={form.strategy} onChange={(e) => setForm({ ...form, strategy: e.target.value })}>
                <option value="signal_follow">Signal Follow</option>
                <option value="ma_cross">MA Crossover</option>
                <option value="rsi_reversion">RSI Reversion</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Start Date</label>
              <input type="date" className={inputCls} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} required />
            </div>
            <div>
              <label className={labelCls}>End Date</label>
              <input type="date" className={inputCls} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} required />
            </div>
            <div className="col-span-2">
              <label className={labelCls}>Initial Capital ($)</label>
              <input type="number" className={inputCls} value={form.initialCapital} onChange={(e) => setForm({ ...form, initialCapital: e.target.value })} min="100" required />
            </div>
            <div className="col-span-2">
              <button type="submit" disabled={loading} className="w-full bg-accent hover:bg-accent/80 disabled:opacity-50 text-white text-sm font-medium rounded-md px-4 py-2 transition-colors">
                {loading ? <Spinner /> : 'Run Backtest'}
              </button>
            </div>
          </form>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          {result && (
            <div className="grid grid-cols-3 gap-2">
              <StatBox label="Total Return" value={`${result.totalReturn.toFixed(2)}%`} color={result.totalReturn >= 0 ? 'text-bullish' : 'text-bearish'} />
              <StatBox label="Win Rate" value={`${result.winRate.toFixed(1)}%`} />
              <StatBox label="Sharpe Ratio" value={result.sharpeRatio.toFixed(2)} />
              <StatBox label="Max Drawdown" value={`${result.maxDrawdown.toFixed(2)}%`} color="text-bearish" />
              <StatBox label="Total Trades" value={String(result.totalTrades)} />
              <StatBox label="Profit Factor" value={result.profitFactor.toFixed(2)} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Monte Carlo Tool ──

interface MonteCarloResult {
  p50: number
  p5: number
  p95: number
  probPositive: number
  currentPrice?: number
  mu?: number
  sigma?: number
}

function MonteCarloTool({ defaultTicker }: { defaultTicker?: string | null }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<MonteCarloResult | null>(null)
  const [form, setForm] = useState({ ticker: defaultTicker || 'AAPL', days: '30', numSimulations: '1000' })

  useEffect(() => {
    if (defaultTicker) {
      setForm(f => ({ ...f, ticker: defaultTicker }))
      setOpen(true)
    }
  }, [defaultTicker])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setResult(null)
    try {
      const res = await fetch('/api/quant/montecarlo/stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticker: form.ticker.toUpperCase(),
          days: Number(form.days),
          numSimulations: Number(form.numSimulations),
        }),
      })
      if (!res.ok) {
        const msg = await res.text()
        throw new Error(msg || `HTTP ${res.status}`)
      }
      const data = await res.json()
      // Flatten API response: convert price percentiles to % returns
      const p50Pct = data.currentPrice > 0 ? ((data.endPricePercentiles.p50 - data.currentPrice) / data.currentPrice) * 100 : 0
      const p5Pct  = data.currentPrice > 0 ? ((data.endPricePercentiles.p5  - data.currentPrice) / data.currentPrice) * 100 : 0
      const p95Pct = data.currentPrice > 0 ? ((data.endPricePercentiles.p95 - data.currentPrice) / data.currentPrice) * 100 : 0
      setResult({
        p50: p50Pct,
        p5: p5Pct,
        p95: p95Pct,
        probPositive: (data.probabilityPositiveReturn ?? 0) * 100,
        currentPrice: data.currentPrice,
        mu: data.mu,
        sigma: data.sigma,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-bg-secondary rounded-lg border border-border p-4">
      <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-xl">&#127922;</span>
          <div className="text-left">
            <h3 className="text-sm font-semibold text-text-primary">Monte Carlo</h3>
            <p className="text-xs text-text-secondary">Simulate future price paths</p>
          </div>
        </div>
        <span className="text-text-muted text-lg">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div className="mt-4 space-y-4">
          <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Ticker</label>
              <input className={inputCls} value={form.ticker} onChange={(e) => setForm({ ...form, ticker: e.target.value })} placeholder="AAPL" required />
            </div>
            <div>
              <label className={labelCls}>Days</label>
              <input type="number" className={inputCls} value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} min="1" max="365" required />
            </div>
            <div className="col-span-2">
              <label className={labelCls}>Simulations</label>
              <input type="number" className={inputCls} value={form.numSimulations} onChange={(e) => setForm({ ...form, numSimulations: e.target.value })} min="100" max="10000" required />
            </div>
            <div className="col-span-2">
              <button type="submit" disabled={loading} className="w-full bg-accent hover:bg-accent/80 disabled:opacity-50 text-white text-sm font-medium rounded-md px-4 py-2 transition-colors">
                {loading ? <Spinner /> : 'Run Simulation'}
              </button>
            </div>
          </form>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          {result && (
            <div className="grid grid-cols-2 gap-2">
              <StatBox label="Median (P50)" value={`${result.p50.toFixed(2)}%`} color={result.p50 >= 0 ? 'text-bullish' : 'text-bearish'} />
              <StatBox label="Worst Case (P5)" value={`${result.p5.toFixed(2)}%`} color="text-bearish" />
              <StatBox label="Best Case (P95)" value={`${result.p95.toFixed(2)}%`} color="text-bullish" />
              <StatBox label="Prob. Positive" value={`${result.probPositive.toFixed(1)}%`} color={result.probPositive >= 50 ? 'text-bullish' : 'text-bearish'} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Black-Scholes Tool ──

interface BSResult {
  price: number
  delta: number
  gamma: number
  theta: number
  vega: number
  rho: number
}

function BlackScholesTool() {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<BSResult | null>(null)
  const [form, setForm] = useState({
    spot: '200',
    strike: '200',
    timeToExpiry: '0.25',
    volatility: '0.25',
    riskFreeRate: '0.05',
    optionType: 'call',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setResult(null)
    try {
      const res = await fetch('/api/quant/options/bs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          spot: Number(form.spot),
          strike: Number(form.strike),
          timeToExpiry: Number(form.timeToExpiry),
          volatility: Number(form.volatility),
          riskFreeRate: Number(form.riskFreeRate),
          optionType: form.optionType,
        }),
      })
      if (!res.ok) {
        const msg = await res.text()
        throw new Error(msg || `HTTP ${res.status}`)
      }
      const data = await res.json(); if (data.error) throw new Error(data.error); setResult(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-bg-secondary rounded-lg border border-border p-4">
      <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-xl">&#128200;</span>
          <div className="text-left">
            <h3 className="text-sm font-semibold text-text-primary">Options Pricing (Black-Scholes)</h3>
            <p className="text-xs text-text-secondary">Fair value and Greeks for European options</p>
          </div>
        </div>
        <span className="text-text-muted text-lg">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div className="mt-4 space-y-4">
          <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Spot Price ($)</label>
              <input type="number" className={inputCls} value={form.spot} onChange={(e) => setForm({ ...form, spot: e.target.value })} step="0.01" required />
            </div>
            <div>
              <label className={labelCls}>Strike Price ($)</label>
              <input type="number" className={inputCls} value={form.strike} onChange={(e) => setForm({ ...form, strike: e.target.value })} step="0.01" required />
            </div>
            <div>
              <label className={labelCls}>Time to Expiry (years)</label>
              <input type="number" className={inputCls} value={form.timeToExpiry} onChange={(e) => setForm({ ...form, timeToExpiry: e.target.value })} step="0.01" min="0.01" required />
            </div>
            <div>
              <label className={labelCls}>Volatility (0–1)</label>
              <input type="number" className={inputCls} value={form.volatility} onChange={(e) => setForm({ ...form, volatility: e.target.value })} step="0.01" min="0.01" max="5" required />
            </div>
            <div>
              <label className={labelCls}>Risk-Free Rate</label>
              <input type="number" className={inputCls} value={form.riskFreeRate} onChange={(e) => setForm({ ...form, riskFreeRate: e.target.value })} step="0.001" required />
            </div>
            <div>
              <label className={labelCls}>Option Type</label>
              <select className={inputCls} value={form.optionType} onChange={(e) => setForm({ ...form, optionType: e.target.value })}>
                <option value="call">Call</option>
                <option value="put">Put</option>
              </select>
            </div>
            <div className="col-span-2">
              <button type="submit" disabled={loading} className="w-full bg-accent hover:bg-accent/80 disabled:opacity-50 text-white text-sm font-medium rounded-md px-4 py-2 transition-colors">
                {loading ? <Spinner /> : 'Price Option'}
              </button>
            </div>
          </form>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          {result && (
            <div className="grid grid-cols-3 gap-2">
              <StatBox label="Price" value={`$${result.price.toFixed(4)}`} />
              <StatBox label="Delta" value={result.delta.toFixed(4)} />
              <StatBox label="Gamma" value={result.gamma.toFixed(4)} />
              <StatBox label="Theta" value={result.theta.toFixed(4)} color="text-bearish" />
              <StatBox label="Vega" value={result.vega.toFixed(4)} />
              <StatBox label="Rho" value={result.rho.toFixed(4)} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Portfolio MVO Tool ──

interface MVOResult {
  weights: Record<string, number>
  expectedReturn: number
  volatility: number
  sharpeRatio: number
}

function MVOTool({ defaultTickers }: { defaultTickers?: string[] }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<MVOResult | null>(null)
  const [tickers, setTickers] = useState(defaultTickers?.join(',') || 'AAPL,NVDA,MSFT,GOOGL')
  const [riskAversion, setRiskAversion] = useState(3)

  useEffect(() => {
    if (defaultTickers && defaultTickers.length > 0) {
      setTickers(defaultTickers.join(','))
      setOpen(true)
    }
  }, [defaultTickers])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setResult(null)
    try {
      const tickerList = tickers.split(',').map((t) => t.trim().toUpperCase()).filter(Boolean)
      const res = await fetch('/api/quant/optimize/mvo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tickers: tickerList, riskAversion }),
      })
      if (!res.ok) {
        const msg = await res.text()
        throw new Error(msg || `HTTP ${res.status}`)
      }
      const data = await res.json()
      // API returns weights as array [{ticker, weight}], convert to object
      const weightsObj: Record<string, number> = {}
      if (Array.isArray(data.weights)) {
        for (const w of data.weights) weightsObj[w.ticker] = w.weight
      } else {
        Object.assign(weightsObj, data.weights ?? {})
      }
      setResult({
        weights: weightsObj,
        expectedReturn: data.expectedReturn ?? 0,
        volatility: data.expectedVolatility ?? data.volatility ?? 0,
        sharpeRatio: data.sharpeRatio ?? 0,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-bg-secondary rounded-lg border border-border p-4">
      <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-xl">&#9878;</span>
          <div className="text-left">
            <h3 className="text-sm font-semibold text-text-primary">Portfolio Optimizer (MVO)</h3>
            <p className="text-xs text-text-secondary">Markowitz mean-variance optimization</p>
          </div>
        </div>
        <span className="text-text-muted text-lg">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div className="mt-4 space-y-4">
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className={labelCls}>Tickers (comma-separated)</label>
              <input className={inputCls} value={tickers} onChange={(e) => setTickers(e.target.value)} placeholder="AAPL,NVDA,MSFT" required />
            </div>
            <div>
              <label className={labelCls}>Risk Aversion: {riskAversion}</label>
              <input
                type="range"
                min={1}
                max={10}
                value={riskAversion}
                onChange={(e) => setRiskAversion(Number(e.target.value))}
                className="w-full accent-accent"
              />
              <div className="flex justify-between text-xs text-text-muted mt-0.5">
                <span>1 (aggressive)</span>
                <span>10 (conservative)</span>
              </div>
            </div>
            <button type="submit" disabled={loading} className="w-full bg-accent hover:bg-accent/80 disabled:opacity-50 text-white text-sm font-medium rounded-md px-4 py-2 transition-colors">
              {loading ? <Spinner /> : 'Optimize Portfolio'}
            </button>
          </form>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          {result && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <StatBox label="Expected Return" value={`${result.expectedReturn.toFixed(2)}%`} color="text-bullish" />
                <StatBox label="Volatility" value={`${result.volatility.toFixed(2)}%`} />
                <StatBox label="Sharpe Ratio" value={result.sharpeRatio.toFixed(2)} />
              </div>
              <div className="space-y-1">
                <p className="text-xs text-text-secondary font-medium uppercase tracking-wide">Optimal Weights</p>
                {Object.entries(result.weights).map(([ticker, weight]) => (
                  <div key={ticker} className="flex items-center gap-2">
                    <span className="text-xs font-mono text-accent w-16">{ticker}</span>
                    <div className="flex-1 bg-bg-primary rounded-full h-1.5">
                      <div className="bg-accent h-1.5 rounded-full" style={{ width: `${(weight * 100).toFixed(1)}%` }} />
                    </div>
                    <span className="text-xs font-mono tabular-nums text-text-primary w-12 text-right">{(weight * 100).toFixed(1)}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Regime Detection Tool ──

interface RegimeResult {
  currentRegime: 'BULL' | 'BEAR' | 'NEUTRAL'
  transitionMatrix: number[][]
  regimeLabels: string[]
}

function RegimeTool({ defaultTicker }: { defaultTicker?: string | null }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<RegimeResult | null>(null)
  const [form, setForm] = useState({ ticker: defaultTicker || 'SPY', lookbackDays: '252' })

  useEffect(() => {
    if (defaultTicker) {
      setForm(f => ({ ...f, ticker: defaultTicker }))
      setOpen(true)
    }
  }, [defaultTicker])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setResult(null)
    try {
      const res = await fetch('/api/quant/regime/switching', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticker: form.ticker.toUpperCase(),
          lookbackDays: Number(form.lookbackDays),
        }),
      })
      if (!res.ok) {
        const msg = await res.text()
        throw new Error(msg || `HTTP ${res.status}`)
      }
      const data = await res.json()
      // Add regimeLabels if not returned by API
      setResult({
        ...data,
        regimeLabels: data.regimeLabels ?? ['BULL', 'NEUTRAL', 'BEAR'],
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
    } finally {
      setLoading(false)
    }
  }

  const regimeColor = (r: string) =>
    r === 'BULL' ? 'text-bullish bg-bullish/10 border-bullish/30' :
    r === 'BEAR' ? 'text-bearish bg-bearish/10 border-bearish/30' :
    'text-yellow-400 bg-yellow-400/10 border-yellow-400/30'

  return (
    <div className="bg-bg-secondary rounded-lg border border-border p-4">
      <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-xl">🔄</span>
          <div className="text-left">
            <h3 className="text-sm font-semibold text-text-primary">Regime Detection</h3>
            <p className="text-xs text-text-secondary">Identify market states via k-means clustering</p>
          </div>
        </div>
        <span className="text-text-muted text-lg">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div className="mt-4 space-y-4">
          <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Ticker</label>
              <input className={inputCls} value={form.ticker} onChange={(e) => setForm({ ...form, ticker: e.target.value })} placeholder="SPY" required />
            </div>
            <div>
              <label className={labelCls}>Lookback Days</label>
              <input type="number" className={inputCls} value={form.lookbackDays} onChange={(e) => setForm({ ...form, lookbackDays: e.target.value })} min="30" max="1260" required />
            </div>
            <div className="col-span-2">
              <button type="submit" disabled={loading} className="w-full bg-accent hover:bg-accent/80 disabled:opacity-50 text-white text-sm font-medium rounded-md px-4 py-2 transition-colors">
                {loading ? <Spinner /> : 'Detect Regime'}
              </button>
            </div>
          </form>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          {result && (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="text-xs text-text-secondary">Current Regime:</span>
                <span className={cn('text-xs font-bold px-3 py-1 rounded-full border', regimeColor(result.currentRegime))}>
                  {result.currentRegime}
                </span>
              </div>
              {result.transitionMatrix && result.regimeLabels && (
                <div>
                  <p className="text-xs text-text-secondary font-medium uppercase tracking-wide mb-2">Transition Matrix</p>
                  <div className="overflow-auto">
                    <table className="text-xs font-mono tabular-nums w-full">
                      <thead>
                        <tr>
                          <th className="text-left text-text-muted px-2 py-1">From \ To</th>
                          {result.regimeLabels.map((l) => (
                            <th key={l} className="text-text-muted px-2 py-1">{l}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {result.transitionMatrix.map((row, i) => (
                          <tr key={i} className="border-t border-border">
                            <td className="text-text-muted px-2 py-1">{result.regimeLabels[i]}</td>
                            {row.map((val, j) => (
                              <td key={j} className={cn('px-2 py-1 text-center', i === j ? 'text-accent' : 'text-text-primary')}>
                                {(val * 100).toFixed(1)}%
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Regression Tool ──

interface RegressionForecastResult {
  ticker: string
  slope: number
  rSquared: number
  currentPrice: number
  dailyDriftPct: number
  annualizedPct: number
  trendDirection: 'up' | 'down' | 'flat'
  rSquaredLabel: string
  forecast: { day: number; date: string; price: number; upper95: number; lower95: number }[]
}

function RegressionTool({ defaultTicker }: { defaultTicker?: string | null }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<RegressionForecastResult | null>(null)
  const [form, setForm] = useState({ ticker: defaultTicker || 'SPY', lookbackDays: '90', forecastDays: '30' })

  useEffect(() => {
    if (defaultTicker) {
      setForm(f => ({ ...f, ticker: defaultTicker }))
      setOpen(true)
    }
  }, [defaultTicker])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true); setError(null); setResult(null)
    try {
      const res = await fetch('/api/quant/regression/forecast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker: form.ticker.toUpperCase(), lookbackDays: Number(form.lookbackDays), forecastDays: Number(form.forecastDays) }),
      })
      if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`)
      const data = await res.json(); if (data.error) throw new Error(data.error); setResult(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
    } finally { setLoading(false) }
  }

  const dirColor = (d: string) =>
    d === 'up' ? 'text-bullish bg-bullish/10 border-bullish/30' :
    d === 'down' ? 'text-bearish bg-bearish/10 border-bearish/30' :
    'text-yellow-400 bg-yellow-400/10 border-yellow-400/30'

  return (
    <div className="bg-bg-secondary rounded-lg border border-border p-4">
      <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-xl">📉</span>
          <div className="text-left">
            <h3 className="text-sm font-semibold text-text-primary">Linear Regression Forecast</h3>
            <p className="text-xs text-text-secondary">OLS trend projection with 95% confidence intervals</p>
          </div>
        </div>
        <span className="text-text-muted text-lg">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="mt-4 space-y-4">
          <form onSubmit={handleSubmit} className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Ticker</label>
              <input className={inputCls} value={form.ticker} onChange={(e) => setForm({ ...form, ticker: e.target.value })} placeholder="SPY" required />
            </div>
            <div>
              <label className={labelCls}>Lookback Days</label>
              <input type="number" className={inputCls} value={form.lookbackDays} onChange={(e) => setForm({ ...form, lookbackDays: e.target.value })} min="20" max="756" required />
            </div>
            <div>
              <label className={labelCls}>Forecast Days</label>
              <input type="number" className={inputCls} value={form.forecastDays} onChange={(e) => setForm({ ...form, forecastDays: e.target.value })} min="1" max="252" required />
            </div>
            <div className="col-span-3">
              <button type="submit" disabled={loading} className="w-full bg-accent hover:bg-accent/80 disabled:opacity-50 text-white text-sm font-medium rounded-md px-4 py-2 transition-colors">
                {loading ? <Spinner /> : 'Run Forecast'}
              </button>
            </div>
          </form>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          {result && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-3 items-center">
                <span className={cn('text-xs font-bold px-3 py-1 rounded-full border', dirColor(result.trendDirection))}>
                  {result.trendDirection.toUpperCase()}
                </span>
                <span className="text-xs text-text-secondary">R²: <span className="text-text-primary font-mono">{result.rSquared.toFixed(3)}</span> ({result.rSquaredLabel})</span>
                <span className="text-xs text-text-secondary">Daily drift: <span className={cn('font-mono', result.dailyDriftPct >= 0 ? 'text-bullish' : 'text-bearish')}>{result.dailyDriftPct >= 0 ? '+' : ''}{result.dailyDriftPct.toFixed(3)}%</span></span>
                <span className="text-xs text-text-secondary">Annualized: <span className={cn('font-mono', result.annualizedPct >= 0 ? 'text-bullish' : 'text-bearish')}>{result.annualizedPct >= 0 ? '+' : ''}{result.annualizedPct.toFixed(1)}%</span></span>
              </div>
              {result.forecast.length > 0 && (
                <div>
                  <p className="text-xs text-text-secondary font-medium uppercase tracking-wide mb-2">Forecast ({result.forecast.length} days shown: first 10)</p>
                  <div className="overflow-auto max-h-48">
                    <table className="text-xs font-mono tabular-nums w-full">
                      <thead>
                        <tr className="text-text-muted">
                          <th className="text-left px-2 py-1">Date</th>
                          <th className="px-2 py-1 text-right">Price</th>
                          <th className="px-2 py-1 text-right">Low 95%</th>
                          <th className="px-2 py-1 text-right">High 95%</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.forecast.slice(0, 10).map((f) => (
                          <tr key={f.day} className="border-t border-border">
                            <td className="text-text-muted px-2 py-1">{f.date}</td>
                            <td className="text-text-primary px-2 py-1 text-right">${f.price.toFixed(2)}</td>
                            <td className="text-bearish px-2 py-1 text-right">${f.lower95.toFixed(2)}</td>
                            <td className="text-bullish px-2 py-1 text-right">${f.upper95.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── HMM Tool ──

interface HMMState {
  label: string
  meanReturn: number
  volatility: number
  stayProbability: number
  frequency: number
}

interface HMMForecastResult {
  ticker: string
  numStates: number
  currentState: number
  currentLabel: string
  currentStateProb: number
  states: HMMState[]
  stateSequence: number[]
  transitionMatrix: number[][]
  regimeSummary: string
}

function HMMTool({ defaultTicker }: { defaultTicker?: string | null }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<HMMForecastResult | null>(null)
  const [form, setForm] = useState({ ticker: defaultTicker || 'SPY', lookbackDays: '252', numStates: '2' })

  useEffect(() => {
    if (defaultTicker) {
      setForm(f => ({ ...f, ticker: defaultTicker }))
      setOpen(true)
    }
  }, [defaultTicker])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true); setError(null); setResult(null)
    try {
      const res = await fetch('/api/quant/hmm/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker: form.ticker.toUpperCase(), lookbackDays: Number(form.lookbackDays), numStates: Number(form.numStates) }),
      })
      if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`)
      const data = await res.json(); if (data.error) throw new Error(data.error); setResult(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
    } finally { setLoading(false) }
  }

  const stateColor = (label: string) =>
    label === 'BULL' ? 'text-bullish bg-bullish/10 border-bullish/30' :
    label === 'BEAR' ? 'text-bearish bg-bearish/10 border-bearish/30' :
    'text-yellow-400 bg-yellow-400/10 border-yellow-400/30'

  return (
    <div className="bg-bg-secondary rounded-lg border border-border p-4">
      <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-xl">🧠</span>
          <div className="text-left">
            <h3 className="text-sm font-semibold text-text-primary">Hidden Markov Model</h3>
            <p className="text-xs text-text-secondary">Gaussian HMM regime detection via Baum-Welch + Viterbi</p>
          </div>
        </div>
        <span className="text-text-muted text-lg">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="mt-4 space-y-4">
          <form onSubmit={handleSubmit} className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Ticker</label>
              <input className={inputCls} value={form.ticker} onChange={(e) => setForm({ ...form, ticker: e.target.value })} placeholder="SPY" required />
            </div>
            <div>
              <label className={labelCls}>Lookback Days</label>
              <input type="number" className={inputCls} value={form.lookbackDays} onChange={(e) => setForm({ ...form, lookbackDays: e.target.value })} min="30" max="1260" required />
            </div>
            <div>
              <label className={labelCls}>States</label>
              <select className={inputCls} value={form.numStates} onChange={(e) => setForm({ ...form, numStates: e.target.value })}>
                <option value="2">2 (BULL/BEAR)</option>
                <option value="3">3 (BULL/NEUTRAL/BEAR)</option>
              </select>
            </div>
            <div className="col-span-3">
              <button type="submit" disabled={loading} className="w-full bg-accent hover:bg-accent/80 disabled:opacity-50 text-white text-sm font-medium rounded-md px-4 py-2 transition-colors">
                {loading ? <Spinner /> : 'Run HMM Analysis'}
              </button>
            </div>
          </form>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          {result && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-3 items-center">
                <span className={cn('text-xs font-bold px-3 py-1 rounded-full border', stateColor(result.currentLabel))}>
                  {result.currentLabel}
                </span>
                <span className="text-xs text-text-secondary">Confidence: <span className="text-text-primary font-mono">{(result.currentStateProb * 100).toFixed(1)}%</span></span>
              </div>
              <p className="text-xs text-text-secondary">{result.regimeSummary}</p>
              <div className="grid grid-cols-2 gap-2">
                {result.states.map((s) => (
                  <div key={s.label} className={cn('rounded-md border p-2', stateColor(s.label))}>
                    <p className="text-xs font-bold mb-1">{s.label}</p>
                    <p className="text-xs font-mono">μ return: {(s.meanReturn * 100).toFixed(2)}%</p>
                    <p className="text-xs font-mono">σ vol: {(s.volatility * 100).toFixed(2)}%</p>
                    <p className="text-xs font-mono">Stay prob: {(s.stayProbability * 100).toFixed(1)}%</p>
                    <p className="text-xs font-mono">Frequency: {(s.frequency * 100).toFixed(1)}%</p>
                  </div>
                ))}
              </div>
              {result.transitionMatrix && (
                <div>
                  <p className="text-xs text-text-secondary font-medium uppercase tracking-wide mb-1">Transition Matrix</p>
                  <div className="overflow-auto">
                    <table className="text-xs font-mono tabular-nums w-full">
                      <thead>
                        <tr>
                          <th className="text-left text-text-muted px-2 py-1">From \ To</th>
                          {result.states.map((s) => <th key={s.label} className="text-text-muted px-2 py-1">{s.label}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {result.transitionMatrix.map((row, i) => (
                          <tr key={i} className="border-t border-border">
                            <td className="text-text-muted px-2 py-1">{result.states[i]?.label}</td>
                            {row.map((val, j) => (
                              <td key={j} className={cn('px-2 py-1 text-center', i === j ? 'text-accent' : 'text-text-primary')}>
                                {(val * 100).toFixed(1)}%
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── TimesFM Tool ──

interface TimesFMResult {
  ticker: string
  model: string
  horizon: number
  forecast: { step: number; price: number; upper: number; lower: number; confidence: number }[]
  metrics: { estimatedVol: number; driftScore: number; confidence: number }
}

function TimesFMTool({ defaultTicker }: { defaultTicker?: string | null }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<TimesFMResult | null>(null)
  const [form, setForm] = useState({ ticker: defaultTicker || 'NVDA', horizon: '32' })

  useEffect(() => {
    if (defaultTicker) {
      setForm(f => ({ ...f, ticker: defaultTicker }))
      setOpen(true)
    }
  }, [defaultTicker])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true); setError(null); setResult(null)
    try {
      const res = await fetch(`/api/quant/timesfm/forecast?ticker=${form.ticker.toUpperCase()}&horizon=${form.horizon}`)
      if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`)
      const data = await res.json(); if (data.error) throw new Error(data.error); setResult(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
    } finally { setLoading(false) }
  }

  return (
    <div className="bg-bg-secondary rounded-lg border border-border p-4">
      <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-xl">🤖</span>
          <div className="text-left">
            <h3 className="text-sm font-semibold text-text-primary">TimesFM Forecast</h3>
            <p className="text-xs text-text-secondary">Google Foundation Model for zero-shot time-series forecasting</p>
          </div>
        </div>
        <span className="text-text-muted text-lg">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="mt-4 space-y-4">
          <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Ticker</label>
              <input className={inputCls} value={form.ticker} onChange={(e) => setForm({ ...form, ticker: e.target.value })} placeholder="NVDA" required />
            </div>
            <div>
              <label className={labelCls}>Horizon (days)</label>
              <input type="number" className={inputCls} value={form.horizon} onChange={(e) => setForm({ ...form, horizon: e.target.value })} min="1" max="96" required />
            </div>
            <div className="col-span-2">
              <button type="submit" disabled={loading} className="w-full bg-ai hover:bg-ai/80 disabled:opacity-50 text-white text-sm font-medium rounded-md px-4 py-2 transition-colors">
                {loading ? <Spinner /> : 'Run TimesFM Inference'}
              </button>
            </div>
          </form>
          {error && <p className="text-bearish text-sm">{error}</p>}
          {result && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                <StatBox label="Model" value={result.model} />
                <StatBox label="Drift Score" value={`${result.metrics.driftScore > 0 ? '+' : ''}${result.metrics.driftScore}%`} color={result.metrics.driftScore > 0 ? 'text-bullish' : 'text-bearish'} />
                <StatBox label="Confidence" value={`${(result.metrics.confidence * 100).toFixed(0)}%`} />
              </div>
              
              <div className="bg-bg-primary rounded p-3 border border-border overflow-hidden">
                <p className="text-[10px] text-text-muted uppercase tracking-wider mb-2 font-semibold">Forecast (First 10 steps)</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs font-mono tabular-nums">
                    <thead>
                      <tr className="text-text-muted text-left border-b border-border">
                        <th className="pb-1">Day</th>
                        <th className="pb-1 text-right">Price</th>
                        <th className="pb-1 text-right">Range</th>
                        <th className="pb-1 text-right">Conf</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {result.forecast.slice(0, 10).map((f) => (
                        <tr key={f.step}>
                          <td className="py-1 text-text-secondary">{f.step}</td>
                          <td className="py-1 text-right font-bold text-text-primary">${f.price.toFixed(2)}</td>
                          <td className="py-1 text-right text-text-muted text-[10px]">
                            ${f.lower.toFixed(1)}–${f.upper.toFixed(1)}
                          </td>
                          <td className="py-1 text-right">
                            <div className="inline-block w-8 h-1 bg-bg-tertiary rounded-full overflow-hidden">
                              <div className="h-full bg-ai" style={{ width: `${f.confidence * 100}%` }} />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Tools Tab ──

interface ToolsTabProps {
  ticker?: string | null
}

function ToolsTab({ ticker }: ToolsTabProps) {
  return (
    <div className="space-y-3 max-w-2xl">
      <BacktestTool defaultTicker={ticker} />
      <MonteCarloTool defaultTicker={ticker} />
      <TimesFMTool defaultTicker={ticker} />
      <BlackScholesTool />
      <MVOTool defaultTickers={ticker ? [ticker] : undefined} />
      <RegimeTool defaultTicker={ticker} />
      <RegressionTool defaultTicker={ticker} />
      <HMMTool defaultTicker={ticker} />
    </div>
  )
}

// ── Main Page ──

export default function QuantPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-text-muted">Loading Quant Engine...</div>}>
      <QuantPageContent />
    </Suspense>
  )
}

function QuantPageContent() {
  const [tab, setTab] = useState<'tools' | 'docs'>('tools')
  const [activeCategory, setActiveCategory] = useState('All')
  const [selectedAlgo, setSelectedAlgo] = useState<AlgoDoc | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  const searchParams = useSearchParams()
  const tickerFromUrl = searchParams.get('ticker')

  const filtered = ALGOS.filter((a) => {
    const matchCategory = activeCategory === 'All' || a.category === activeCategory
    const matchSearch =
      !searchQuery ||
      a.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.explanation.toLowerCase().includes(searchQuery.toLowerCase())
    return matchCategory && matchSearch
  })

  return (
    <div className="min-h-screen bg-bg-primary">
      {/* Header */}
      <div className="border-b border-border">
        <div className="max-w-7xl mx-auto px-6 py-8">
          <h1 className="text-3xl font-bold text-text-primary mb-2">
            <span className="text-accent">Quant</span> Algorithms
          </h1>
          <p className="text-text-secondary text-lg">
            Interactive documentation for all quantitative analysis engines
          </p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Tab Bar */}
        <div className="flex gap-1 p-1 bg-bg-secondary rounded-lg border border-border mb-6 w-fit">
          <button
            onClick={() => setTab('tools')}
            className={cn('px-4 py-1.5 rounded text-sm font-medium transition-colors', tab === 'tools' ? 'bg-accent text-white' : 'text-text-secondary hover:text-text-primary')}
          >
            Tools
          </button>
          <button
            onClick={() => setTab('docs')}
            className={cn('px-4 py-1.5 rounded text-sm font-medium transition-colors', tab === 'docs' ? 'bg-accent text-white' : 'text-text-secondary hover:text-text-primary')}
          >
            Docs
          </button>
        </div>

        {/* Tools Tab */}
        {tab === 'tools' && <ToolsTab ticker={tickerFromUrl} />}

        {/* Docs Tab */}
        {tab === 'docs' && (
          <>
            {/* Search */}
            <div className="mb-6">
              <input
                type="text"
                placeholder="Search algorithms, formulas, concepts..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full max-w-md bg-bg-tertiary border border-border rounded-lg px-4 py-2.5 text-text-primary placeholder-text-muted focus:outline-none focus:border-accent"
              />
            </div>

            {/* Category Filter */}
            <div className="flex flex-wrap gap-2 mb-8">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
                    activeCategory === cat
                      ? 'bg-accent text-white'
                      : 'bg-bg-tertiary text-text-secondary hover:bg-bg-hover hover:text-text-primary'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Algorithm Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-12">
              {filtered.map((algo) => (
                <button
                  key={algo.id}
                  onClick={() => setSelectedAlgo(algo)}
                  className="bg-bg-card border border-border rounded-xl p-5 text-left hover:border-accent/50 hover:bg-bg-hover transition-all group"
                >
                  <div className="flex items-start justify-between mb-3">
                    <span className="text-2xl">{algo.icon}</span>
                    <span
                      className="text-xs px-2 py-0.5 rounded-full font-medium"
                      style={{
                        backgroundColor: algo.color + '20',
                        color: algo.color,
                      }}
                    >
                      {algo.category}
                    </span>
                  </div>
                  <h3 className="text-lg font-semibold text-text-primary mb-1 group-hover:text-accent transition-colors">
                    {algo.title}
                  </h3>
                  <p className="text-sm text-text-secondary mb-3">{algo.subtitle}</p>
                  <code className="text-xs bg-bg-tertiary px-2 py-1 rounded text-text-muted font-mono block">
                    {algo.formula}
                  </code>
                </button>
              ))}
            </div>

            {/* Detail Modal */}
            {selectedAlgo && (
              <AlgoDetail algo={selectedAlgo} onClose={() => setSelectedAlgo(null)} />
            )}
          </>
        )}
      </div>
    </div>
  )
}

function AlgoDetail({ algo, onClose }: { algo: AlgoDoc; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="bg-bg-secondary border border-border rounded-2xl max-w-5xl w-full max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 bg-bg-secondary border-b border-border px-6 py-4 flex items-center justify-between z-10">
          <div className="flex items-center gap-3">
            <span className="text-3xl">{algo.icon}</span>
            <div>
              <h2 className="text-xl font-bold text-text-primary">{algo.title}</h2>
              <p className="text-sm text-text-secondary">{algo.subtitle}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-text-muted hover:text-text-primary text-2xl leading-none px-2"
          >
            ×
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* 3D Visualization */}
          <div className="bg-bg-tertiary rounded-xl border border-border p-4">
            <h3 className="text-sm font-semibold text-text-secondary mb-3 uppercase tracking-wide">
              Live Simulation
            </h3>
            <div className="h-72">
              <SimulationCanvas algoId={algo.id} />
            </div>
            <p className="text-xs text-text-muted mt-2">
              Animated visualization — parameters shift in real-time
            </p>
          </div>

          {/* Explanation */}
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-text-secondary mb-2 uppercase tracking-wide">
                How It Works
              </h3>
              <p className="text-text-primary text-sm leading-relaxed">{algo.explanation}</p>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-text-secondary mb-2 uppercase tracking-wide">
                Formula
              </h3>
              <code className="block bg-bg-primary border border-border rounded-lg px-4 py-3 text-accent font-mono text-sm">
                {algo.formula}
              </code>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-text-secondary mb-2 uppercase tracking-wide">
                How to Read Results
              </h3>
              <p className="text-text-primary text-sm leading-relaxed">{algo.howToRead}</p>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-text-secondary mb-2 uppercase tracking-wide">
                Example
              </h3>
              <div className="bg-bg-primary border border-border rounded-lg px-4 py-3">
                <p className="text-sm text-text-primary font-mono">{algo.example}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Parameters & Endpoint */}
        <div className="border-t border-border px-6 py-5 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <h3 className="text-sm font-semibold text-text-secondary mb-3 uppercase tracking-wide">
              Parameters
            </h3>
            <div className="space-y-2">
              {algo.params.map((p) => (
                <div key={p.name} className="flex items-start gap-3">
                  <code className="text-xs bg-bg-tertiary px-2 py-1 rounded text-accent font-mono whitespace-nowrap">
                    {p.name}
                  </code>
                  <span className="text-sm text-text-secondary">{p.desc}</span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-text-secondary mb-3 uppercase tracking-wide">
              API Endpoint
            </h3>
            <code className="block bg-bg-primary border border-border rounded-lg px-4 py-3 text-bullish font-mono text-sm">
              {algo.endpoint}
            </code>
          </div>
        </div>
      </div>
    </div>
  )
}
