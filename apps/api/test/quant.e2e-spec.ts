import { Test, TestingModule } from '@nestjs/testing'
import { INestApplication } from '@nestjs/common'
import * as request from 'supertest'
import { AppModule } from '../src/app.module'

describe('QuantController (e2e)', () => {
  let app: INestApplication

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile()

    app = moduleFixture.createNestApplication()
    await app.init()
  })

  afterAll(async () => {
    await app.close()
  })

  describe('GET /api/quant/risk', () => {
    it('should return portfolio risk metrics', () => {
      return request(app.getHttpServer())
        .get('/api/quant/risk')
        .expect(200)
    })
  })

  describe('GET /api/quant/correlation', () => {
    it('should return error when fewer than 2 tickers provided', () => {
      return request(app.getHttpServer())
        .get('/api/quant/correlation?tickers=AAPL')
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('error')
        })
    })

    it('should return correlation matrix for valid tickers', () => {
      return request(app.getHttpServer())
        .get('/api/quant/correlation?tickers=AAPL,NVDA,MSFT')
        .expect(200)
    })
  })

  describe('GET /api/quant/regime', () => {
    it('should return error when no ticker provided', () => {
      return request(app.getHttpServer())
        .get('/api/quant/regime')
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('error')
        })
    })

    it('should return regime detection for valid ticker', () => {
      return request(app.getHttpServer())
        .get('/api/quant/regime?ticker=NVDA')
        .expect(200)
    })
  })

  describe('GET /api/quant/compare', () => {
    it('should return error when missing t1 or t2', () => {
      return request(app.getHttpServer())
        .get('/api/quant/compare?t1=NVDA')
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('error')
        })
    })

    it('should return relative value comparison for valid tickers', () => {
      return request(app.getHttpServer())
        .get('/api/quant/compare?t1=NVDA&t2=AMD')
        .expect(200)
    })
  })

  describe('POST /api/quant/montecarlo/stock', () => {
    it('should return error when missing ticker', () => {
      return request(app.getHttpServer())
        .post('/api/quant/montecarlo/stock')
        .send({ days: 30 })
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('error')
        })
    })

    it('should return error when missing days', () => {
      return request(app.getHttpServer())
        .post('/api/quant/montecarlo/stock')
        .send({ ticker: 'NVDA' })
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('error')
        })
    })
  })

  describe('POST /api/quant/options/bs', () => {
    it('should return error when missing required fields', () => {
      return request(app.getHttpServer())
        .post('/api/quant/options/bs')
        .send({ spot: 100 })
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('error')
        })
    })
  })

  describe('POST /api/quant/backtest', () => {
    it('should return error when missing required fields', () => {
      return request(app.getHttpServer())
        .post('/api/quant/backtest')
        .send({ ticker: 'NVDA' })
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('error')
        })
    })

    it('should return error for invalid strategy', () => {
      return request(app.getHttpServer())
        .post('/api/quant/backtest')
        .send({
          ticker: 'NVDA',
          startDate: '2024-01-01',
          endDate: '2024-12-31',
          strategy: 'invalid_strategy',
          initialCapital: 100000,
        })
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('error')
        })
    })
  })
})
