import { Body, Controller, Get, Post, Logger, HttpException, HttpStatus } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'

interface ExecuteRequest {
  code: string
  context?: Record<string, unknown>
}

interface ExecuteResponse {
  success: boolean
  output: string
  error: string | null
  result: unknown
  plots: string[]
}

interface TemplateItem {
  id: string
  name: string
  description: string
  code: string
  category: string
}

export const TEMPLATES: TemplateItem[] = [
  {
    id: 'ma-crossover',
    name: 'Moving Average Crossover',
    description: 'Detects golden cross (short MA crosses above long MA) and death cross signals',
    category: 'trend',
    code: `# Moving Average Crossover Strategy
import pandas as pd
import numpy as np

prices_series = pd.Series(prices)
short_window = context.get('short_window', 20)
long_window = context.get('long_window', 50)

short_ma = prices_series.rolling(window=short_window).mean()
long_ma = prices_series.rolling(window=long_window).mean()

# Detect crossovers
signal = np.where(short_ma > long_ma, 1, -1)
crossovers = np.diff(signal)

golden_crosses = np.where(crossovers == 2)[0]
death_crosses = np.where(crossovers == -2)[0]

current_signal = "BULLISH" if signal[-1] == 1 else "BEARISH"
spread_pct = ((short_ma.iloc[-1] - long_ma.iloc[-1]) / long_ma.iloc[-1]) * 100

print(f"Ticker: {ticker}")
print(f"Short MA({short_window}): {short_ma.iloc[-1]:.2f}")
print(f"Long MA({long_window}): {long_ma.iloc[-1]:.2f}")
print(f"Spread: {spread_pct:.2f}%")
print(f"Current Signal: {current_signal}")
print(f"Golden Crosses (last 100 bars): {len(golden_crosses[golden_crosses > len(prices)-100])}")
print(f"Death Crosses (last 100 bars): {len(death_crosses[death_crosses > len(prices)-100])}")

plt.figure(figsize=(12, 6))
plt.plot(prices_series.values, label='Price', color='#00d4ff', linewidth=1)
plt.plot(short_ma.values, label=f'SMA {short_window}', color='#ffd700', linewidth=1)
plt.plot(long_ma.values, label=f'SMA {long_window}', color='#ff6b6b', linewidth=1)
plt.title(f'{ticker} - Moving Average Crossover', color='white')
plt.legend()
plt.grid(alpha=0.3)
plt.gca().set_facecolor('#1a1a2e')

result = {"signal": current_signal, "spread_pct": round(spread_pct, 2)}
`,
  },
  {
    id: 'rsi-detector',
    name: 'RSI Overbought/Oversold Detector',
    description: 'Calculates RSI and identifies overbought (>70) and oversold (<30) conditions',
    category: 'momentum',
    code: `# RSI Overbought/Oversold Detector
import pandas as pd
import numpy as np

prices_series = pd.Series(prices)
period = context.get('rsi_period', 14)

delta = prices_series.diff()
gain = delta.where(delta > 0, 0.0)
loss = (-delta).where(delta < 0, 0.0)

avg_gain = gain.rolling(window=period).mean()
avg_loss = loss.rolling(window=period).mean()

rs = avg_gain / avg_loss
rsi = 100 - (100 / (1 + rs))

current_rsi = rsi.iloc[-1]
if current_rsi > 70:
    zone = "OVERBOUGHT"
elif current_rsi < 30:
    zone = "OVERSOLD"
else:
    zone = "NEUTRAL"

# Count recent extremes
overbought_count = (rsi.tail(50) > 70).sum()
oversold_count = (rsi.tail(50) < 30).sum()

print(f"Ticker: {ticker}")
print(f"RSI({period}): {current_rsi:.2f}")
print(f"Zone: {zone}")
print(f"Overbought signals (last 50 bars): {overbought_count}")
print(f"Oversold signals (last 50 bars): {oversold_count}")

plt.figure(figsize=(12, 4))
plt.plot(rsi.values, color='#00d4ff', linewidth=1)
plt.axhline(y=70, color='#ff6b6b', linestyle='--', alpha=0.7, label='Overbought (70)')
plt.axhline(y=30, color='#4ade80', linestyle='--', alpha=0.7, label='Oversold (30)')
plt.fill_between(range(len(rsi)), 70, 100, alpha=0.1, color='red')
plt.fill_between(range(len(rsi)), 0, 30, alpha=0.1, color='green')
plt.title(f'{ticker} - RSI({period})', color='white')
plt.legend()
plt.grid(alpha=0.3)
plt.gca().set_facecolor('#1a1a2e')
plt.ylim(0, 100)

result = {"rsi": round(current_rsi, 2), "zone": zone}
`,
  },
  {
    id: 'bollinger-breakout',
    name: 'Bollinger Band Breakout Detector',
    description: 'Identifies price breakouts above or below Bollinger Bands',
    category: 'volatility',
    code: `# Bollinger Band Breakout Detector
import pandas as pd
import numpy as np

prices_series = pd.Series(prices)
window = context.get('bb_window', 20)
num_std = context.get('bb_std', 2)

sma = prices_series.rolling(window=window).mean()
std = prices_series.rolling(window=window).std()
upper = sma + (std * num_std)
lower = sma - (std * num_std)

current_price = prices_series.iloc[-1]
band_width = ((upper - lower) / sma * 100).iloc[-1]
pct_b = ((current_price - lower.iloc[-1]) / (upper.iloc[-1] - lower.iloc[-1])) * 100

if current_price > upper.iloc[-1]:
    signal = "BREAKOUT_UP"
elif current_price < lower.iloc[-1]:
    signal = "BREAKOUT_DOWN"
else:
    signal = "INSIDE_BANDS"

# Count breakouts in last 50 bars
up_breakouts = (prices_series.tail(50) > upper.tail(50)).sum()
down_breakouts = (prices_series.tail(50) < lower.tail(50)).sum()

print(f"Ticker: {ticker}")
print(f"Price: {current_price:.2f}")
print(f"Upper Band: {upper.iloc[-1]:.2f}")
print(f"Lower Band: {lower.iloc[-1]:.2f}")
print(f"Band Width: {band_width:.2f}%")
print(f"%B: {pct_b:.2f}")
print(f"Signal: {signal}")

plt.figure(figsize=(12, 6))
x = range(len(prices_series))
plt.plot(prices_series.values, label='Price', color='#00d4ff', linewidth=1)
plt.plot(upper.values, label='Upper BB', color='#ff6b6b', linewidth=0.8, linestyle='--')
plt.plot(lower.values, label='Lower BB', color='#4ade80', linewidth=0.8, linestyle='--')
plt.plot(sma.values, label=f'SMA({window})', color='#ffd700', linewidth=0.8)
plt.fill_between(x, upper.values, lower.values, alpha=0.1, color='#6366f1')
plt.title(f'{ticker} - Bollinger Bands ({window}, {num_std}σ)', color='white')
plt.legend()
plt.grid(alpha=0.3)
plt.gca().set_facecolor('#1a1a2e')

result = {"signal": signal, "band_width": round(band_width, 2), "pct_b": round(pct_b, 2)}
`,
  },
  {
    id: 'momentum-scorer',
    name: 'Custom Momentum Scorer',
    description: 'Multi-timeframe momentum score combining ROC, RSI, and MACD signals',
    category: 'momentum',
    code: `# Custom Momentum Scorer
import pandas as pd
import numpy as np

prices_series = pd.Series(prices)

# Rate of Change (multiple timeframes)
roc_5 = (prices_series / prices_series.shift(5) - 1) * 100
roc_10 = (prices_series / prices_series.shift(10) - 1) * 100
roc_20 = (prices_series / prices_series.shift(20) - 1) * 100

# RSI
delta = prices_series.diff()
gain = delta.where(delta > 0, 0.0).rolling(14).mean()
loss = (-delta).where(delta < 0, 0.0).rolling(14).mean()
rs = gain / loss
rsi = 100 - (100 / (1 + rs))

# MACD
ema12 = prices_series.ewm(span=12).mean()
ema26 = prices_series.ewm(span=26).mean()
macd = ema12 - ema26
macd_signal = macd.ewm(span=9).mean()
macd_hist = macd - macd_signal

# Composite Score (0-100)
roc_score = np.clip((roc_20.iloc[-1] + 10) / 20 * 50, 0, 50)
rsi_score = rsi.iloc[-1] / 100 * 25
macd_score = np.clip((macd_hist.iloc[-1] / prices_series.iloc[-1] * 1000 + 1) / 2 * 25, 0, 25)
momentum_score = roc_score + rsi_score + macd_score

if momentum_score > 70:
    rating = "STRONG_BULLISH"
elif momentum_score > 55:
    rating = "BULLISH"
elif momentum_score > 45:
    rating = "NEUTRAL"
elif momentum_score > 30:
    rating = "BEARISH"
else:
    rating = "STRONG_BEARISH"

print(f"Ticker: {ticker}")
print(f"Momentum Score: {momentum_score:.1f}/100")
print(f"Rating: {rating}")
print(f"ROC(5): {roc_5.iloc[-1]:.2f}%  ROC(10): {roc_10.iloc[-1]:.2f}%  ROC(20): {roc_20.iloc[-1]:.2f}%")
print(f"RSI(14): {rsi.iloc[-1]:.2f}")
print(f"MACD Histogram: {macd_hist.iloc[-1]:.4f}")

fig, axes = plt.subplots(3, 1, figsize=(12, 10))
fig.patch.set_facecolor('#1a1a2e')

axes[0].plot(prices_series.values, color='#00d4ff', linewidth=1)
axes[0].set_title(f'{ticker} Price', color='white')
axes[0].set_facecolor('#1a1a2e')
axes[0].grid(alpha=0.3)

axes[1].plot(rsi.values, color='#ffd700', linewidth=1)
axes[1].axhline(70, color='red', linestyle='--', alpha=0.5)
axes[1].axhline(30, color='green', linestyle='--', alpha=0.5)
axes[1].set_title('RSI(14)', color='white')
axes[1].set_facecolor('#1a1a2e')
axes[1].grid(alpha=0.3)

axes[2].bar(range(len(macd_hist)), macd_hist.values,
            color=['#4ade80' if v > 0 else '#ff6b6b' for v in macd_hist.values], width=1)
axes[2].set_title('MACD Histogram', color='white')
axes[2].set_facecolor('#1a1a2e')
axes[2].grid(alpha=0.3)

plt.tight_layout()

result = {"score": round(momentum_score, 1), "rating": rating}
`,
  },
  {
    id: 'volume-anomaly',
    name: 'Volume Anomaly Detector',
    description: 'Detects unusual volume spikes using z-score analysis',
    category: 'volume',
    code: `# Volume Anomaly Detector
import pandas as pd
import numpy as np

volume_series = pd.Series(volume)
prices_series = pd.Series(prices)
lookback = context.get('lookback', 50)

vol_mean = volume_series.rolling(lookback).mean()
vol_std = volume_series.rolling(lookback).std()
z_scores = (volume_series - vol_mean) / vol_std

threshold = context.get('z_threshold', 2.0)
anomalies = z_scores.abs() > threshold
anomaly_indices = np.where(anomalies)[0]

# Recent anomalies (last 20 bars)
recent = anomaly_indices[anomaly_indices > len(volume_series) - 20]

current_z = z_scores.iloc[-1]
current_vol = volume_series.iloc[-1]
avg_vol = vol_mean.iloc[-1]
vol_ratio = current_vol / avg_vol if avg_vol > 0 else 0

print(f"Ticker: {ticker}")
print(f"Current Volume: {current_vol:,.0f}")
print(f"Average Volume ({lookback}d): {avg_vol:,.0f}")
print(f"Volume Ratio: {vol_ratio:.2f}x")
print(f"Z-Score: {current_z:.2f}")
print(f"Anomalies (last 20 bars): {len(recent)}")
print(f"Total Anomalies: {anomalies.sum()}")

fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(12, 8))
fig.patch.set_facecolor('#1a1a2e')

color = ['#ff6b6b' if a else '#4a5568' for a in anomalies]
ax1.bar(range(len(volume_series)), volume_series.values, color=color, width=1)
ax1.plot(vol_mean.values, color='#ffd700', linewidth=1, label=f'Mean ({lookback}d)')
ax1.set_title(f'{ticker} - Volume Analysis', color='white')
ax1.legend()
ax1.set_facecolor('#1a1a2e')
ax1.grid(alpha=0.3)

ax2.plot(z_scores.values, color='#00d4ff', linewidth=1)
ax2.axhline(y=threshold, color='#ff6b6b', linestyle='--', alpha=0.7)
ax2.axhline(y=-threshold, color='#ff6b6b', linestyle='--', alpha=0.7)
ax2.set_title('Volume Z-Score', color='white')
ax2.set_facecolor('#1a1a2e')
ax2.grid(alpha=0.3)

plt.tight_layout()

result = {"z_score": round(current_z, 2), "vol_ratio": round(vol_ratio, 2), "anomaly_count": int(anomalies.sum())}
`,
  },
  {
    id: 'pairs-correlation',
    name: 'Pairs Correlation Analyzer',
    description: 'Analyzes rolling correlation between two price series for pairs trading',
    category: 'statistical',
    code: `# Pairs Correlation Analyzer
import pandas as pd
import numpy as np

# Expects context to contain 'prices' (primary) and 'prices_2' (secondary ticker)
prices_1 = pd.Series(prices)
prices_2 = pd.Series(context.get('prices_2', prices))  # fallback to same if not provided
ticker_2 = context.get('ticker_2', 'Comparison')

window = context.get('corr_window', 30)

returns_1 = prices_1.pct_change().dropna()
returns_2 = prices_2[:len(returns_1)+1].pct_change().dropna()

min_len = min(len(returns_1), len(returns_2))
returns_1 = returns_1.tail(min_len).reset_index(drop=True)
returns_2 = returns_2.tail(min_len).reset_index(drop=True)

rolling_corr = returns_1.rolling(window).corr(returns_2)
overall_corr = returns_1.corr(returns_2)

# Spread analysis (normalized)
norm_1 = prices_1 / prices_1.iloc[0]
norm_2 = prices_2 / prices_2.iloc[0]
spread = norm_1[:min_len] - norm_2[:min_len]
spread_z = (spread - spread.mean()) / spread.std()

current_corr = rolling_corr.iloc[-1]
corr_strength = "STRONG" if abs(current_corr) > 0.7 else "MODERATE" if abs(current_corr) > 0.4 else "WEAK"

print(f"Pair: {ticker} / {ticker_2}")
print(f"Overall Correlation: {overall_corr:.4f}")
print(f"Rolling Correlation ({window}d): {current_corr:.4f}")
print(f"Correlation Strength: {corr_strength}")
print(f"Spread Z-Score: {spread_z.iloc[-1]:.2f}")

fig, axes = plt.subplots(3, 1, figsize=(12, 10))
fig.patch.set_facecolor('#1a1a2e')

axes[0].plot(norm_1.values, label=ticker, color='#00d4ff', linewidth=1)
axes[0].plot(norm_2.values, label=ticker_2, color='#ffd700', linewidth=1)
axes[0].set_title('Normalized Prices', color='white')
axes[0].legend()
axes[0].set_facecolor('#1a1a2e')
axes[0].grid(alpha=0.3)

axes[1].plot(rolling_corr.values, color='#6366f1', linewidth=1)
axes[1].axhline(y=0, color='white', linestyle='-', alpha=0.3)
axes[1].set_title(f'Rolling Correlation ({window}d)', color='white')
axes[1].set_facecolor('#1a1a2e')
axes[1].set_ylim(-1, 1)
axes[1].grid(alpha=0.3)

axes[2].plot(spread_z.values, color='#4ade80', linewidth=1)
axes[2].axhline(y=2, color='#ff6b6b', linestyle='--', alpha=0.7)
axes[2].axhline(y=-2, color='#ff6b6b', linestyle='--', alpha=0.7)
axes[2].set_title('Spread Z-Score', color='white')
axes[2].set_facecolor('#1a1a2e')
axes[2].grid(alpha=0.3)

plt.tight_layout()

result = {"correlation": round(overall_corr, 4), "rolling_corr": round(current_corr, 4), "spread_z": round(float(spread_z.iloc[-1]), 2)}
`,
  },
]

