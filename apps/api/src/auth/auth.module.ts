import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'
import { ApiKeyScopeGuard } from './api-key-scope.guard'
import { SessionAuthGuard } from './session-auth.guard'
import { SessionOnlyGuard } from './session-only.guard'

@Module({
  imports: [ConfigModule],
  controllers: [AuthController],
  providers: [AuthService, SessionAuthGuard, SessionOnlyGuard, ApiKeyScopeGuard],
  exports: [AuthService, SessionAuthGuard, SessionOnlyGuard, ApiKeyScopeGuard],
})
export class AuthModule {}