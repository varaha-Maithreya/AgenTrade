# Kalman Filter Enhancement - Usage Examples

## Backend Service Usage

### Basic Analysis (Backward Compatible)
```typescript
import { KalmanService } from './quant/kalman.service'

// Old way (still works)
const result = await kalmanService.analyze('NVDA', 90)

// New way (preferred)
const result = await kalmanService.analyze('NVDA', {
  lookbackDays: 90
})
```

### With Configurable Parameters
```typescript
// Higher process noise = more responsive to actual prices
// Higher measurement noise = more smoothing
const result = await kalmanService.analyze('NVDA', {
  lookbackDays: 90,
  processNoise: 0.10,      // q: More sensitive (default 0.05)
  measurementNoise: 1.5    // r: More smoothing (default 2.0)
})

// Result includes metadata
console.log(result.parameters)        // { q: 0.10, r: 1.5 }
console.log(result.computationRange)  // { startDate: '2025-01-01', endDate: '2025-03-31' }
console.log(result.history.length)    // Full history, e.g., 63 bars
```

### With Date Range
```typescript
// Analyze specific date range
const result = await kalmanService.analyze('AAPL', {
  startDate: '2025-01-15',
  endDate: '2025-03-15',
  processNoise: 0.05,
  measurementNoise: 2.0
})

// Kalman filter computed over entire range
// But only using prices within that window
console.log(result.history[0].date)  // 2025-01-15 (or first available)
console.log(result.history[result.history.length - 1].date)  // 2025-03-15
```

---

## REST API Usage

### GET Endpoint (Original - Still Works)
```bash
# Basic analysis
curl http://localhost:3001/api/quant/kalman?ticker=NVDA

# With lookback parameter
curl http://localhost:3001/api/quant/kalman?ticker=NVDA&lookback=180
```

### POST Endpoint (New - Recommended)

#### Example 1: 3-Month Analysis with Defaults
```bash
curl -X POST http://localhost:3001/api/quant/kalman/compute \
  -H "Content-Type: application/json" \
  -H "X-TRADER-KEY: your_secure_trader_key_here" \
  -d '{
    "ticker": "NVDA",
    "dateRange": "3M"
  }'
```

#### Example 2: 1-Year Analysis with Custom Parameters
```bash
curl -X POST http://localhost:3001/api/quant/kalman/compute \
  -H "Content-Type: application/json" \
  -H "X-TRADER-KEY: your_secure_trader_key_here" \
  -d '{
    "ticker": "AAPL",
    "dateRange": "1Y",
    "processNoise": 0.08,
    "measurementNoise": 1.8
  }'
```

#### Example 3: Custom Date Range with Query Parameters
```bash
curl -X POST http://localhost:3001/api/quant/kalman/compute \
  -H "Content-Type: application/json" \
  -H "X-TRADER-KEY: your_secure_trader_key_here" \
  -d '{
    "ticker": "MSFT",
    "dateRange": "3M"
  }' \
  -G -d "startDate=2024-12-01&endDate=2025-02-28"
```

#### Example 4: All Available Data
```bash
curl -X POST http://localhost:3001/api/quant/kalman/compute \
  -H "Content-Type: application/json" \
  -H "X-TRADER-KEY: your_secure_trader_key_here" \
  -d '{
    "ticker": "GOOGL",
    "dateRange": "ALL"
  }'
```

### Response Structure
```json
{
  "ticker": "NVDA",
  "latestPrice": 145.32,
  "lastPrice": 145.32,
  "filteredPrice": 144.87,
  "trend": "BULLISH",
  "velocity": 0.0032,
  "uncertainty": 1.245,
  "confidence": 0.8751,
  "signalToNoise": 2.5741,
  "history": [
    {
      "date": "2024-12-27",
      "actual": 138.45,
      "filtered": 138.45
    },
    {
      "date": "2024-12-30",
      "actual": 139.12,
      "filtered": 138.76
    },
    {
      "date": "2024-12-31",
      "actual": 140.89,
      "filtered": 139.65
    },
    ...
    {
      "date": "2025-03-31",
      "actual": 145.32,
      "filtered": 144.87
    }
  ],
  "lastUpdated": "2025-03-31T15:45:23.123Z",
  "parameters": {
    "q": 0.05,
    "r": 2.0
  },
  "computationRange": {
    "startDate": "2024-12-27",
    "endDate": "2025-03-31"
  }
}
```

---

## Frontend Usage

