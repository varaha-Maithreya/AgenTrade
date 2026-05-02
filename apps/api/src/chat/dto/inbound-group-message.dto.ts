import { IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator'

export class InboundGroupMessageDto {
  @IsString()
  @IsNotEmpty()
  groupId: string

  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  message: string

  @IsOptional()
  @IsString()
  senderId?: string

  @IsOptional()
  @IsString()
  messageId?: string

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>
}
