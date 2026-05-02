import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common'
import { Request, Response } from 'express'
import { AuthService, AuthenticatedRequest } from './auth.service'
import { CurrentUser } from './current-user.decorator'
import { SessionOnlyGuard } from './session-only.guard'
import { SessionUser } from './auth.service'
import { CreateApiKeyDto } from './dto/create-api-key.dto'

@Controller('api/auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('register')
  async register(
    @Body() body: { email: string; password: string; displayName?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.register(body, req, res)
  }

  @Post('login')
  async login(
    @Body() body: { email: string; password: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.login(body, req, res)
  }

  @Post('logout')
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.logout(req, res)
  }

  @Get('me')
  async me(@Req() req: AuthenticatedRequest) {
    const user = await this.authService.requireAuthenticatedUser(req)
    return {
      user,
      authType: req.authType || 'session',
      apiKey: req.apiKey
        ? {
            id: req.apiKey.id,
            name: req.apiKey.name,
            keyPrefix: req.apiKey.keyPrefix,
            scopes: req.apiKey.scopes,
            expiresAt: req.apiKey.expiresAt,
          }
        : null,
    }
  }

  @Get('api-keys')
  @UseGuards(SessionOnlyGuard)
  async listApiKeys(@CurrentUser() user: SessionUser) {
    return this.authService.listApiKeys(user.id)
  }

  @Post('api-keys')
  @UseGuards(SessionOnlyGuard)
  async createApiKey(
    @Body(new ValidationPipe({ whitelist: true, transform: true })) body: CreateApiKeyDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.authService.createApiKey(user.id, body)
  }

  @Delete('api-keys/:id')
  @UseGuards(SessionOnlyGuard)
  async revokeApiKey(
    @Param('id') id: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.authService.revokeApiKey(user.id, id)
  }
}