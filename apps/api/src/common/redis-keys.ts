export const REDIS_PREFIX = 'agentrade:'

export const REDIS_KEYS = {
  dedup: (hash: string) => `${REDIS_PREFIX}dedup:${hash}`,
  velocity: (titleHash: string) => `${REDIS_PREFIX}velocity:${titleHash}`,
  chatSession: (userId: string, sessionId: string) => `${REDIS_PREFIX}chat:${userId}:${sessionId}`,
  chatSummary: (userId: string, sessionId: string) => `${REDIS_PREFIX}chat:summary:${userId}:${sessionId}`,
  chatIndex: (userId: string) => `${REDIS_PREFIX}chat:index:${userId}`,
  priceCache: (ticker: string) => `${REDIS_PREFIX}price:${ticker}`,
} as const

export type RedisKey = ReturnType<typeof REDIS_KEYS[keyof typeof REDIS_KEYS]>