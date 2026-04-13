import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'

/**
 * TimesFM (Time-series Foundation Model) - Google Research
 * 
 * This service provides zero-shot forecasting by calling the
 * specialized Python NLP/Quant service.
 */
@Injectable()
export class TimesFMService {
  private readonly logger = new Logger(TimesFMService.name)
  private readonly nlpUrl: string

  constructor(private config: ConfigService) {
    this.nlpUrl = this.config.get('NLP_SERVICE_URL') || 'http://nlp:8000'
  }

  async forecast(ticker: string, horizon = 32) {
    try {
      this.logger.log(`Requesting TimesFM forecast for ${ticker} (horizon=${horizon})`)
      
      const response = await axios.post(`${this.nlpUrl}/timesfm/forecast`, {
        ticker: ticker.toUpperCase(),
        horizon,
        context_length: 128
      }, { timeout: 30000 })

      if (response.data.error) {
        throw new Error(response.data.error)
      }

      return response.data
    } catch (err: any) {
      this.logger.error(`TimesFM failure for ${ticker}: ${err.message}`)
      throw err
    }
  }
}
