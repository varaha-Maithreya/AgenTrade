// industry-graph.ts
//
// This is the knowledge graph of how macro events affect industries.
//
// When a big news event happens (war, oil spike, rate hike etc.),
// the system looks up that event type here and gets a structured
// list of which sectors are affected, in which direction,
// and with what confidence.
//
// This structured knowledge prevents the AI from hallucinating
// causal connections. Claude can only suggest impacts that are
// grounded in this graph.
//
// BULLISH = this event tends to push prices UP in this sector
// BEARISH = this event tends to push prices DOWN in this sector
// confidence = how reliably does this event affect this sector (0 to 1)
// lag = how long before the market typically reacts

export type ImpactDirection = 'bullish' | 'bearish' | 'neutral'
export type Severity = 'low' | 'medium' | 'high' | 'critical'
export type TimeLag = 'immediate' | '1-3 days' | '1-2 weeks' | '2-4 weeks' | '1-3 months'

export interface SectorImpact {
  sectorId: string          // matches id in sectors.config.ts
  direction: ImpactDirection
  confidence: number        // 0.0 to 1.0
  lag: TimeLag
  reason: string            // plain English explanation of WHY
}

export interface RegionalAmplifier {
  region: string            // e.g. 'middle_east', 'europe', 'us'
  multiplier: number        // 1.0 = normal impact, 1.5 = 50% stronger, 0.7 = weaker
  reason: string
}

export interface EventDefinition {
  id: string                // unique event type id
  label: string             // human-readable name
  description: string       // plain English explanation
  severity: Severity        // default severity level
  directImpacts: SectorImpact[]
  regionalAmplifiers: RegionalAmplifier[]
  keywords: string[]        // words in headlines that suggest this event type
}

// ─────────────────────────────────────────────────────────────
// THE INDUSTRY GRAPH
// 12 macro event types, each with full sector impact mapping
// ─────────────────────────────────────────────────────────────

