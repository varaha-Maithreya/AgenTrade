import { Test, TestingModule } from '@nestjs/testing'
import { StreamController } from './stream.controller'
import { PrismaService } from '../prisma/prisma.service'
import { Observable } from 'rxjs'

describe('StreamController', () => {
  let controller: StreamController
  let prisma: PrismaService

  beforeEach(async () => {
    jest.useFakeTimers()

    const module: TestingModule = await Test.createTestingModule({
      controllers: [StreamController],
      providers: [
        {
          provide: PrismaService,
          useValue: {
            signal: { findMany: jest.fn() },
            alert: { findMany: jest.fn() },
          },
        },
      ],
    }).compile()

    controller = module.get<StreamController>(StreamController)
    prisma = module.get<PrismaService>(PrismaService)
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.clearAllMocks()
  })

  describe('streamAlerts', () => {
    it('should catch errors from findMany and return error event', (done) => {
      jest.spyOn(prisma.alert, 'findMany').mockRejectedValue(new Error('Database error'))

      const subscription = controller.streamAlerts().subscribe({
        next: (event) => {
          try {
            expect(event.data).toBe(JSON.stringify({ type: 'error' }))
            subscription.unsubscribe()
            done()
          } catch (err) {
            subscription.unsubscribe()
            done(err)
          }
        },
        error: (err) => {
          subscription.unsubscribe()
          done(err)
        }
      })

      jest.advanceTimersByTimeAsync(5000)
    })

    it('should return heartbeat when no alerts found', (done) => {
      jest.spyOn(prisma.alert, 'findMany').mockResolvedValue([])

      const subscription = controller.streamAlerts().subscribe({
        next: (event) => {
          try {
            expect(event.data).toBe(JSON.stringify({ type: 'heartbeat' }))
            subscription.unsubscribe()
            done()
          } catch (err) {
            subscription.unsubscribe()
            done(err)
          }
        },
        error: (err) => {
          subscription.unsubscribe()
          done(err)
        }
      })

      jest.advanceTimersByTimeAsync(5000)
    })

    it('should return alerts when found', (done) => {
      const mockAlerts = [{ id: 1, message: 'Test Alert' }] as any
      jest.spyOn(prisma.alert, 'findMany').mockResolvedValue(mockAlerts)

      const subscription = controller.streamAlerts().subscribe({
        next: (event) => {
          try {
            expect(event.data).toBe(JSON.stringify({ type: 'alerts', alerts: mockAlerts }))
            subscription.unsubscribe()
            done()
          } catch (err) {
            subscription.unsubscribe()
            done(err)
          }
        },
        error: (err) => {
          subscription.unsubscribe()
          done(err)
        }
      })

      jest.advanceTimersByTimeAsync(5000)
    })
  })

  describe('streamSignals', () => {
    it('should catch errors from findMany and return error event', (done) => {
      jest.spyOn(prisma.signal, 'findMany').mockRejectedValue(new Error('Database error'))

      const subscription = controller.streamSignals().subscribe({
        next: (event) => {
          try {
            expect(event.data).toBe(JSON.stringify({ type: 'error' }))
            subscription.unsubscribe()
            done()
          } catch (err) {
            subscription.unsubscribe()
            done(err)
          }
        },
        error: (err) => {
          subscription.unsubscribe()
          done(err)
        }
      })

      jest.advanceTimersByTimeAsync(10000)
    })

    it('should return heartbeat when no signals found', (done) => {
      jest.spyOn(prisma.signal, 'findMany').mockResolvedValue([])
      const fixedTime = new Date('2023-01-01T00:00:00Z')
      jest.setSystemTime(fixedTime)

      const subscription = controller.streamSignals().subscribe({
        next: (event) => {
          try {
            const data = JSON.parse(event.data as string)
            expect(data.type).toBe('heartbeat')
            expect(data.time).toBeDefined()
            subscription.unsubscribe()
            done()
          } catch (err) {
            subscription.unsubscribe()
            done(err)
          }
        },
        error: (err) => {
          subscription.unsubscribe()
          done(err)
        }
      })

      jest.advanceTimersByTimeAsync(10000)
    })

    it('should return signals when found', (done) => {
      const mockSignals = [{
        id: '1',
        ticker: 'AAPL',
        score: 100,
        label: 'BUY',
        explanation: 'test',
        sentimentComponent: 0.5,
        generatedAt: new Date('2023-01-01T00:00:00Z'),
        company: { name: 'Apple Inc.' }
      }] as any

      jest.spyOn(prisma.signal, 'findMany').mockResolvedValue(mockSignals)

      const subscription = controller.streamSignals().subscribe({
        next: (event) => {
          try {
            expect(JSON.parse(event.data as string).type).toBe('signals')
            expect(JSON.parse(event.data as string).signals).toHaveLength(1)
            expect(JSON.parse(event.data as string).signals[0].companyName).toBe('Apple Inc.')
            subscription.unsubscribe()
            done()
          } catch (err) {
            subscription.unsubscribe()
            done(err)
          }
        },
        error: (err) => {
          subscription.unsubscribe()
          done(err)
        }
      })

      jest.advanceTimersByTimeAsync(10000)
    })
  })
})
