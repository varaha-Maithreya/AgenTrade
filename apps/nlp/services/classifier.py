# classifier.py
# Classifies what TYPE of financial event a news article describes.
# Uses simple keyword matching — fast, free, no AI needed.
# Returns "unknown" if not confident so NestJS can call Claude instead.
# Event type strings match keys in our industry-graph.ts file exactly.

EVENT_KEYWORDS: dict[str, list[str]] = {
    "shipping_disruption": [
        "red sea", "suez", "suez canal", "shipping lane", "port strike",
        "container ship", "freight rates", "houthi", "shipping disruption",
        "canal blocked", "maritime attack", "cargo ship", "tanker attack",
    ],
    "oil_price_spike": [
        "oil price", "crude oil", "brent crude", "wti crude", "opec",
        "oil spike", "oil supply cut", "barrel price", "oil rally",
        "oil production cut",
    ],
    "interest_rate_hike": [
        "rate hike", "raises rates", "interest rate increase",
        "federal reserve raises", "fed hikes", "basis points increase",
        "tightening monetary", "hawkish fed", "rate increase",
    ],
    "interest_rate_cut": [
        "rate cut", "cuts rates", "interest rate reduction",
        "federal reserve cuts", "fed cuts", "easing monetary",
        "dovish fed", "rate reduction", "lower rates",
    ],
    "geopolitical_conflict": [
        "war", "armed conflict", "military invasion", "troops deployed",
        "airstrike", "missile attack", "military escalation",
        "nato response", "sanctions imposed", "military operation",
    ],
    "semiconductor_shortage": [
        "chip shortage", "semiconductor shortage", "wafer shortage",
        "tsmc", "chip supply", "taiwan strait", "chip production halt",
        "microchip shortage",
    ],
    "trade_war": [
        "tariff", "trade war", "import duty", "trade restriction",
        "export ban", "trade sanction", "protectionist", "trade barrier",
        "customs duty", "import tax",
    ],
    "pandemic_outbreak": [
        "pandemic", "epidemic", "virus outbreak", "lockdown", "quarantine",
        "health emergency", "who alert", "disease spread", "contagion",
    ],
    "natural_disaster": [
        "earthquake", "flood", "hurricane", "typhoon", "tsunami",
        "wildfire", "natural disaster", "storm damage", "cyclone",
    ],
    "food_shortage": [
        "crop failure", "food shortage", "grain shortage", "wheat shortage",
        "drought", "famine", "food crisis", "fertilizer shortage",
        "harvest failure", "food inflation",
    ],
    "defense_budget_increase": [
        "defense budget", "military spending increase", "nato spending",
        "defense contract", "arms procurement", "rearmament",
        "military aid package", "defense gdp",
    ],
    "currency_crisis": [
        "currency collapse", "currency devaluation", "exchange rate crash",
        "hyperinflation", "dollar shortage", "currency crisis",
        "forex crisis",
    ],
    "earnings_beat": [
        "earnings beat", "profit beat", "revenue beat", "beat estimates",
        "beat expectations", "exceeded forecast", "strong earnings",
        "record profit", "earnings surprise", "beats all", "record earnings",
        "beats estimates", "beats expectations", "reported record",
    ],
    "earnings_miss": [
        "earnings miss", "missed estimates", "missed expectations",
        "below forecast", "profit warning", "revenue miss",
        "disappointing earnings", "guidance cut",
    ],
    "merger_acquisition": [
        "merger", "acquisition", "takeover", "buyout", "acquires",
        "to acquire", "agreed to buy", "bid for", "purchase agreement",
    ],
    "regulatory_action": [
        "fda approval", "fda rejection", "antitrust", "regulatory fine",
        "sec investigation", "doj lawsuit", "regulatory approval",
        "compliance violation",
    ],
    "product_launch": [
        "launches", "unveils", "new product", "announces",
        "product launch", "new model", "debut",
    ],
    "layoffs": [
        "layoffs", "job cuts", "redundancies", "workforce reduction",
        "restructuring", "headcount reduction", "employees laid off",
    ],
}


def classify_event(title: str, summary: str = "") -> dict:
    """
    Classify the financial event type of a news article.

    Returns:
    {
        "event_type":       "earnings_beat" | "shipping_disruption" | ... | "unknown"
        "confidence":       0.0 to 1.0
        "matched_keywords": ["beat estimates", "record profit"]
    }
    """

    full_text = f"{title} {summary}".lower().strip()

    best_match = None
    best_count = 0
    best_keywords: list[str] = []

    for event_type, keywords in EVENT_KEYWORDS.items():
        matched = [kw for kw in keywords if kw in full_text]
        if len(matched) > best_count:
            best_count = len(matched)
            best_match = event_type
            best_keywords = matched

    if best_count == 0 or best_match is None:
        return {
            "event_type": "unknown",
            "confidence": 0.0,
            "matched_keywords": [],
        }

    # 1 keyword = 50% confidence, 2 = 70%, 3+ = 90%
    if best_count == 1:
        confidence = 0.50
    elif best_count == 2:
        confidence = 0.70
    else:
        confidence = 0.90

    return {
        "event_type": best_match,
        "confidence": confidence,
        "matched_keywords": best_keywords,
    }