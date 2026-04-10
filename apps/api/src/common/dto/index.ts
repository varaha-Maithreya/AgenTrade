import { IsString, IsOptional, IsInt, Min, Max, IsBoolean, IsEnum, IsArray, ValidateNested, IsNumber, IsUUID, IsEmail, MinLength, MaxLength, Matches } from 'class-validator'
import { Type } from 'class-transformer'

// ── Pagination ──

export class PaginationDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number = 1

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20
}

// ── Sorting ──

export class SortDto {
  @IsOptional()
  @IsString()
  sortBy?: string

  @IsOptional()
  @IsEnum(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc' = 'desc'
}

// ── Date Range ──

export class DateRangeDto {
  @IsOptional()
  @IsString()
  startDate?: string

  @IsOptional()
  @IsString()
  endDate?: string
}

// ── Ticker Param ──

export class TickerParamDto {
  @IsString()
  @MinLength(1)
  @MaxLength(10)
  @Matches(/^[A-Z]{1,5}$/, { message: 'Ticker must be 1-5 uppercase letters' })
  ticker: string
}

// ── Signal Query ──

export class SignalQueryDto {
  @IsOptional()
  @IsString()
  label?: string

  @IsOptional()
  @IsString()
  ticker?: string

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number
}

// ── News Query ──

export class NewsQueryDto {
  @IsOptional()
  @IsString()
  ticker?: string

  @IsOptional()
  @IsBoolean()
  macroOnly?: boolean
}

// ── Chat Message ──

export class ChatMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message: string

  @IsOptional()
  @IsArray()
  history?: { role: string; content: string }[]
}

// ── Position Size ──

export class PositionSizeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(10)
  ticker: string

  @IsNumber()
  @Min(0.01)
  entryPrice: number

  @IsNumber()
  @Min(0.01)
  stopLoss: number

  @IsNumber()
  @Min(100)
  portfolioValue: number
}

// ── Orchestrator Analysis ──

export class OrchestratorAnalysisDto {
  @IsString()
  @MinLength(1)
  @MaxLength(10)
  @Matches(/^[A-Z]{1,5}$/, { message: 'Ticker must be 1-5 uppercase letters' })
  ticker: string
}

// ── Search Query ──

export class SearchQueryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  q: string
}

// ── Email (for future auth) ──

export class EmailDto {
  @IsEmail()
  email: string
}

// ── UUID Param ──

export class UuidParamDto {
  @IsUUID()
  id: string
}