@ApiTags('quant')
@Controller('api/quant/python')
export class PythonCoderController {
  private readonly logger = new Logger(PythonCoderController.name)
  private readonly nlpUrl: string

  constructor(private config: ConfigService) {
    this.nlpUrl = this.config.get('NLP_SERVICE_URL') || 'http://localhost:8000'
  }

  @Post('execute')
  @ApiOperation({ summary: 'Execute Python code via NLP service sandbox' })
  async execute(@Body() body: ExecuteRequest): Promise<ExecuteResponse> {
    if (!body.code || !body.code.trim()) {
      throw new HttpException('Code is required', HttpStatus.BAD_REQUEST)
    }

    try {
      const { data } = await axios.post<ExecuteResponse>(
        `${this.nlpUrl}/execute`,
        { code: body.code, context: body.context ?? {} },
        { timeout: 35_000 },
      )
      return data
    } catch (err: any) {
      if (err.code === 'ECONNABORTED') {
        this.logger.warn('NLP /execute timed out')
        return { success: false, output: '', error: 'Execution timed out', result: null, plots: [] }
      }
      if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND') {
        this.logger.error('NLP service unavailable')
        return { success: false, output: '', error: 'Python execution service is unavailable', result: null, plots: [] }
      }
      this.logger.error(`NLP /execute error: ${err.message}`)
      return { success: false, output: '', error: err.message, result: null, plots: [] }
    }
  }

  @Post('templates')
  @ApiOperation({ summary: 'Get pre-built algorithm templates' })
  async getTemplates(): Promise<{ templates: TemplateItem[] }> {
    return { templates: TEMPLATES }
  }

  @Get('status')
  @ApiOperation({ summary: 'Check if Python execution service is available' })
  async status(): Promise<{ available: boolean; url: string; error?: string }> {
    try {
      const { data } = await axios.get(`${this.nlpUrl}/health`, { timeout: 5000 })
      return { available: data.status !== undefined, url: this.nlpUrl }
    } catch (err: any) {
      return { available: false, url: this.nlpUrl, error: err.message }
    }
  }
}
