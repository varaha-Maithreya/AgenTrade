import { PrismaClient } from '@prisma/client'
import { Logger } from '@nestjs/common'

const prisma = new PrismaClient()
const logger = new Logger('ClearHistory')

async function main() {
  logger.log('Clearing all price history for clean re-fetch...')
  
  const deleted = await prisma.priceHistory.deleteMany({
    where: { interval: '1d' }
  })
  
  logger.log(`Deleted ${deleted.count} price history rows`)
  
  // Also clear technical analysis since it was computed from bad data
  const deletedTA = await prisma.technicalAnalysis.deleteMany({})
  logger.log(`Deleted ${deletedTA.count} technical analysis rows`)
  
  // Clear multi-factor scores too
  const deletedMF = await prisma.multiFactorScore.deleteMany({})
  logger.log(`Deleted ${deletedMF.count} multi-factor score rows`)
  
  logger.log('Done — ready for clean re-fetch')
  await prisma.$disconnect()
}

main().catch(err => {
  logger.error(err)
  process.exit(1)
})