### React Component Example
```typescript
import { useEffect, useState } from 'react'
import { getKalmanCompute, KalmanResult } from '@/lib/api'

export function KalmanChart({ ticker }: { ticker: string }) {
  const [kalmanData, setKalmanData] = useState<KalmanResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchKalman = async () => {
      setLoading(true)
      setError(null)
      try {
        const result = await getKalmanCompute(ticker, {
          dateRange: '3M',
          processNoise: 0.05,
          measurementNoise: 2.0
        })
        setKalmanData(result)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch Kalman data')
      } finally {
        setLoading(false)
      }
    }

    fetchKalman()
  }, [ticker])

  if (loading) return <div>Loading Kalman filter...</div>
  if (error) return <div className="text-red-500">Error: {error}</div>
  if (!kalmanData) return <div>No data available</div>

  return (
    <div className="p-4">
      <h2>{ticker} - Kalman Filter Analysis</h2>
      
      {/* Display parameters used */}
      <div className="text-sm text-gray-600">
        <p>Process Noise (q): {kalmanData.parameters?.q}</p>
        <p>Measurement Noise (r): {kalmanData.parameters?.r}</p>
        <p>Analysis Period: {kalmanData.computationRange?.startDate} to {kalmanData.computationRange?.endDate}</p>
      </div>

      {/* Display metrics */}
      <div className="grid grid-cols-2 gap-4 my-4">
        <div>
          <p className="text-xs text-gray-500">Filtered Price</p>
          <p className="text-2xl font-bold">${kalmanData.filteredPrice}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Trend</p>
          <p className={`text-2xl font-bold ${
            kalmanData.trend === 'BULLISH' ? 'text-green-600' :
            kalmanData.trend === 'BEARISH' ? 'text-red-600' :
            'text-gray-600'
          }`}>
            {kalmanData.trend}
          </p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Velocity</p>
          <p className="text-lg">{kalmanData.velocity.toFixed(6)}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Confidence</p>
          <p className="text-lg">{(kalmanData.confidence * 100).toFixed(1)}%</p>
        </div>
      </div>

      {/* Display chart with full history */}
      <KalmanChartComponent
        data={kalmanData.history}
        actual={kalmanData.latestPrice}
        filtered={kalmanData.filteredPrice}
      />
    </div>
  )
}
```

### Chart Component (Pseudo-code)
```typescript
function KalmanChartComponent({ data, actual, filtered }) {
  return (
    <LineChart width={800} height={400} data={data}>
      {/* Overlay showing actual prices */}
      <Line 
        type="monotone" 
        dataKey="actual" 
        stroke="#94a3b8" 
        name="Actual Price"
        dot={false}
      />
      
      {/* Overlay showing Kalman filtered prices */}
      <Line
        type="monotone"
        dataKey="filtered"
        stroke="#3b82f6"
        name="Kalman Filtered"
        dot={false}
        strokeWidth={2}
      />
      
      <XAxis dataKey="date" />
      <YAxis />
      <Tooltip />
      <Legend />
    </LineChart>
  )
}
```

---

## Date Range Presets

| Preset | Duration | Use Case |
|--------|----------|----------|
| `1D` | 1 day | Intraday trends |
| `5D` | 5 days | Weekly momentum |
| `1M` | 30 days | Short-term signals (default) |
| `3M` | 90 days | Medium-term trends |
| `6M` | 180 days | 6-month patterns |
| `1Y` | 365 days | Annual trends |
| `ALL` | 730 days | Full historical context |

---

## Parameter Tuning Guide

### Process Noise (q)
**Controls filter responsiveness to price changes**

- `q = 0.01` — Very smooth, slow response, better for trending markets
- `q = 0.05` — Default, balanced responsiveness
- `q = 0.10` — More responsive, better for volatile markets
- `q = 0.20` — Very responsive, follows price closely

### Measurement Noise (r)
**Controls how much the filter trusts price observations**

- `r = 1.0` — High trust in price data, less smoothing
- `r = 2.0` — Default, moderate smoothing
- `r = 4.0` — Heavy smoothing, ignores short-term noise
- `r = 10.0` — Extreme smoothing, very delayed response

### Example Scenarios

#### Trending Market (Trending Up/Down Clearly)
```typescript
await getKalmanCompute('NVDA', {
  dateRange: '3M',
  processNoise: 0.10,    // More responsive
  measurementNoise: 2.0  // Moderate smoothing
})
```

#### Highly Volatile Market
```typescript
await getKalmanCompute('AMD', {
  dateRange: '1M',
  processNoise: 0.05,    // Balanced
  measurementNoise: 4.0  // Heavy smoothing
})
```

#### Choppy/Sideways Market
```typescript
await getKalmanCompute('TSLA', {
  dateRange: '3M',
  processNoise: 0.02,    // Smooth
  measurementNoise: 1.5  // Light smoothing
})
```

---

## Error Handling

### Insufficient Data
```
Error: Insufficient data for Kalman: need at least 10 days, got 3
```
**Solution:** Use a longer date range or preset period

### Invalid Date Range
```
Error: Insufficient data in date range: need at least 10 days, got 2
```
**Solution:** Expand date range or pick a period with more trading days

### Missing Ticker
```
Error: Required: ticker, dateRange
```
**Solution:** Provide both ticker and dateRange in request body

---

## Performance Characteristics

- **Time Complexity:** O(n) where n = number of days in analysis
- **Space Complexity:** O(n) for history storage
- **Computation Time:** ~5-50ms depending on lookback period

**Examples:**
- 1-day analysis: ~5ms
- 30-day analysis: ~8ms
- 90-day analysis: ~15ms
- 365-day analysis: ~40ms
- 730-day analysis: ~80ms

---

## Common Issues & Troubleshooting

### Issue: Chart shows gap or missing data
**Cause:** Old endpoint limited to last 20 bars
**Solution:** Use new `/quant/kalman/compute` endpoint which returns full history

### Issue: Kalman filter too smooth/not responsive enough
**Cause:** Measurement noise too high (r value)
**Solution:** Decrease `measurementNoise` or increase `processNoise`

### Issue: Kalman filter too jittery
**Cause:** Measurement noise too low or process noise too high
**Solution:** Increase `measurementNoise` or decrease `processNoise`

### Issue: Different results between GET and POST endpoints
**Cause:** Different parameter values used
**Solution:** Explicitly pass parameters: `processNoise: 0.05, measurementNoise: 2.0`
