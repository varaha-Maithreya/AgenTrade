import { Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { PrismaService } from '../prisma/prisma.service'

/**
 * Topic Clustering Service — clusters articles into topics using a
 * simplified LDA-like approach with TF-IDF vectorization and K-means clustering.
 */

export interface TopicResult {
  topicId: string
  name: string
  keywords: string[]
  articleCount: number
}

export interface TopicSummary {
  topicId: string
  name: string
  keywords: string[]
  articleCount: number
  assignedAt: Date
}

export interface ArticleWithTopic {
  id: string
  title: string
  summary: string | null
  publishedAt: Date
  sentimentLabel: string | null
  topicId: string
  topicName: string
}

interface TFIDFVector {
  [term: string]: number
}

interface KMeansCluster {
  center: TFIDFVector
  articles: string[]
}

@Injectable()
export class TopicClusteringService {
  private readonly logger = new Logger(TopicClusteringService.name)

  private readonly stopWords = new Set([
    'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
    'of', 'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been',
    'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
    'could', 'should', 'may', 'might', 'shall', 'can', 'need', 'dare',
    'ought', 'used', 'it', 'its', 'this', 'that', 'these', 'those', 'i',
    'you', 'he', 'she', 'we', 'they', 'what', 'which', 'who', 'whom',
    'whose', 'where', 'when', 'why', 'how', 'all', 'each', 'every', 'both',
    'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not',
    'only', 'own', 'same', 'so', 'than', 'too', 'very', 'just', 'don',
    'now', 'about', 'into', 'through', 'during', 'before', 'after', 'above',
    'below', 'between', 'under', 'again', 'further', 'then', 'once', 'here',
    'there', 'any', 'as', 'if', 'because', 'while', 'also', 'up', 'out',
    'off', 'over', 's', 't', 'm', 're', 've', 'll', 'd', 'new', 'year',
    'company', 'companies', 'stock', 'market', 'report', 'said', 'says',
    'according', 'one', 'two', 'three', 'first', 'last', 'next', 'many',
    'much', 'well', 'back', 'even', 'still', 'already', 'another', 'get',
    'make', 'like', 'just', 'over', 'think', 'see', 'know', 'take', 'come',
    'want', 'give', 'use', 'find', 'tell', 'ask', 'work', 'seem', 'feel',
    'try', 'leave', 'call', 'good', 'high', 'low', 'long', 'little', 'old',
    'right', 'big', 'different', 'small', 'large', 'next', 'early', 'young',
    'important', 'public', 'bad', 'same', 'able', 'after', 'before', 'between',
  ])

  constructor(private prisma: PrismaService) {}

  /**
   * Cluster all unclustered articles into topics using TF-IDF + K-means.
   * Returns the topic results with keywords and article counts.
   */
  async clusterArticles(numTopics: number = 10): Promise<TopicResult[]> {
    this.logger.log(`Starting topic clustering with ${numTopics} topics...`)

    const articles = await this.prisma.article.findMany({
      where: {
        summary: { not: null },
      },
      select: {
        id: true,
        title: true,
        summary: true,
      },
      take: 2000,
    })

    if (articles.length < numTopics * 2) {
      this.logger.warn(`Not enough articles to cluster: ${articles.length} articles, need at least ${numTopics * 2}`)
      return []
    }

    const corpus = articles.map((a) => this.tokenize(`${a.title} ${a.summary}`))

    const tfidfVectors = this.computeTFIDF(corpus)

    const vocabulary = Object.keys(tfidfVectors[0] || {})

    if (vocabulary.length === 0) {
      this.logger.warn('Empty vocabulary after TF-IDF computation')
      return []
    }

    const clusters = this.kMeans(tfidfVectors, numTopics, 20)

    await this.prisma.articleTopic.deleteMany({})

    const topicResults: TopicResult[] = []

    for (let i = 0; i < clusters.length; i++) {
      const cluster = clusters[i]
      const topicId = `topic_${i}`

      if (cluster.articles.length === 0) continue

      const topicKeywords = this.getTopKeywordsForCluster(cluster, tfidfVectors, vocabulary, 5)
      const topicName = this.generateTopicName(topicKeywords)

      const articleIds = cluster.articles
      const topicData = articleIds.map((articleId) => ({
        topicId,
        name: topicName,
        keywords: JSON.stringify(topicKeywords),
        articleId,
      }))

      await this.prisma.articleTopic.createMany({
        data: topicData,
      })

      topicResults.push({
        topicId,
        name: topicName,
        keywords: topicKeywords,
        articleCount: articleIds.length,
      })
    }

    this.logger.log(`Topic clustering complete: ${topicResults.length} topics created from ${articles.length} articles`)
    return topicResults
  }

  /**
   * Get current topics with article counts.
   */
  async getTopics(limit: number = 20): Promise<TopicSummary[]> {
    const topics = await this.prisma.articleTopic.groupBy({
      by: ['topicId', 'name', 'keywords'],
      _count: {
        articleId: true,
      },
      orderBy: {
        _count: {
          articleId: 'desc',
        },
      },
      take: limit,
    })

    return topics.map((t) => ({
      topicId: t.topicId,
      name: t.name,
      keywords: JSON.parse(t.keywords),
      articleCount: t._count.articleId,
      assignedAt: new Date(),
    }))
  }

  /**
   * Get all articles in a specific topic.
   */
  async getTopicArticles(topicId: string): Promise<ArticleWithTopic[]> {
    const topicAssignments = await this.prisma.articleTopic.findMany({
      where: { topicId },
      include: {
        article: {
          select: {
            id: true,
            title: true,
            summary: true,
            publishedAt: true,
            sentimentLabel: true,
          },
        },
      },
      orderBy: {
        assignedAt: 'desc',
      },
    })

    const topicInfo = topicAssignments[0]

    return topicAssignments
      .filter((ta) => ta.article)
      .map((ta) => ({
        id: ta.article.id,
        title: ta.article.title,
        summary: ta.article.summary,
        publishedAt: ta.article.publishedAt,
        sentimentLabel: ta.article.sentimentLabel,
        topicId: ta.topicId,
        topicName: ta.name,
      }))
  }

  /**
   * Tokenize text into words, removing stop words and short tokens.
   */
  private tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((token) => token.length > 2 && !this.stopWords.has(token))
  }

  /**
   * Compute TF-IDF vectors for a corpus of documents.
   * TF = term frequency in document / total terms in document
   * IDF = log(total documents / documents containing term)
   */
  private computeTFIDF(corpus: string[][]): TFIDFVector[] {
    const docCount = corpus.length

    const docTermFreq: Map<string, number>[] = corpus.map((doc) => {
      const freq = new Map<string, number>()
      for (const term of doc) {
        freq.set(term, (freq.get(term) || 0) + 1)
      }
      return freq
    })

    const docCountWithTerm = new Map<string, number>()
    for (const freq of docTermFreq) {
      for (const term of freq.keys()) {
        docCountWithTerm.set(term, (docCountWithTerm.get(term) || 0) + 1)
      }
    }

    const vectors: TFIDFVector[] = corpus.map((doc, docIdx) => {
      const vector: TFIDFVector = {}
      const freq = docTermFreq[docIdx]
      const totalTerms = doc.length

      for (const [term, count] of freq.entries()) {
        const tf = count / totalTerms
        const idf = Math.log(docCount / (docCountWithTerm.get(term) || 1))
        vector[term] = tf * idf
      }

      return vector
    })

    return vectors
  }

  /**
   * K-means clustering algorithm.
   * Uses cosine distance for similarity measurement.
   */
  private kMeans(vectors: TFIDFVector[], k: number, maxIterations: number): KMeansCluster[] {
    const allTerms = new Set<string>()
    for (const v of vectors) {
      for (const term of Object.keys(v)) {
        allTerms.add(term)
      }
    }
    const terms = Array.from(allTerms)

    const toDense = (v: TFIDFVector): number[] => terms.map((t) => v[t] || 0)

    const denseVectors = vectors.map(toDense)

    const centers = this.initializeCentroids(denseVectors, k, terms)

    let assignments: number[] = new Array(vectors.length).fill(-1)

    for (let iter = 0; iter < maxIterations; iter++) {
      const newAssignments = denseVectors.map((vec) => {
        let bestCluster = 0
        let bestSimilarity = -1

        for (let c = 0; c < k; c++) {
          const similarity = this.cosineSimilarity(vec, centers[c])
          if (similarity > bestSimilarity) {
            bestSimilarity = similarity
            bestCluster = c
          }
        }

        return bestCluster
      })

      const converged = newAssignments.every((a, i) => a === assignments[i])
      assignments = newAssignments

      if (converged) {
        this.logger.log(`K-means converged after ${iter + 1} iterations`)
        break
      }

      for (let c = 0; c < k; c++) {
        const clusterVectors = denseVectors.filter((_, i) => assignments[i] === c)
        if (clusterVectors.length > 0) {
          const newCenter = new Array(terms.length).fill(0)
          for (const vec of clusterVectors) {
            for (let j = 0; j < vec.length; j++) {
              newCenter[j] += vec[j]
            }
          }
          for (let j = 0; j < newCenter.length; j++) {
            newCenter[j] /= clusterVectors.length
          }
          centers[c] = newCenter
        }
      }
    }

    const clusters: KMeansCluster[] = Array.from({ length: k }, (_, i) => ({
      center: this.denseToSparse(centers[i], terms),
      articles: [],
    }))

    for (let i = 0; i < assignments.length; i++) {
      const clusterIdx = assignments[i]
      if (clusterIdx >= 0 && clusterIdx < k) {
        clusters[clusterIdx].articles.push(vectors[i] ? `article_${i}` : '')
      }
    }

    const articleIds: string[] = []
    for (let i = 0; i < vectors.length; i++) {
      articleIds.push(`article_${i}`)
    }

    const finalClusters: KMeansCluster[] = Array.from({ length: k }, () => ({
      center: {},
      articles: [],
    }))

    for (let i = 0; i < assignments.length; i++) {
      const clusterIdx = assignments[i]
      if (clusterIdx >= 0 && clusterIdx < k) {
        finalClusters[clusterIdx].articles.push(articleIds[i])
        for (const [term, value] of Object.entries(vectors[i])) {
          finalClusters[clusterIdx].center[term] = (finalClusters[clusterIdx].center[term] || 0) + value
        }
      }
    }

    for (const cluster of finalClusters) {
      const count = cluster.articles.length
      if (count > 0) {
        for (const term of Object.keys(cluster.center)) {
          cluster.center[term] /= count
        }
      }
    }

    return finalClusters
  }

  /**
   * Initialize centroids using K-means++ strategy.
   */
  private initializeCentroids(vectors: number[][], k: number, terms: string[]): number[][] {
    const centers: number[][] = []

    const firstIdx = Math.floor(Math.random() * vectors.length)
    centers.push([...vectors[firstIdx]])

    for (let c = 1; c < k; c++) {
      const distances = vectors.map((vec) => {
        let minDist = Infinity
        for (const center of centers) {
          const dist = this.euclideanDistance(vec, center)
          if (dist < minDist) minDist = dist
        }
        return minDist * minDist
      })

      const totalDist = distances.reduce((a, b) => a + b, 0)
      if (totalDist === 0) {
        centers.push([...vectors[Math.floor(Math.random() * vectors.length)]])
        continue
      }

      let rand = Math.random() * totalDist
      let chosenIdx = 0
      for (let i = 0; i < distances.length; i++) {
        rand -= distances[i]
        if (rand <= 0) {
          chosenIdx = i
          break
        }
      }

      centers.push([...vectors[chosenIdx]])
    }

    return centers
  }

  /**
   * Compute cosine similarity between two vectors.
   */
  private cosineSimilarity(a: number[], b: number[]): number {
    let dotProduct = 0
    let normA = 0
    let normB = 0

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i]
      normA += a[i] * a[i]
      normB += b[i] * b[i]
    }

    const denominator = Math.sqrt(normA) * Math.sqrt(normB)
    if (denominator === 0) return 0
    return dotProduct / denominator
  }

  /**
   * Compute Euclidean distance between two vectors.
   */
  private euclideanDistance(a: number[], b: number[]): number {
    let sum = 0
    for (let i = 0; i < a.length; i++) {
      const diff = a[i] - b[i]
      sum += diff * diff
    }
    return Math.sqrt(sum)
  }

  /**
   * Convert dense vector to sparse representation.
   */
  private denseToSparse(dense: number[], terms: string[]): TFIDFVector {
    const sparse: TFIDFVector = {}
    for (let i = 0; i < terms.length; i++) {
      if (dense[i] !== 0) {
        sparse[terms[i]] = dense[i]
      }
    }
    return sparse
  }

  /**
   * Get top keywords for a cluster based on TF-IDF scores.
   */
  private getTopKeywordsForCluster(
    cluster: KMeansCluster,
    vectors: TFIDFVector[],
    vocabulary: string[],
    topN: number,
  ): string[] {
    const scores: { [term: string]: number } = {}

    for (const articleIdx of cluster.articles) {
      const idx = parseInt(articleIdx.replace('article_', ''))
      if (isNaN(idx) || idx >= vectors.length) continue
      const vector = vectors[idx]
      for (const term of Object.keys(vector)) {
        scores[term] = (scores[term] || 0) + vector[term]
      }
    }

    return Object.entries(scores)
      .sort((a, b) => b[1] - a[1])
      .slice(0, topN)
      .map(([term]) => term)
  }

  /**
   * Generate a human-readable topic name from keywords.
   */
  private generateTopicName(keywords: string[]): string {
    if (keywords.length === 0) return 'Uncategorized'

    const financeTopics: { keywords: string[]; name: string }[] = [
      { keywords: ['earnings', 'revenue', 'profit', 'quarter', 'report'], name: 'Earnings Reports' },
      { keywords: ['fed', 'rate', 'interest', 'inflation', 'fomc'], name: 'Federal Reserve & Rates' },
      { keywords: ['ai', 'artificial', 'intelligence', 'machine', 'learning'], name: 'Artificial Intelligence' },
      { keywords: ['chip', 'semiconductor', 'nvidia', 'gpu', 'processor'], name: 'Semiconductor Industry' },
      { keywords: ['crypto', 'bitcoin', 'ethereum', 'blockchain', 'digital'], name: 'Cryptocurrency' },
      { keywords: ['merger', 'acquisition', 'buyout', 'deal', 'takeover'], name: 'Mergers & Acquisitions' },
      { keywords: ['oil', 'energy', 'gas', 'petroleum', 'opec'], name: 'Energy Markets' },
      { keywords: ['housing', 'real', 'estate', 'mortgage', 'home'], name: 'Real Estate' },
      { keywords: ['bank', 'lending', 'credit', 'financial', 'loan'], name: 'Banking & Finance' },
      { keywords: ['electric', 'vehicle', 'ev', 'tesla', 'autonomous'], name: 'Electric Vehicles' },
      { keywords: ['cloud', 'aws', 'azure', 'saas', 'software'], name: 'Cloud Computing' },
      { keywords: ['healthcare', 'drug', 'fda', 'pharma', 'biotech'], name: 'Healthcare & Biotech' },
      { keywords: ['trade', 'tariff', 'china', 'export', 'import'], name: 'International Trade' },
      { keywords: ['layoff', 'job', 'employment', 'workforce', 'hiring'], name: 'Employment & Labor' },
      { keywords: ['dividend', 'yield', 'payout', 'shareholder', 'return'], name: 'Dividends & Returns' },
    ]

    let bestMatch = keywords.slice(0, 3).join(' & ').replace(/\b\w/g, (c) => c.toUpperCase())
    let bestScore = 0

    for (const topic of financeTopics) {
      let score = 0
      for (const kw of keywords) {
        if (topic.keywords.some((tk) => tk.includes(kw) || kw.includes(tk))) {
          score++
        }
      }
      if (score > bestScore) {
        bestScore = score
        bestMatch = topic.name
      }
    }

    return bestMatch
  }

  /**
   * Cron job: re-cluster articles daily at 2 AM.
   */
  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async scheduledClustering() {
    this.logger.log('Starting scheduled topic clustering...')
    await this.clusterArticles(10)
    this.logger.log('Scheduled topic clustering complete')
  }
}
