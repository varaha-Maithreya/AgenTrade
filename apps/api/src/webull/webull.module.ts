import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { WebullSignatureService } from './webull-signature.service'
import { WebullAuthService } from './webull-auth.service'
import { WebullService } from './webull.service'
import { WebullController } from './webull.controller'
import { WebullRagService } from './webull-rag.service'
import { WebullRuntimeConfigService } from './webull-runtime-config.service'

@Module({
  imports: [ConfigModule],
  controllers: [WebullController],
  providers: [WebullSignatureService, WebullAuthService, WebullService, WebullRagService, WebullRuntimeConfigService],
  exports: [WebullService, WebullRagService, WebullRuntimeConfigService],
})
export class WebullModule {}
