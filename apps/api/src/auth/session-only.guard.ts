import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common'
import { AuthService, AuthenticatedRequest } from './auth.service'

@Injectable()
export class SessionOnlyGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    request.user = await this.authService.requireSessionUser(request)
    request.authType = 'session'
    return true
  }
}