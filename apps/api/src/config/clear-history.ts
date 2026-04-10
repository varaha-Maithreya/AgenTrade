import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  console.log('Clearing all price history for clean re-fetch...')
  
  const deleted = await prisma.priceHistory.deleteMany({
    where: { interval: '1d' }
  })
  
  console.log(`Deleted ${deleted.count} price history rows`)
  
  // Also clear technical analysis since it was computed from bad data
  const deletedTA = await prisma.technicalAnalysis.deleteMany({})
  console.log(`Deleted ${deletedTA.count} technical analysis rows`)
  
  // Clear multi-factor scores too
  const deletedMF = await prisma.multiFactorScore.deleteMany({})
  console.log(`Deleted ${deletedMF.count} multi-factor score rows`)
  
  console.log('Done — ready for clean re-fetch')
  await prisma.$disconnect()
}

main().catch(console.error)