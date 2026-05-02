import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { API_KEY_SCOPES_METADATA_KEY } from './api-key-scopes.decorator'
import { ApiKeyScope, AuthenticatedRequest } from './auth.service'

@Injectable()
export class ApiKeyScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const requiredScopes = this.reflector.getAllAndOverride<ApiKeyScope[]>(API_KEY_SCOPES_METADATA_KEY, [
      context.getHandler(),
      context.getClass(),
    ])

    if (!requiredScopes || requiredScopes.length === 0) {
      return true
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    if (request.authType !== 'api-key') {
      return true
    }

    const grantedScopes = new Set(request.apiKey?.scopes || [])
    const missingScopes = requiredScopes.filter((scope) => !grantedScopes.has(scope))
    if (missingScopes.length > 0) {
      throw new ForbiddenException(`API key is missing required scopes: ${missingScopes.join(', ')}`)
    }

    return true
  }
}