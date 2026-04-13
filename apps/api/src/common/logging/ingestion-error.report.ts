import { Logger, Injectable } from '@nestjs/common'

export interface IngestionErrorReport {
  source: string
  operation: string
  ticker?: string
  error: string
  stack?: string
  timestamp: string
  metadata?: Record<string, any>
}

@Injectable()
export class IngestionErrorReporter {
  private readonly logger = new Logger('IngestionErrorReporter')

  report(report: Omit<IngestionErrorReport, 'timestamp'>) {
    const fullReport: IngestionErrorReport = {
      ...report,
      timestamp: new Date().toISOString(),
    }

    this.logger.error(
      `Ingestion Failure: [${fullReport.source}] ${fullReport.operation} ${fullReport.ticker ? `for ${fullReport.ticker}` : ''} - ${fullReport.error}`,
      fullReport.stack
    )

    // In a production environment, we could also save this to a specialized 'IngestionError' table
    // for dashboard monitoring. For now, we ensure structured logging.
  }
}

// Simple functional wrapper for services not yet using DI properly
export function reportIngestionError(report: Omit<IngestionErrorReport, 'timestamp'>) {
  const logger = new Logger(report.source)
  logger.error(
    `Ingestion Failure: ${report.operation} ${report.ticker ? `for ${report.ticker}` : ''} - ${report.error}`,
    report.stack
  )
}
