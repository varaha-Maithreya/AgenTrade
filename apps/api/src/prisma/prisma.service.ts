import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common'
import { Prisma, PrismaClient } from '@prisma/client'

/** Read actions on PriceHistory that should default to daily bars. */
const PRICE_HISTORY_READ_ACTIONS = new Set<Prisma.PrismaAction>([
  'findMany',
  'findFirst',
  'findFirstOrThrow',
  'count',
  'aggregate',
  'groupBy',
])

/**
 * PriceHistory stores daily bars ('1d') alongside intraday bars ('1m') from the
 * intraday backfill. Almost every analytics query expects daily data, so reads
 * that do not name an interval are scoped to '1d'. Pass `interval` explicitly
 * in the where clause to read intraday bars.
 */
export function scopePriceHistoryToDaily(params: Prisma.MiddlewareParams): Prisma.MiddlewareParams {
  if (params.model !== 'PriceHistory' || !PRICE_HISTORY_READ_ACTIONS.has(params.action)) {
    return params
  }
  const args = params.args ?? {}
  const where = args.where ?? {}
  if (Object.prototype.hasOwnProperty.call(where, 'interval')) {
    return params
  }
  return { ...params, args: { ...args, where: { ...where, interval: '1d' } } }
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name)

  constructor() {
    super({ log: ['error', 'warn'] })
    this.$use((params, next) => next(scopePriceHistoryToDaily(params)))
  }

  async onModuleInit() {
    await this.$connect()
    this.logger.log('Connected to PostgreSQL')
  }

  async onModuleDestroy() {
    await this.$disconnect()
  }
}
