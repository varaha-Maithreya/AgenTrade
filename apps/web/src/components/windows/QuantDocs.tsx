'use client'

import React from 'react'
import { 
  BookOpen, 
  Dices, 
  TrendingUp, 
  Zap, 
  Waves, 
  Cpu, 
  ShieldAlert, 
  Target, 
  Binary, 
  BarChart3, 
  PieChart, 
  LineChart,
  Activity,
  Layers,
  RefreshCcw,
  History
} from 'lucide-react'

const DOCS = [
  {
    id: 'monte-carlo',
    name: 'Monte Carlo',
    icon: Dices,
    color: 'text-sky-400',
    description: 'Stochastic path simulation using Geometric Brownian Motion (GBM).',
    longDocs: 'Monte Carlo simulations generate thousands of potential future price paths by combining historical drift (average return) and volatility (random walk). The resulting "cone" of paths represents the probability distribution of future prices. It is essential for determining Value-at-Risk (VaR) and identifying extreme "tail risk" scenarios that standard technical indicators might miss.'
  },
  {
    id: 'regression',
    name: 'OLS Regression',
    icon: TrendingUp,
    color: 'text-amber-400',
    description: 'Linear trend analysis and drift forecasting.',
    longDocs: 'Ordinary Least Squares (OLS) Regression identifies the primary linear trend in a specific historical window. By calculating the "drift" (slope of the line) and R-Squared (goodness of fit), the model projects where the price should be if historical momentum continues. Significant divergence from the regression line often signals overextended or oversold conditions.'
  },
  {
    id: 'garch',
    name: 'GARCH(1,1)',
    icon: Zap,
    color: 'text-pink-400',
    description: 'Volatility clustering and regime detection.',
    longDocs: 'Generalized Autoregressive Conditional Heteroskedasticity (GARCH) is the gold standard for modeling time-varying volatility. Unlike standard standard deviation, GARCH recognizes that volatility tends to "cluster"—meaning high volatility days are usually followed by high volatility days. It helps traders identify high-risk regimes where stop-losses should be wider.'
  },
  {
    id: 'kalman',
    name: 'Kalman Filter',
    icon: Waves,
    color: 'text-orange-400',
    description: 'Adaptive noise reduction for price action.',
    longDocs: 'The Kalman Filter is a recursive mathematical algorithm used to estimate the "true" underlying state of a noisy signal. In trading, it acts as an intelligent moving average that filters out market noise (random price fluctuations) while remaining highly responsive to actual trend changes. It minimizes the lag inherent in traditional SMAs/EMAs.'
  },
  {
    id: 'timesfm',
    name: 'TimesFM Forecast',
    icon: Cpu,
    color: 'text-violet-400',
    description: "Google's Foundation Model for time-series forecasting.",
    longDocs: 'TimesFM (Time-series Foundation Model) is a zero-shot forecasting model trained by Google on over 100 billion time points. Unlike traditional statistical models, it uses a transformer-based architecture to recognize complex, non-linear patterns in price data. It provides an institutional-grade 30-64 day forecast with confidence metrics.'
  },
  {
    id: 'risk-metrics',
    name: 'Portfolio Risk',
    icon: ShieldAlert,
    color: 'text-red-400',
    description: 'Institutional risk decomposition and capital protection.',
    longDocs: 'This module calculates critical risk parameters including Sharpe Ratio (risk-adjusted return), Sortino Ratio (downside-adjusted return), and 95% Value-at-Risk (VaR). It enables traders to understand the maximum expected loss in a portfolio over a specific timeframe and ensures that capital is not over-leveraged in highly correlated assets.'
  },
  {
    id: 'mvo',
    name: 'MVO Optimizer',
    icon: Target,
    color: 'text-teal-400',
    description: 'Mean-Variance portfolio weight optimization.',
    longDocs: 'Based on Modern Portfolio Theory (MPT), the MVO Optimizer identifies the "Efficient Frontier"—the set of asset weights that provide the highest expected return for a given level of risk. It uses covariance matrices to minimize portfolio variance, often suggesting weights that reduce overall risk through diversification.'
  },
  {
    id: 'black-scholes',
    name: 'Black-Scholes',
    icon: BarChart3,
    color: 'text-indigo-400',
    description: 'European option pricing and Greeks engine.',
    longDocs: 'The Black-Scholes model calculates the theoretical fair value of options based on spot price, strike, time to expiry, risk-free rate, and implied volatility. Crucially, it provides the "Greeks": Delta (price sensitivity), Gamma (delta sensitivity), Theta (time decay), and Vega (volatility sensitivity), allowing for precise hedging.'
  },
  {
    id: 'kelly',
    name: 'Kelly Criterion',
    icon: LineChart,
    color: 'text-blue-400',
    description: 'Optimal position sizing and bankroll management.',
    longDocs: 'The Kelly Criterion is a formula used to determine the optimal size of a trade to maximize the long-term growth rate of capital. By inputting your historical "Edge" (Win Rate) and "Odds" (Average Win vs Loss), the model suggests what percentage of your bankroll to commit. It is designed to prevent "Gambler\'s Ruin" while maximizing compounding.'
  },
  {
    id: 'regime',
    name: 'Regime Detect',
    icon: Activity,
    color: 'text-green-400',
    description: 'Hidden state identification using K-Means clustering.',
    longDocs: 'Markets move through distinct phases: Bullish Trending, Bearish Trending, and Sideways/Mean-Reverting. Regime Detection uses unsupervised machine learning (K-Means) to identify the current market state. This prevents "Indicator Overlap"—for example, alerting you not to use trend-following tools in a sideways regime.'
  },
  {
    id: 'correlation',
    name: 'Correlation Matrix',
    icon: Layers,
    color: 'text-slate-400',
    description: 'Cross-asset dependency and diversification analysis.',
    longDocs: 'The Correlation Matrix measures how assets move in relation to each other. A value of +1.0 means perfect synchronization, while -1.0 means opposite movement. Identifying highly correlated assets (+0.80) is critical for risk management, as adding more correlated assets does not provide true diversification.'
  }
]

export function QuantDocs() {
  return (
    <div className="flex flex-col h-full bg-bg-base/40 font-mono">
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-6">
        {DOCS.map((doc) => (
          <div key={doc.id} className="group p-4 bg-white/[0.03] border border-white/10 hover:border-accent/30 transition-all rounded-lg">
            <div className="flex items-center gap-3 mb-3">
              <div className={`p-2 bg-bg-tertiary border border-white/10 rounded ${doc.color}`}>
                <doc.icon size={18} />
              </div>
              <h3 className="text-sm font-black text-white uppercase tracking-tighter group-hover:text-accent transition-colors">
                {doc.name}
              </h3>
            </div>
            <p className="text-[10px] text-accent/80 font-bold uppercase tracking-widest mb-2">
              {doc.description}
            </p>
            <p className="text-[11px] text-text-secondary leading-relaxed">
              {doc.longDocs}
            </p>
          </div>
        ))}
      </div>
      <div className="p-4 bg-bg-elevated/50 border-t border-white/5">
        <div className="flex items-center gap-2 text-[9px] text-text-disabled uppercase font-black">
          <BookOpen size={12} className="text-accent" />
          <span>Quant Documentation • Engine v4.0.2</span>
        </div>
      </div>
    </div>
  )
}
