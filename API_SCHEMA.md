# Kalman Filter Enhancement - API Schema

## OpenAPI/Swagger Documentation

### GET Endpoint (Existing - Backward Compatible)

```yaml
GET /api/quant/kalman:
  tags:
    - quant
  summary: Kalman filter for adaptive trend estimation with uncertainty quantification
  parameters:
    - name: ticker
      in: query
      description: Stock ticker symbol
      required: true
      example: NVDA
      schema:
        type: string
    - name: lookback
      in: query
      description: Number of days for analysis (default 90)
      required: false
      example: "90"
      schema:
        type: string
  responses:
    "200":
      description: Success
      content:
        application/json:
          schema:
            $ref: "#/components/schemas/KalmanResult"
    "400":
      description: Invalid input
    "500":
      description: Server error
```

---

### POST Endpoint (New)

```yaml
POST /api/quant/kalman/compute:
  tags:
    - quant
  summary: Kalman filter with configurable parameters and date range
  requestBody:
    required: true
    content:
      application/json:
        schema:
          type: object
          properties:
            ticker:
              type: string
              description: Stock ticker symbol
              example: NVDA
            dateRange:
              type: string
              enum:
                - 1D
                - 5D
                - 1M
                - 3M
                - 6M
                - 1Y
                - ALL
              description: Preset date range or custom dates
              example: 3M
            processNoise:
              type: number
              description: Kalman process noise (q parameter)
              example: 0.05
            measurementNoise:
              type: number
              description: Kalman measurement noise (r parameter)
              example: 2.0
          required:
            - ticker
            - dateRange
  parameters:
    - name: startDate
      in: query
      description: Custom start date (YYYY-MM-DD) - overrides dateRange
      required: false
      example: "2025-01-01"
      schema:
        type: string
    - name: endDate
      in: query
      description: Custom end date (YYYY-MM-DD) - overrides dateRange
      required: false
      example: "2025-03-31"
      schema:
        type: string
  responses:
    "200":
      description: Success
      content:
        application/json:
          schema:
            $ref: "#/components/schemas/KalmanResult"
    "400":
      description: Invalid input or insufficient data
    "500":
      description: Server error
```

---

## Component Schemas

### KalmanResult

```yaml
components:
  schemas:
    KalmanResult:
      type: object
      properties:
        ticker:
          type: string
          description: Stock ticker symbol (uppercase)
          example: NVDA
        latestPrice:
          type: number
          description: Current stock price
          example: 145.32
        lastPrice:
          type: number
          description: Last price (same as latestPrice)
          example: 145.32
        filteredPrice:
          type: number
          description: Kalman filtered estimate of current price
          example: 144.87
        trend:
          type: string
          enum:
            - BULLISH
            - BEARISH
            - NEUTRAL
          description: Trend direction based on velocity
          example: BULLISH
        velocity:
          type: number
          description: Rate of price change (per day)
          example: 0.0032
        uncertainty:
          type: number
          description: Filter uncertainty (error covariance)
          example: 1.245
        confidence:
          type: number
          description: Confidence level (0-1)
          example: 0.8751
        signalToNoise:
          type: number
          description: Signal-to-noise ratio
          example: 2.5741
        history:
          type: array
          description: Complete price history with filtered values
          items:
            type: object
            properties:
              date:
                type: string
                description: Date in YYYY-MM-DD format
                example: "2025-03-31"
              actual:
                type: number
                description: Actual closing price
                example: 145.32
              filtered:
                type: number
                description: Kalman filtered estimate
                example: 144.87
        lastUpdated:
          type: string
          format: date-time
          description: ISO 8601 timestamp of response
          example: "2025-03-31T15:45:23.123Z"
        parameters:
          type: object
          description: Kalman filter parameters used
          properties:
            q:
              type: number
              description: Process noise (0.01-0.2 typical range)
              example: 0.05
            r:
              type: number
              description: Measurement noise (0.5-10 typical range)
              example: 2.0
        computationRange:
          type: object
          description: Date range of computation
          properties:
            startDate:
              type: string
              description: Start date in YYYY-MM-DD format
              example: "2024-12-27"
            endDate:
              type: string
              description: End date in YYYY-MM-DD format
              example: "2025-03-31"
      required:
        - ticker
        - latestPrice
        - filteredPrice
        - trend
        - velocity
        - uncertainty
        - confidence
        - history
        - lastUpdated
        - parameters
        - computationRange

    KalmanComputeRequest:
      type: object
      properties:
        ticker:
          type: string
          description: Stock ticker symbol
          example: NVDA
        dateRange:
          type: string
          enum:
            - 1D
            - 5D
            - 1M
            - 3M
            - 6M
            - 1Y
            - ALL
          description: Preset date range
          example: 3M
        processNoise:
          type: number
          description: Kalman process noise (optional)
          example: 0.05
        measurementNoise:
          type: number
          description: Kalman measurement noise (optional)
          example: 2.0
      required:
        - ticker
        - dateRange

    ErrorResponse:
      type: object
      properties:
        error:
          type: string
          description: Error message
          example: "Insufficient data for Kalman: need at least 10 days, got 3"

    DateRangePreset:
      type: string
      enum:
        - 1D   # Last 1 calendar day
        - 5D   # Last 5 calendar days
        - 1M   # Last 30 calendar days
        - 3M   # Last 90 calendar days
        - 6M   # Last 180 calendar days
        - 1Y   # Last 365 calendar days
        - ALL  # Last 730 calendar days (2 years)
      description: Preset date range options
```

