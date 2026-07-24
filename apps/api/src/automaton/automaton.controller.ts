import { Controller, Post, Get, Logger } from '@nestjs/common'
import { AutomatonEngine } from './engine.service'

@Controller('api/automaton')
export class AutomatonController {
  private readonly logger = new Logger(AutomatonController.name)

  constructor(private readonly engine: AutomatonEngine) {}

  @Post('pulse')
  async triggerPulse() {
    this.logger.log('Manual Automaton Pulse triggered')
    // Run async so HTTP responds immediately
    void this.engine.pulse()
    return { status: 'Pulse initiated' }
  }
}
