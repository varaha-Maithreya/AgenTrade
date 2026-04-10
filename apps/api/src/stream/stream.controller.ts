import { Controller, Sse, MessageEvent } from '@nestjs/common'
import { Observable, interval, switchMap, from, map, catchError, of } from 'rxjs'
import { PrismaService } from '../prisma/prisma.service'

/**
 * Server-Sent Events endpoint for real-time dashboard updates.
 * Frontend connects once, receives new signals/alerts as they happen.
 */
@Controller('api/stream')
export class StreamController {
  constructor(private prisma: PrismaService) {}

  @Sse('signals')
  streamSignals(): Observable<MessageEvent> {
    let lastChecked = new Date()

    // Poll every 10 seconds for new signals
    return interval(10000).pipe(
      switchMap(() => {
        const since = lastChecked
        lastChecked = new Date()

        return from(
          this.prisma.signal.findMany({
            where: { generatedAt: { gt: since } },
            orderBy: { generatedAt: 'desc' },
            take: 10,
            include: { company: true },
          })
        ).pipe(
          map(signals => {
            if (signals.length === 0) {
              return { data: JSON.stringify({ type: 'heartbeat', time: new Date().toISOString() }) }
            }
            return {
              data: JSON.stringify({
                type: 'signals',
                signals: signals.map(s => ({
                  id: s.id,
                  ticker: s.ticker,
                  score: s.score,
                  label: s.label,
                  explanation: s.explanation,
                  sentimentComponent: s.sentimentComponent,
                  generatedAt: s.generatedAt,
                  companyName: (s as any).company?.name,
                })),
              }),
            }
          }),
          catchError(() => of({ data: JSON.stringify({ type: 'error' }) })),
        )
      }),
    )
  }

  @Sse('alerts')
  streamAlerts(): Observable<MessageEvent> {
    let lastChecked = new Date()

    return interval(5000).pipe(
      switchMap(() => {
        const since = lastChecked
        lastChecked = new Date()

        return from(
          this.prisma.alert.findMany({
            where: { sentAt: { gt: since }, isRead: false },
            orderBy: { sentAt: 'desc' },
            take: 5,
          })
        ).pipe(
          map(alerts => {
            if (alerts.length === 0) {
              return { data: JSON.stringify({ type: 'heartbeat' }) }
            }
            return {
              data: JSON.stringify({ type: 'alerts', alerts }),
            }
          }),
          catchError(() => of({ data: JSON.stringify({ type: 'error' }) })),
        )
      }),
    )
  }
}
