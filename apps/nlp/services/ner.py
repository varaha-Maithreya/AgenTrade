# ner.py
# Finds company names in news articles and maps them to stock tickers.
# Uses two methods:
#   1. spaCy NER — AI-based entity detection (finds "Nvidia" as an ORG)
#   2. Direct alias matching — checks our own company name dictionary
# Both together catch more companies than either alone.

import spacy

from geopy.geocoders import Nominatim
from geopy.exc import GeocoderTimedOut, GeocoderServiceError
from functools import lru_cache

print("Loading spaCy model...")
NLP = spacy.load("en_core_web_sm")
print("spaCy loaded successfully.")

# Initialize Geocoder
print("Initializing Geocoder...")
try:
    geolocator = Nominatim(user_agent="agentrade_nlp_service")
except Exception as e:
    print(f"Geocoder initialization failed: {e}")
    geolocator = None

@lru_cache(maxsize=1000)
def get_lat_lon(location_name: str):
    """Cache the coordinates to avoid spamming the free Nominatim API."""
    if not geolocator:
        return None
    try:
        location = geolocator.geocode(location_name, timeout=2)
        if location:
            # We can also get country/city info from raw, but this is a start
            return {
                "name": location.address,
                "lat": location.latitude,
                "lon": location.longitude
            }
    except (GeocoderTimedOut, GeocoderServiceError) as e:
        print(f"Geocoding failed for {location_name}: {e}")
    return None

def extract_locations(title: str, summary: str = "") -> list[dict]:
    """
    Find geopolitical entities (GPE) in the text and return their coordinates.
    Returns unique locations found, prioritized by title and mention order.
    """
    full_text = f"{title} {summary}".strip()
    doc = NLP(full_text)
    
    locations = []
    seen_names = set()
    
    # Prioritize GPEs found in the title
    title_doc = NLP(title)
    gpes = [ent.text.strip() for ent in title_doc.ents if ent.label_ == "GPE"]
    # Then add GPEs from summary
    gpes.extend([ent.text.strip() for ent in doc.ents if ent.label_ == "GPE"])
    
    # Filter and geocode top 5 unique locations
    for loc_name in gpes:
        if len(loc_name) <= 2 or loc_name.lower() in seen_names or loc_name.lower() in COMPANY_ALIASES:
            continue
            
        seen_names.add(loc_name.lower())
        geo_data = get_lat_lon(loc_name)
        if geo_data:
            # Try to extract country from the full address string
            parts = geo_data["name"].split(",")
            country = parts[-1].strip() if parts else None
            
            locations.append({
                "city": loc_name,
                "country": country,
                "lat": geo_data["lat"],
                "lon": geo_data["lon"]
            })
            
        if len(locations) >= 5: # Limit to avoid excessive geocoding latency
            break
    
    return locations

