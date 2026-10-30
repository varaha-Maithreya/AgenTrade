import { ConfigService } from '@nestjs/config'

export interface RedisConnectionOptions {
  host: string
  port: number
  username?: string
  password?: string
  db?: number
}

/**
 * One place to read Redis settings. REDIS_URL (redis://:password@host:port/db)
 * wins; REDIS_HOST / REDIS_PORT / REDIS_PASSWORD are the fallback. Every
 * client must use this so a Redis password applies everywhere.
 */
export function redisConnectionFromConfig(config: ConfigService): RedisConnectionOptions {
  const url = config.get<string>('REDIS_URL')
  if (url) {
    const u = new URL(url)
    const db = u.pathname && u.pathname !== '/' ? Number(u.pathname.slice(1)) : undefined
    return {
      host: u.hostname || 'localhost',
      port: parseInt(u.port || '6379', 10),
      username: u.username ? decodeURIComponent(u.username) : undefined,
      password: u.password ? decodeURIComponent(u.password) : config.get<string>('REDIS_PASSWORD') || undefined,
      db: Number.isFinite(db) ? db : undefined,
    }
  }
  return {
    host: config.get<string>('REDIS_HOST') || 'localhost',
    port: Number(config.get('REDIS_PORT')) || 6379,
    password: config.get<string>('REDIS_PASSWORD') || undefined,
  }
}
