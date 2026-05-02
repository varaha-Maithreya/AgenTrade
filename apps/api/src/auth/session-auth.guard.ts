import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common'
import { AuthService, AuthenticatedRequest } from './auth.service'

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(private authService: AuthService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    request.user = await this.authService.requireAuthenticatedUser(request)
    return true
  }
}