---

## Request/Response Examples

### Example 1: Basic Analysis with Defaults

**Request:**
```bash
POST /api/quant/kalman/compute
Content-Type: application/json
X-TRADER-KEY: your_secure_trader_key_here

{
  "ticker": "NVDA",
  "dateRange": "3M"
}
```

**Response (200 OK):**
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
    { "date": "2024-12-27", "actual": 138.45, "filtered": 138.45 },
    { "date": "2024-12-30", "actual": 139.12, "filtered": 138.76 },
    { "date": "2024-12-31", "actual": 140.89, "filtered": 139.65 },
    ...
    { "date": "2025-03-31", "actual": 145.32, "filtered": 144.87 }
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

### Example 2: Custom Parameters

**Request:**
```bash
POST /api/quant/kalman/compute
Content-Type: application/json
X-TRADER-KEY: your_secure_trader_key_here

{
  "ticker": "AAPL",
  "dateRange": "1Y",
  "processNoise": 0.10,
  "measurementNoise": 1.5
}
```

**Response (200 OK):**
```json
{
  "ticker": "AAPL",
  "latestPrice": 220.15,
  "lastPrice": 220.15,
  "filteredPrice": 219.42,
  "trend": "BULLISH",
  "velocity": 0.0156,
  "uncertainty": 0.856,
  "confidence": 0.9145,
  "signalToNoise": 18.2456,
  "history": [
    { "date": "2024-03-31", "actual": 169.32, "filtered": 169.32 },
    { "date": "2024-04-01", "actual": 170.89, "filtered": 170.02 },
    ...
    { "date": "2025-03-31", "actual": 220.15, "filtered": 219.42 }
  ],
  "lastUpdated": "2025-03-31T15:45:23.123Z",
  "parameters": {
    "q": 0.10,
    "r": 1.5
  },
  "computationRange": {
    "startDate": "2024-03-31",
    "endDate": "2025-03-31"
  }
}
```

---

### Example 3: Custom Date Range

**Request:**
```bash
POST /api/quant/kalman/compute?startDate=2025-01-15&endDate=2025-03-15
Content-Type: application/json
X-TRADER-KEY: your_secure_trader_key_here

{
  "ticker": "MSFT",
  "dateRange": "3M"
}
```

**Response (200 OK):**
```json
{
  "ticker": "MSFT",
  "latestPrice": 435.82,
  "lastPrice": 435.82,
  "filteredPrice": 434.21,
  "trend": "BEARISH",
  "velocity": -0.0089,
  "uncertainty": 2.145,
  "confidence": 0.7854,
  "signalToNoise": 4.1456,
  "history": [
    { "date": "2025-01-15", "actual": 445.32, "filtered": 445.32 },
    { "date": "2025-01-16", "actual": 443.89, "filtered": 444.42 },
    ...
    { "date": "2025-03-15", "actual": 435.82, "filtered": 434.21 }
  ],
  "lastUpdated": "2025-03-31T15:45:23.123Z",
  "parameters": {
    "q": 0.05,
    "r": 2.0
  },
  "computationRange": {
    "startDate": "2025-01-15",
    "endDate": "2025-03-15"
  }
}
```

---

### Example 4: Error - Insufficient Data

**Request:**
```bash
POST /api/quant/kalman/compute
Content-Type: application/json
X-TRADER-KEY: your_secure_trader_key_here

{
  "ticker": "NEWSTOCK",
  "dateRange": "1D"
}
```