# Every way a company might be written in a news article → ticker
# This covers abbreviations, common names, and full legal names
COMPANY_ALIASES: dict[str, str] = {
    # ── Technology ────────────────────────────────────────────
    "apple": "AAPL", "apple inc": "AAPL",
    "microsoft": "MSFT", "microsoft corporation": "MSFT",
    "nvidia": "NVDA", "nvidia corporation": "NVDA",
    "alphabet": "GOOGL", "google": "GOOGL", "alphabet inc": "GOOGL",
    "meta": "META", "meta platforms": "META", "facebook": "META",
    "amazon": "AMZN", "amazon.com": "AMZN",
    "tesla": "TSLA", "tesla inc": "TSLA",
    "amd": "AMD", "advanced micro devices": "AMD",
    "intel": "INTC", "intel corporation": "INTC",
    "oracle": "ORCL", "oracle corporation": "ORCL",

    # ── Energy ────────────────────────────────────────────────
    "exxon": "XOM", "exxonmobil": "XOM", "exxon mobil": "XOM",
    "chevron": "CVX", "chevron corporation": "CVX",
    "bp": "BP", "bp plc": "BP",
    "shell": "SHEL", "shell plc": "SHEL",
    "totalenergies": "TTE", "total energies": "TTE",
    "slb": "SLB", "schlumberger": "SLB",
    "conocophillips": "COP", "conoco phillips": "COP",
    "eog resources": "EOG",
    "nextera energy": "NEE", "nextera": "NEE",
    "enphase": "ENPH", "enphase energy": "ENPH",

    # ── Healthcare ────────────────────────────────────────────
    "johnson & johnson": "JNJ", "j&j": "JNJ", "johnson and johnson": "JNJ",
    "pfizer": "PFE",
    "unitedhealth": "UNH", "united health": "UNH", "unitedhealth group": "UNH",
    "abbvie": "ABBV",
    "merck": "MRK",
    "eli lilly": "LLY", "lilly": "LLY",
    "thermo fisher": "TMO", "thermofisher": "TMO",
    "abbott": "ABT", "abbott laboratories": "ABT",
    "medtronic": "MDT",
    "bristol-myers squibb": "BMY", "bristol myers squibb": "BMY",

    # ── Defense ───────────────────────────────────────────────
    "lockheed martin": "LMT", "lockheed": "LMT",
    "raytheon": "RTX", "rtx corporation": "RTX",
    "northrop grumman": "NOC", "northrop": "NOC",
    "boeing": "BA",
    "general dynamics": "GD",
    "huntington ingalls": "HII",
    "kratos defense": "KTOS", "kratos": "KTOS",
    "axon enterprise": "AXON", "axon": "AXON",

    # ── Food & Agriculture ────────────────────────────────────
    "archer-daniels-midland": "ADM", "adm": "ADM",
    "bunge": "BG", "bunge global": "BG",
    "deere": "DE", "john deere": "DE",
    "nutrien": "NTR",
    "mosaic": "MOS", "the mosaic company": "MOS",
    "conagra": "CAG", "conagra brands": "CAG",
    "general mills": "GIS",
    "kellanova": "K",
    "campbell soup": "CPB", "campbell": "CPB",
    "j.m. smucker": "SJM", "smucker": "SJM",

    # ── Finance ───────────────────────────────────────────────
    "jpmorgan": "JPM", "jp morgan": "JPM", "jpmorgan chase": "JPM",
    "bank of america": "BAC", "bofa": "BAC",
    "goldman sachs": "GS", "goldman": "GS",
    "morgan stanley": "MS",
    "visa": "V",
    "mastercard": "MA",
    "citigroup": "C", "citi": "C",
    "wells fargo": "WFC",
    "american express": "AXP", "amex": "AXP",
    "berkshire hathaway": "BRK-B", "berkshire": "BRK-B",

    # ── Shipping ──────────────────────────────────────────────
    "zim": "ZIM", "zim shipping": "ZIM", "zim integrated": "ZIM",
    "ups": "UPS", "united parcel service": "UPS",
    "fedex": "FDX",
    "star bulk": "SBLK",
    "danaos": "DAC",
    "c.h. robinson": "CHRW", "ch robinson": "CHRW",
    "expeditors": "EXPD",
    "xpo": "XPO", "xpo logistics": "XPO",
    "j.b. hunt": "JBHT", "jb hunt": "JBHT",
    "gxo logistics": "GXO", "gxo": "GXO",

    # ── Manufacturing ─────────────────────────────────────────
    "ge aerospace": "GE", "general electric": "GE",
    "honeywell": "HON",
    "caterpillar": "CAT",
    "3m": "MMM", "3m company": "MMM",
    "emerson electric": "EMR", "emerson": "EMR",
    "rockwell automation": "ROK",
    "parker hannifin": "PH",
    "illinois tool works": "ITW",
    "eaton": "ETN", "eaton corporation": "ETN",
    "dover corporation": "DOV", "dover": "DOV",

    # ── Water & Environment ───────────────────────────────────
    "american water works": "AWK", "american water": "AWK",
    "ecolab": "ECL",
    "xylem": "XYL",
    "pentair": "PNR",
    "essential utilities": "WTRG",

    # ── Resources & Mining ────────────────────────────────────
    "bhp": "BHP", "bhp group": "BHP",
    "rio tinto": "RIO",
    "vale": "VALE",
    "freeport-mcmoran": "FCX", "freeport": "FCX",
    "newmont": "NEM",
    "barrick gold": "GOLD", "barrick": "GOLD",
    "alcoa": "AA",
    "cleveland-cliffs": "CLF",
    "mp materials": "MP",
    "albemarle": "ALB",

    # ── Consumer & Retail ─────────────────────────────────────
    "walmart": "WMT",
    "costco": "COST",
    "target": "TGT",
    "home depot": "HD",
    "nike": "NKE",
    "starbucks": "SBUX",
    "mcdonald's": "MCD", "mcdonalds": "MCD",
    "procter & gamble": "PG", "p&g": "PG",
    "coca-cola": "KO", "coca cola": "KO",
    "pepsico": "PEP", "pepsi": "PEP",
}

