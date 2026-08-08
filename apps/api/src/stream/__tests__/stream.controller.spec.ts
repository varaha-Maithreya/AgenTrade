import { Test, TestingModule } from '@nestjs/testing'
import { StreamController } from '../stream.controller'
import { PrismaService } from '../../prisma/prisma.service'
import { firstValueFrom, take, toArray } from 'rxjs'

describe('StreamController', () => {
  let controller: StreamController;
  let prismaService: {
    signal: { findMany: jest.Mock };
    alert: { findMany: jest.Mock };
  };

  beforeEach(async () => {
    jest.useFakeTimers();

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
    }).compile();

    controller = module.get<StreamController>(StreamController);
    prismaService = module.get(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  describe('streamSignals', () => {
    it('should emit a heartbeat when there are no new signals', async () => {
      prismaService.signal.findMany.mockResolvedValue([]);

      const stream$ = controller.streamSignals();

      const valuesPromise = firstValueFrom(stream$.pipe(take(1), toArray()));

      jest.advanceTimersByTime(10000);

      const values = await valuesPromise;
      expect(values.length).toBe(1);
      const data = JSON.parse(values[0].data as string);
      expect(data.type).toBe('heartbeat');
      expect(data.time).toBeDefined();
    });

    it('should emit mapped signals when new signals are found', async () => {
      const mockSignals = [
        {
          id: '1',
          ticker: 'AAPL',
          score: 80,
          label: 'BUY',
          explanation: 'Good earnings',
          sentimentComponent: 40,
          generatedAt: new Date('2024-01-01T00:00:00Z'),
          company: { name: 'Apple Inc.' },
        },
      ];

      prismaService.signal.findMany.mockResolvedValue(mockSignals);

      const stream$ = controller.streamSignals();
      const valuesPromise = firstValueFrom(stream$.pipe(take(1), toArray()));

      jest.advanceTimersByTime(10000);

      const values = await valuesPromise;
      expect(values.length).toBe(1);
      const data = JSON.parse(values[0].data as string);
      expect(data.type).toBe('signals');
      expect(data.signals.length).toBe(1);
      expect(data.signals[0]).toEqual({
        id: '1',
        ticker: 'AAPL',
        score: 80,
        label: 'BUY',
        explanation: 'Good earnings',
        sentimentComponent: 40,
        generatedAt: '2024-01-01T00:00:00.000Z',
        companyName: 'Apple Inc.',
      });
    });

    it('should handle database errors and emit an error event', async () => {
      prismaService.signal.findMany.mockRejectedValue(new Error('DB Error'));

      const stream$ = controller.streamSignals();
      const valuesPromise = firstValueFrom(stream$.pipe(take(1), toArray()));

      jest.advanceTimersByTime(10000);

      const values = await valuesPromise;
      expect(values.length).toBe(1);
      const data = JSON.parse(values[0].data as string);
      expect(data.type).toBe('error');
    });
  });

  describe('streamAlerts', () => {
    it('should emit a heartbeat when there are no new alerts', async () => {
      prismaService.alert.findMany.mockResolvedValue([]);

      const stream$ = controller.streamAlerts();

      const valuesPromise = firstValueFrom(stream$.pipe(take(1), toArray()));

      jest.advanceTimersByTime(5000);

      const values = await valuesPromise;
      expect(values.length).toBe(1);
      const data = JSON.parse(values[0].data as string);
      expect(data.type).toBe('heartbeat');
    });

    it('should emit alerts when new alerts are found', async () => {
      const mockAlerts = [
        {
          id: 'alert-1',
          message: 'Test alert',
          sentAt: new Date('2024-01-01T00:00:00Z'),
          isRead: false,
        },
      ];

      prismaService.alert.findMany.mockResolvedValue(mockAlerts);

      const stream$ = controller.streamAlerts();
      const valuesPromise = firstValueFrom(stream$.pipe(take(1), toArray()));

      jest.advanceTimersByTime(5000);

      const values = await valuesPromise;
      expect(values.length).toBe(1);
      const data = JSON.parse(values[0].data as string);
      expect(data.type).toBe('alerts');
      expect(data.alerts.length).toBe(1);
      expect(data.alerts[0].id).toBe('alert-1');
      expect(data.alerts[0].message).toBe('Test alert');
    });

    it('should handle database errors and emit an error event', async () => {
      prismaService.alert.findMany.mockRejectedValue(new Error('DB Error'));

      const stream$ = controller.streamAlerts();
      const valuesPromise = firstValueFrom(stream$.pipe(take(1), toArray()));

      jest.advanceTimersByTime(5000);

      const values = await valuesPromise;
      expect(values.length).toBe(1);
      const data = JSON.parse(values[0].data as string);
      expect(data.type).toBe('error');
    });
  });
});
