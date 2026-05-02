import { ArrayNotEmpty, IsArray, IsIn, IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator'
import { API_KEY_SCOPE_VALUES } from '../auth.service'

export class CreateApiKeyDto {
  @IsString()
  @MaxLength(120)
  name: string

  @IsArray()
  @ArrayNotEmpty()
  @IsIn(API_KEY_SCOPE_VALUES, { each: true })
  scopes: Array<(typeof API_KEY_SCOPE_VALUES)[number]>

  @IsOptional()
  @IsISO8601()
  expiresAt?: string
}