export const INDUSTRY_GRAPH: Record<string, EventDefinition> = {

  // ── EVENT 1 ───────────────────────────────────────────────
  shipping_disruption: {
    id: 'shipping_disruption',
    label: 'Shipping Disruption',
    description: 'A major shipping route is blocked or made unsafe — e.g. Red Sea attacks, Suez Canal closure, port strike',
    severity: 'high',
    keywords: [
      'red sea', 'suez', 'shipping lane', 'port strike', 'container ship',
      'freight rates', 'houthi', 'shipping disruption', 'canal blocked',
    ],
    directImpacts: [
      {
        sectorId: 'shipping',
        direction: 'bearish',
        confidence: 0.90,
        lag: 'immediate',
        reason: 'Shipping companies face higher costs from rerouting and lower cargo volumes when routes are disrupted',
      },
      {
        sectorId: 'consumer',
        direction: 'bearish',
        confidence: 0.75,
        lag: '2-4 weeks',
        reason: 'Retailers dependent on imported goods face stock shortages and higher procurement costs',
      },
      {
        sectorId: 'manufacturing',
        direction: 'bearish',
        confidence: 0.70,
        lag: '2-4 weeks',
        reason: 'Manufacturers relying on imported components face supply delays and production slowdowns',
      },
      {
        sectorId: 'food_agriculture',
        direction: 'bearish',
        confidence: 0.78,
        lag: '1-2 weeks',
        reason: 'Food importers face delays in grain and commodity shipments, pushing up local prices',
      },
      {
        sectorId: 'energy',
        direction: 'bullish',
        confidence: 0.65,
        lag: 'immediate',
        reason: 'Oil tanker rerouting increases demand for tanker capacity and pushes up energy transport costs',
      },
      {
        sectorId: 'defense',
        direction: 'bullish',
        confidence: 0.60,
        lag: '1-3 days',
        reason: 'Military escorts and naval deployments increase government defense spending',
      },
    ],
    regionalAmplifiers: [
      { region: 'middle_east', multiplier: 1.5, reason: 'Region is at the center of Red Sea and Suez trade routes' },
      { region: 'europe',      multiplier: 1.3, reason: 'European economies heavily dependent on Suez for Asian imports' },
      { region: 'asia',        multiplier: 1.2, reason: 'Asian exporters rely on these routes to reach European markets' },
      { region: 'us',          multiplier: 0.8, reason: 'US less dependent on Suez than Europe for trade' },
    ],
  },

  // ── EVENT 2 ───────────────────────────────────────────────
  oil_price_spike: {
    id: 'oil_price_spike',
    label: 'Oil Price Spike',
    description: 'Oil prices rise sharply due to supply cuts, conflict, or demand surge',
    severity: 'high',
    keywords: [
      'oil price', 'crude oil', 'brent', 'wti', 'opec', 'oil spike',
      'energy prices', 'oil supply cut', 'barrel price',
    ],
    directImpacts: [
      {
        sectorId: 'energy',
        direction: 'bullish',
        confidence: 0.95,
        lag: 'immediate',
        reason: 'Energy companies earn more revenue when oil prices are high',
      },
      {
        sectorId: 'shipping',
        direction: 'bearish',
        confidence: 0.85,
        lag: 'immediate',
        reason: 'Fuel is the largest cost for shipping companies — oil spikes directly compress margins',
      },
      {
        sectorId: 'manufacturing',
        direction: 'bearish',
        confidence: 0.72,
        lag: '1-2 weeks',
        reason: 'Higher energy costs increase manufacturing expenses and reduce profit margins',
      },
      {
        sectorId: 'consumer',
        direction: 'bearish',
        confidence: 0.68,
        lag: '1-2 weeks',
        reason: 'Higher fuel costs raise transport and production costs, pushing up retail prices',
      },
      {
        sectorId: 'food_agriculture',
        direction: 'bearish',
        confidence: 0.70,
        lag: '1-2 weeks',
        reason: 'Fertilizer production and food transport are heavily oil-dependent',
      },
      {
        sectorId: 'resources',
        direction: 'bullish',
        confidence: 0.60,
        lag: '1-2 weeks',
        reason: 'Higher energy prices often accompany broader commodity price increases',
      },
    ],
    regionalAmplifiers: [
      { region: 'emerging_markets', multiplier: 1.5, reason: 'Developing economies spend a higher share of GDP on energy imports' },
      { region: 'europe',           multiplier: 1.3, reason: 'Europe imports most of its oil and gas' },
      { region: 'middle_east',      multiplier: 0.7, reason: 'Oil-producing nations benefit from price spikes' },
    ],
  },

  // ── EVENT 3 ───────────────────────────────────────────────
  interest_rate_hike: {
    id: 'interest_rate_hike',
    label: 'Interest Rate Hike',
    description: 'Central bank raises interest rates — makes borrowing more expensive',
    severity: 'high',
    keywords: [
      'rate hike', 'interest rate', 'federal reserve', 'fed raises', 'basis points',
      'tightening', 'hawkish', 'rate increase', 'central bank',
    ],
    directImpacts: [
      {
        sectorId: 'finance',
        direction: 'bullish',
        confidence: 0.80,
        lag: 'immediate',
        reason: 'Banks earn more on loans when rates are higher — net interest margin expands',
      },
      {
        sectorId: 'technology',
        direction: 'bearish',
        confidence: 0.78,
        lag: 'immediate',
        reason: 'Growth stocks are valued on future earnings — higher rates reduce the present value of future profits',
      },
      {
        sectorId: 'consumer',
        direction: 'bearish',
        confidence: 0.72,
        lag: '1-2 weeks',
        reason: 'Higher mortgage and credit card rates reduce consumer spending power',
      },
      {
        sectorId: 'resources',
        direction: 'bearish',
        confidence: 0.65,
        lag: '1-2 weeks',
        reason: 'Higher rates strengthen the dollar, which tends to push commodity prices down',
      },
    ],
    regionalAmplifiers: [
      { region: 'us',               multiplier: 1.0, reason: 'Direct Fed policy impact' },
      { region: 'emerging_markets', multiplier: 1.4, reason: 'Capital flows out of emerging markets when US rates rise' },
      { region: 'europe',           multiplier: 0.9, reason: 'ECB may respond differently to Fed hikes' },
    ],
  },

  // ── EVENT 4 ───────────────────────────────────────────────
  interest_rate_cut: {
    id: 'interest_rate_cut',
    label: 'Interest Rate Cut',
    description: 'Central bank lowers interest rates — makes borrowing cheaper',
    severity: 'medium',
    keywords: [
      'rate cut', 'rate reduction', 'fed cuts', 'easing', 'dovish',
      'lower rates', 'stimulus', 'accommodative',
    ],
    directImpacts: [
      {
        sectorId: 'technology',
        direction: 'bullish',
        confidence: 0.80,
        lag: 'immediate',
        reason: 'Lower rates increase the present value of future tech earnings — growth stocks rally',
      },
      {
        sectorId: 'consumer',
        direction: 'bullish',
        confidence: 0.72,
        lag: '1-2 weeks',
        reason: 'Cheaper credit increases consumer borrowing and spending',
      },
      {
        sectorId: 'finance',
        direction: 'bearish',
        confidence: 0.75,
        lag: 'immediate',
        reason: 'Banks earn less on loans when rates fall — net interest margin compresses',
      },
      {
        sectorId: 'resources',
        direction: 'bullish',
        confidence: 0.62,
        lag: '1-2 weeks',
        reason: 'Rate cuts weaken the dollar, which tends to push commodity prices up',
      },
    ],
    regionalAmplifiers: [
      { region: 'us',               multiplier: 1.0, reason: 'Direct Fed policy impact' },
      { region: 'emerging_markets', multiplier: 1.3, reason: 'Capital flows into emerging markets when US rates fall' },
    ],
  },

  // ── EVENT 5 ───────────────────────────────────────────────
  geopolitical_conflict: {
    id: 'geopolitical_conflict',
    label: 'Geopolitical Conflict',
    description: 'Armed conflict, war, or military escalation in a significant region',
    severity: 'critical',
    keywords: [
      'war', 'conflict', 'military', 'invasion', 'attack', 'troops',
      'missile', 'airstrike', 'escalation', 'sanctions', 'nato',
    ],
    directImpacts: [
      {
        sectorId: 'defense',
        direction: 'bullish',
        confidence: 0.92,
        lag: 'immediate',
        reason: 'Wars directly increase government defense spending and weapons procurement',
      },
      {
        sectorId: 'energy',
        direction: 'bullish',
        confidence: 0.80,
        lag: 'immediate',
        reason: 'Conflicts in or near energy-producing regions create supply uncertainty and push oil prices up',
      },
      {
        sectorId: 'shipping',
        direction: 'bearish',
        confidence: 0.78,
        lag: '1-3 days',
        reason: 'Conflicts disrupt trade routes and increase insurance costs for cargo ships',
      },
      {
        sectorId: 'food_agriculture',
        direction: 'bearish',
        confidence: 0.72,
        lag: '1-2 weeks',
        reason: 'Conflicts disrupt food production and distribution in affected regions',
      },
      {
        sectorId: 'technology',
        direction: 'bearish',
        confidence: 0.60,
        lag: '1-3 days',
        reason: 'Geopolitical uncertainty causes broad market risk-off selling',
      },
      {
        sectorId: 'resources',
        direction: 'bullish',
        confidence: 0.65,
        lag: '1-3 days',
        reason: 'Gold and safe-haven commodities rise during geopolitical uncertainty',
      },
    ],
    regionalAmplifiers: [
      { region: 'middle_east', multiplier: 1.6, reason: 'Middle East conflicts have outsized impact on global oil supply' },
      { region: 'europe',      multiplier: 1.4, reason: 'European conflicts affect NATO budgets and energy supply' },
      { region: 'asia',        multiplier: 1.3, reason: 'Asian conflicts affect semiconductor and manufacturing supply chains' },
    ],
  },

  // ── EVENT 6 ───────────────────────────────────────────────
  semiconductor_shortage: {
    id: 'semiconductor_shortage',
    label: 'Semiconductor Shortage',
    description: 'Global chip supply is constrained — affects all electronics manufacturing',
    severity: 'high',
    keywords: [
      'chip shortage', 'semiconductor', 'wafer', 'tsmc', 'chip supply',
      'taiwan', 'foundry', 'microchip', 'chip production',
    ],
    directImpacts: [
      {
        sectorId: 'technology',
        direction: 'bearish',
        confidence: 0.85,
        lag: '2-4 weeks',
        reason: 'Tech companies cannot build products without chips — shortages delay launches and reduce revenue',
      },
      {
        sectorId: 'manufacturing',
        direction: 'bearish',
        confidence: 0.80,
        lag: '1-3 months',
        reason: 'Automotive and industrial manufacturers embed chips in nearly every product',
      },
      {
        sectorId: 'consumer',
        direction: 'bearish',
        confidence: 0.70,
        lag: '2-4 weeks',
        reason: 'Consumer electronics shortages and higher prices reduce retail volumes',
      },
      {
        sectorId: 'resources',
        direction: 'bullish',
        confidence: 0.65,
        lag: '1-2 weeks',
        reason: 'Chip shortages drive up demand for rare earth materials used in semiconductors',
      },
    ],
    regionalAmplifiers: [
      { region: 'asia',   multiplier: 1.8, reason: '90% of advanced chips are made in Taiwan and South Korea' },
      { region: 'us',     multiplier: 1.2, reason: 'US tech companies are the largest chip consumers' },
      { region: 'europe', multiplier: 1.1, reason: 'European auto manufacturers are heavily chip-dependent' },
    ],
  },

  // ── EVENT 7 ───────────────────────────────────────────────
  trade_war: {
    id: 'trade_war',
    label: 'Trade War / Tariffs',
    description: 'Countries impose tariffs or trade restrictions on each other',
    severity: 'high',
    keywords: [
      'tariff', 'trade war', 'import duty', 'trade restriction',
      'sanctions', 'export ban', 'trade deal', 'protectionism',
    ],
    directImpacts: [
      {
        sectorId: 'manufacturing',
        direction: 'bearish',
        confidence: 0.85,
        lag: '1-2 weeks',
        reason: 'Tariffs on materials raise production costs and tariffs on exports reduce market access',
      },
      {
        sectorId: 'consumer',
        direction: 'bearish',
        confidence: 0.78,
        lag: '2-4 weeks',
        reason: 'Import tariffs raise prices of consumer goods, reducing spending power',
      },
      {
        sectorId: 'technology',
        direction: 'bearish',
        confidence: 0.72,
        lag: '1-2 weeks',
        reason: 'Tech supply chains span many countries — tariffs increase hardware costs',
      },
      {
        sectorId: 'food_agriculture',
        direction: 'bearish',
        confidence: 0.70,
        lag: '2-4 weeks',
        reason: 'Agricultural exports are frequently targeted in trade disputes',
      },
      {
        sectorId: 'resources',
        direction: 'bearish',
        confidence: 0.65,
        lag: '1-2 weeks',
        reason: 'Metal and material tariffs reduce demand from manufacturing sectors',
      },
    ],
    regionalAmplifiers: [
      { region: 'asia', multiplier: 1.5, reason: 'Asia-US trade routes carry the highest tariff dispute volume' },
      { region: 'us',   multiplier: 1.2, reason: 'US companies with global supply chains are most exposed' },
    ],
  },

  // ── EVENT 8 ───────────────────────────────────────────────
  pandemic_outbreak: {
    id: 'pandemic_outbreak',
    label: 'Pandemic / Disease Outbreak',
    description: 'A disease outbreak that disrupts economic activity or triggers lockdowns',
    severity: 'critical',
    keywords: [
      'pandemic', 'epidemic', 'virus', 'lockdown', 'quarantine',
      'outbreak', 'disease', 'health emergency', 'who alert',
    ],
    directImpacts: [
      {
        sectorId: 'healthcare',
        direction: 'bullish',
        confidence: 0.90,
        lag: 'immediate',
        reason: 'Demand for medicines, vaccines, and medical equipment surges during outbreaks',
      },
      {
        sectorId: 'shipping',
        direction: 'bearish',
        confidence: 0.82,
        lag: '1-2 weeks',
        reason: 'Lockdowns reduce manufacturing output and therefore cargo volumes',
      },
      {
        sectorId: 'consumer',
        direction: 'bearish',
        confidence: 0.80,
        lag: '1-2 weeks',
        reason: 'Lockdowns close physical retail and reduce consumer spending',
      },
      {
        sectorId: 'manufacturing',
        direction: 'bearish',
        confidence: 0.85,
        lag: '1-2 weeks',
        reason: 'Factory closures and workforce disruptions halt production',
      },
      {
        sectorId: 'technology',
        direction: 'bullish',
        confidence: 0.70,
        lag: '1-2 weeks',
        reason: 'Remote work tools and e-commerce platforms see demand surge during lockdowns',
      },
    ],
    regionalAmplifiers: [
      { region: 'asia',   multiplier: 1.5, reason: 'Asia is often the origin point and most affected early' },
      { region: 'global', multiplier: 1.3, reason: 'Pandemics have global supply chain effects' },
    ],
  },

  // ── EVENT 9 ───────────────────────────────────────────────
  natural_disaster: {
    id: 'natural_disaster',
    label: 'Natural Disaster',
    description: 'Major earthquake, flood, hurricane, or other natural event in a key economic region',
    severity: 'high',
    keywords: [
      'earthquake', 'flood', 'hurricane', 'typhoon', 'tsunami',
      'wildfire', 'disaster', 'natural disaster', 'storm damage',
    ],
    directImpacts: [
      {
        sectorId: 'manufacturing',
        direction: 'bearish',
        confidence: 0.85,
        lag: 'immediate',
        reason: 'Factory and infrastructure damage directly halts manufacturing output',
      },
      {
        sectorId: 'energy',
        direction: 'bullish',
        confidence: 0.70,
        lag: 'immediate',
        reason: 'Infrastructure damage disrupts energy supply and pushes up prices',
      },
      {
        sectorId: 'resources',
        direction: 'bearish',
        confidence: 0.65,
        lag: '1-3 days',
        reason: 'Mining operations and extraction facilities are damaged or shut down',
      },
      {
        sectorId: 'water_environment',
        direction: 'bullish',
        confidence: 0.72,
        lag: '1-2 weeks',
        reason: 'Disaster recovery requires significant water infrastructure rebuild',
      },
    ],
    regionalAmplifiers: [
      { region: 'asia',   multiplier: 1.6, reason: 'Asia hosts critical semiconductor and manufacturing hubs' },
      { region: 'us',     multiplier: 1.2, reason: 'US Gulf Coast hurricanes affect energy infrastructure' },
      { region: 'global', multiplier: 1.0, reason: 'Baseline global supply chain impact' },
    ],
  },

  // ── EVENT 10 ──────────────────────────────────────────────
  food_shortage: {
    id: 'food_shortage',
    label: 'Food Shortage / Crop Failure',
    description: 'Major crop failure, food supply disruption, or fertilizer shortage',
    severity: 'high',
    keywords: [
      'crop failure', 'food shortage', 'grain', 'wheat', 'drought',
      'famine', 'food crisis', 'fertilizer shortage', 'harvest',
    ],
    directImpacts: [
      {
        sectorId: 'food_agriculture',
        direction: 'bullish',
        confidence: 0.85,
        lag: 'immediate',
        reason: 'Food producers benefit from higher commodity prices when supply is constrained',
      },
      {
        sectorId: 'consumer',
        direction: 'bearish',
        confidence: 0.80,
        lag: '2-4 weeks',
        reason: 'Higher food prices reduce discretionary consumer spending power',
      },
      {
        sectorId: 'resources',
        direction: 'bullish',
        confidence: 0.65,
        lag: '1-2 weeks',
        reason: 'Fertilizer and potash prices rise during agricultural shortages',
      },
      {
        sectorId: 'shipping',
        direction: 'bullish',
        confidence: 0.60,
        lag: '1-2 weeks',
        reason: 'Food import demand increases shipping volumes for affected regions',
      },
    ],
    regionalAmplifiers: [
      { region: 'middle_east',      multiplier: 1.6, reason: 'MENA region imports up to 90% of its food supply' },
      { region: 'africa',           multiplier: 1.5, reason: 'Sub-Saharan Africa is highly vulnerable to food price shocks' },
      { region: 'emerging_markets', multiplier: 1.4, reason: 'Developing nations spend larger portions of income on food' },
    ],
  },

  // ── EVENT 11 ──────────────────────────────────────────────
  defense_budget_increase: {
    id: 'defense_budget_increase',
    label: 'Defense Budget Increase',
    description: 'Government or alliance announces significant increase in military spending',
    severity: 'medium',
    keywords: [
      'defense budget', 'military spending', 'nato', 'defense contract',
      'arms', 'military aid', 'defense gdp', 'rearmament',
    ],
    directImpacts: [
      {
        sectorId: 'defense',
        direction: 'bullish',
        confidence: 0.95,
        lag: 'immediate',
        reason: 'Defense companies directly receive the increased government contracts',
      },
      {
        sectorId: 'technology',
        direction: 'bullish',
        confidence: 0.65,
        lag: '1-3 months',
        reason: 'Cyber defense, surveillance, and military AI spending benefits tech companies',
      },
      {
        sectorId: 'manufacturing',
        direction: 'bullish',
        confidence: 0.60,
        lag: '1-3 months',
        reason: 'Military equipment manufacturing creates industrial demand',
      },
    ],
    regionalAmplifiers: [
      { region: 'europe', multiplier: 1.5, reason: 'European NATO members increasing budgets toward 2-3% GDP targets' },
      { region: 'us',     multiplier: 1.2, reason: 'US defense budget is the largest in the world' },
    ],
  },

  // ── EVENT 12 ──────────────────────────────────────────────
  currency_crisis: {
    id: 'currency_crisis',
    label: 'Currency Crisis',
    description: 'A national currency collapses or devalues sharply',
    severity: 'high',
    keywords: [
      'currency collapse', 'devaluation', 'exchange rate', 'currency crisis',
      'forex', 'inflation spiral', 'hyperinflation', 'dollar shortage',
    ],
    directImpacts: [
      {
        sectorId: 'finance',
        direction: 'bearish',
        confidence: 0.85,
        lag: 'immediate',
        reason: 'Banks in affected countries face asset devaluation and deposit flight',
      },
      {
        sectorId: 'consumer',
        direction: 'bearish',
        confidence: 0.80,
        lag: 'immediate',
        reason: 'Currency collapse makes imports extremely expensive, collapsing consumer purchasing power',
      },
      {
        sectorId: 'resources',
        direction: 'bullish',
        confidence: 0.72,
        lag: 'immediate',
        reason: 'Commodities priced in USD become safe-haven assets when local currencies fail',
      },
      {
        sectorId: 'food_agriculture',
        direction: 'bearish',
        confidence: 0.75,
        lag: '1-2 weeks',
        reason: 'Import-dependent nations cannot afford food imports when their currency collapses',
      },
    ],
    regionalAmplifiers: [
      { region: 'emerging_markets', multiplier: 1.8, reason: 'Emerging market currencies are most vulnerable to collapse' },
      { region: 'middle_east',      multiplier: 1.3, reason: 'Regional currencies often tied to oil revenue' },
    ],
  },

}