**Response (200 OK with error):**
```json
{
  "error": "Insufficient data for Kalman: need at least 10 days, got 1"
}
```

---

### Example 5: Error - Missing Required Parameter

**Request:**
```bash
POST /api/quant/kalman/compute
Content-Type: application/json
X-TRADER-KEY: your_secure_trader_key_here

{
  "ticker": "NVDA"
}
```

**Response (200 OK with error):**
```json
{
  "error": "Required: ticker, dateRange"
}
```

---

## HTTP Status Codes

| Status | Scenario | Response Format |
|--------|----------|-----------------|
| 200 | Success | `KalmanResult` |
| 200 | Service error | `{ "error": "message" }` |
| 400 | Missing required fields | `{ "error": "Required: ..." }` |
| 401 | Invalid X-TRADER-KEY | `{ "error": "Unauthorized" }` |
| 500 | Unexpected error | `{ "error": "Internal server error" }` |

---

## Query Parameter Specifications

### startDate (Optional)
- **Type:** string
- **Format:** YYYY-MM-DD
- **Example:** 2025-01-15
- **Behavior:** Overrides dateRange if provided
- **Validation:** Must be valid date, typically before endDate
- **Default:** Calculated from dateRange

### endDate (Optional)
- **Type:** string
- **Format:** YYYY-MM-DD
- **Example:** 2025-03-31
- **Behavior:** Overrides dateRange if provided
- **Validation:** Must be valid date, typically after startDate
- **Default:** Today's date (current date)

---

## Request Header Requirements

### Required Headers
```
X-TRADER-KEY: {your_secure_trader_key}
Content-Type: application/json
```

### Optional Headers
```
Accept: application/json
Accept-Encoding: gzip, deflate
```

---

## Response Header Specifications

```
Content-Type: application/json; charset=utf-8
Content-Length: {size}
Cache-Control: no-cache, no-store, must-revalidate
X-Request-ID: {uuid}
```

---

## Rate Limiting (If Implemented)

```
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 999
X-RateLimit-Reset: 1704067200
```

Current: No rate limiting on this endpoint
Recommended: 1000 requests per hour per API key

---

## Data Type Specifications

### Number Fields
- **Prices:** Fixed precision (2 decimal places)
- **Velocity:** 4 decimal places minimum
- **Uncertainty:** 3 decimal places minimum
- **Confidence:** 0-1 range
- **SignalToNoise:** 2 decimal places minimum

### Date Fields
- **Format:** YYYY-MM-DD (ISO 8601)
- **Example:** 2025-03-31
- **Timezone:** UTC

### String Fields
- **Ticker:** UPPERCASE
- **Trend:** UPPERCASE enum (BULLISH, BEARISH, NEUTRAL)
- **Error:** Descriptive human-readable message

---

## Pagination (Not Applicable)

History array is not paginated. All computed points are returned.

Typical response sizes:
- 1D: 1 bar → ~100 bytes
- 5D: 5 bars → ~300 bytes
- 1M: 21 bars → ~1KB
- 3M: 63 bars → ~3KB
- 6M: 126 bars → ~6KB
- 1Y: 252 bars → ~12KB
- ALL: 504 bars → ~24KB

---

## Content Negotiation

Currently supports: `application/json` only

Future support: `application/xml`, `text/csv`

---

## CORS Settings

If frontend is separate domain:
```
Access-Control-Allow-Origin: https://your-frontend-domain
Access-Control-Allow-Methods: GET, POST, OPTIONS
Access-Control-Allow-Headers: Content-Type, X-TRADER-KEY
Access-Control-Max-Age: 3600
```

---

## Validation Rules

| Field | Rule | Example Valid | Example Invalid |
|-------|------|---|---|
| ticker | 1-5 characters, alphanumeric | NVDA | NVIDIAAA |
| dateRange | One of enum values | 3M | 2M |
| processNoise | 0.01-0.2 recommended | 0.05 | 1000 |
| measurementNoise | 0.5-10 recommended | 2.0 | -1 |
| startDate | YYYY-MM-DD format | 2025-01-15 | 01/15/2025 |
| endDate | YYYY-MM-DD format | 2025-03-31 | 3/31/25 |

---

## API Versioning

Current API Version: v1 (implied, no version prefix)

Future: `/api/v2/quant/kalman/compute` if breaking changes needed

---

## Deprecation Policy

The original GET `/api/quant/kalman` endpoint will remain supported indefinitely for backward compatibility. New code should use POST `/api/quant/kalman/compute`.
