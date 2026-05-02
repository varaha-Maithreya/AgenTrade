import { SetMetadata } from '@nestjs/common'
import { ApiKeyScope } from './auth.service'

export const API_KEY_SCOPES_METADATA_KEY = 'api-key-scopes'

export const ApiKeyScopes = (...scopes: ApiKeyScope[]) => SetMetadata(API_KEY_SCOPES_METADATA_KEY, scopes)