// ─────────────────────────────────────────────────────────────
// SUPPLY CHAIN LINKS
// Shows which sectors depend on each other.
// Used for second-order reasoning:
// "if shipping is disrupted → what sectors that DEPEND on
// shipping will also be affected?"
// ─────────────────────────────────────────────────────────────

export const SUPPLY_CHAIN_LINKS: Record<string, string[]> = {
  shipping:         ['consumer', 'manufacturing', 'food_agriculture', 'resources'],
  energy:           ['manufacturing', 'shipping', 'food_agriculture'],
  food_agriculture: ['consumer', 'resources'],
  manufacturing:    ['technology', 'consumer', 'defense'],
  resources:        ['manufacturing', 'technology', 'food_agriculture'],
  technology:       ['manufacturing', 'defense'],
  finance:          ['consumer', 'manufacturing', 'technology'],
}

// ─────────────────────────────────────────────────────────────
// HELPER FUNCTIONS
// ─────────────────────────────────────────────────────────────

// Given an event type string from a news article,
// return the full event definition
export function getEventDefinition(eventType: string): EventDefinition | undefined {
  return INDUSTRY_GRAPH[eventType]
}

// Given an event type, return all sectors it directly affects
export function getDirectImpacts(eventType: string): SectorImpact[] {
  return INDUSTRY_GRAPH[eventType]?.directImpacts ?? []
}

// Given a sector, find all sectors that depend on it
// Used to trace second-order effects
// Example: getDownstreamSectors('shipping') returns
// ['consumer', 'manufacturing', 'food_agriculture', 'resources']
export function getDownstreamSectors(sectorId: string): string[] {
  return SUPPLY_CHAIN_LINKS[sectorId] ?? []
}

// Find which event types match a set of keywords from an article
// Returns a list sorted by how many keywords matched
export function matchEventTypes(text: string): string[] {
  const lowerText = text.toLowerCase()
  const matches: Array<{ eventId: string; matchCount: number }> = []

  for (const [eventId, event] of Object.entries(INDUSTRY_GRAPH)) {
    const matchCount = event.keywords.filter(kw =>
      lowerText.includes(kw.toLowerCase())
    ).length

    if (matchCount > 0) {
      matches.push({ eventId, matchCount })
    }
  }

  // Sort by most keyword matches first
  return matches
    .sort((a, b) => b.matchCount - a.matchCount)
    .map(m => m.eventId)
}