VALID_TICKERS = set(COMPANY_ALIASES.values())


def extract_entities(title: str, summary: str = "") -> list[dict]:
    """
    Find company mentions in a news article.

    Returns a list sorted by relevance score (highest first):
    [
        {
            "ticker":          "NVDA",
            "name":            "Nvidia",
            "relevance_score": 0.88,
            "mention_count":   2,
            "in_title":        True
        }
    ]
    """

    full_text = f"{title} {summary}".strip()
    title_lower = title.lower()
    text_lower = full_text.lower()

    found: dict[str, dict] = {}

    # ── Method 1: spaCy NER ──────────────────────────────────
    # spaCy reads the text and labels each word with its type.
    # ORG = organisation, PRODUCT = product name, GPE = place
    doc = NLP(full_text)
    for ent in doc.ents:
        if ent.label_ in ("ORG", "PRODUCT", "GPE"):
            entity_lower = ent.text.lower().strip()
            ticker = COMPANY_ALIASES.get(entity_lower)
            if ticker:
                if ticker not in found:
                    found[ticker] = {
                        "name": ent.text,
                        "mention_count": 0,
                        "in_title": entity_lower in title_lower,
                        "first_position": ent.start_char,
                        "text_length": max(len(full_text), 1),
                    }
                found[ticker]["mention_count"] += 1

    # ── Method 2: Direct string matching ────────────────────
    # Check every alias directly — catches things spaCy misses
    for alias, ticker in COMPANY_ALIASES.items():
        if alias in text_lower:
            if ticker not in found:
                position = text_lower.find(alias)
                count = text_lower.count(alias)
                found[ticker] = {
                    "name": alias.title(),
                    "mention_count": count,
                    "in_title": alias in title_lower,
                    "first_position": position,
                    "text_length": max(len(full_text), 1),
                }
            else:
                # Already found — update if we find a higher count
                count = text_lower.count(alias)
                if count > found[ticker]["mention_count"]:
                    found[ticker]["mention_count"] = count
                if alias in title_lower:
                    found[ticker]["in_title"] = True

    # ── Calculate relevance score ────────────────────────────
    results = []
    for ticker, data in found.items():
        # Earlier position = more relevant (leads the story)
        position_score = 1.0 - (data["first_position"] / data["text_length"])

        # More mentions = more relevant (main focus of article)
        mention_score = min(data["mention_count"] / 5.0, 1.0)

        # Title mention = big relevance boost
        title_bonus = 0.3 if data["in_title"] else 0.0

        relevance = (position_score * 0.50) + (mention_score * 0.35) + title_bonus
        relevance = round(min(relevance, 1.0), 4)

        results.append({
            "ticker": ticker,
            "name": data["name"],
            "relevance_score": relevance,
            "mention_count": data["mention_count"],
            "in_title": data["in_title"],
        })

    results.sort(key=lambda x: x["relevance_score"], reverse=True)
    return results