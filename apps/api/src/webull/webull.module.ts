import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { WebullSignatureService } from './webull-signature.service'
import { WebullAuthService } from './webull-auth.service'
import { WebullService } from './webull.service'
import { WebullController } from './webull.controller'

@Module({
  imports: [ConfigModule],
  controllers: [WebullController],
  providers: [WebullSignatureService, WebullAuthService, WebullService],
  exports: [WebullService],
})
export class WebullModule {}
