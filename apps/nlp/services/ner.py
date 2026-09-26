# ner.py
# Finds company names in news articles and maps them to stock tickers.
# Uses two methods:
#   1. spaCy NER — AI-based entity detection (finds "Nvidia" as an ORG)
#   2. Direct alias matching — checks our own company name dictionary
# Both together catch more companies than either alone.

import spacy
import ahocorasick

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

# Common location coordinates to avoid external API rate limits (Nominatim is 1 req/sec)
LOCATION_CACHE: dict[str, dict] = {
    "usa": {"name": "USA", "lat": 38.89, "lon": -77.03, "country": "USA"},
    "us": {"name": "USA", "lat": 38.89, "lon": -77.03, "country": "USA"},
    "united states": {"name": "USA", "lat": 38.89, "lon": -77.03, "country": "USA"},
    "china": {"name": "China", "lat": 39.90, "lon": 116.40, "country": "China"},
    "beijing": {"name": "Beijing, China", "lat": 39.90, "lon": 116.40, "country": "China"},
    "shanghai": {"name": "Shanghai, China", "lat": 31.23, "lon": 121.47, "country": "China"},
    "uk": {"name": "United Kingdom", "lat": 51.50, "lon": -0.12, "country": "UK"},
    "london": {"name": "London, UK", "lat": 51.50, "lon": -0.12, "country": "UK"},
    "japan": {"name": "Japan", "lat": 35.67, "lon": 139.65, "country": "Japan"},
    "tokyo": {"name": "Tokyo, Japan", "lat": 35.67, "lon": 139.65, "country": "Japan"},
    "germany": {"name": "Germany", "lat": 52.52, "lon": 13.40, "country": "Germany"},
    "berlin": {"name": "Berlin, Germany", "lat": 52.52, "lon": 13.40, "country": "Germany"},
    "frankfurt": {"name": "Frankfurt, Germany", "lat": 50.11, "lon": 8.68, "country": "Germany"},
    "france": {"name": "France", "lat": 48.85, "lon": 2.35, "country": "France"},
    "paris": {"name": "Paris, France", "lat": 48.85, "lon": 2.35, "country": "France"},
    "russia": {"name": "Russia", "lat": 55.75, "lon": 37.61, "country": "Russia"},
    "moscow": {"name": "Moscow, Russia", "lat": 55.75, "lon": 37.61, "country": "Russia"},
    "india": {"name": "India", "lat": 28.61, "lon": 77.20, "country": "India"},
    "mumbai": {"name": "Mumbai, India", "lat": 19.07, "lon": 72.87, "country": "India"},
    "taiwan": {"name": "Taiwan", "lat": 25.03, "lon": 121.56, "country": "Taiwan"},
    "taipei": {"name": "Taipei, Taiwan", "lat": 25.03, "lon": 121.56, "country": "Taiwan"},
    "israel": {"name": "Israel", "lat": 31.76, "lon": 35.21, "country": "Israel"},
    "iran": {"name": "Iran", "lat": 35.68, "lon": 51.38, "country": "Iran"},
    "ukraine": {"name": "Ukraine", "lat": 50.45, "lon": 30.52, "country": "Ukraine"},
    "kyiv": {"name": "Kyiv, Ukraine", "lat": 50.45, "lon": 30.52, "country": "Ukraine"},
    "saudi arabia": {"name": "Saudi Arabia", "lat": 24.71, "lon": 46.67, "country": "Saudi Arabia"},
    "riyadh": {"name": "Riyadh, Saudi Arabia", "lat": 24.71, "lon": 46.67, "country": "Saudi Arabia"},
    "uae": {"name": "UAE", "lat": 25.20, "lon": 55.27, "country": "UAE"},
    "dubai": {"name": "Dubai, UAE", "lat": 25.20, "lon": 55.27, "country": "UAE"},
    "singapore": {"name": "Singapore", "lat": 1.35, "lon": 103.81, "country": "Singapore"},
    "south korea": {"name": "South Korea", "lat": 37.56, "lon": 126.97, "country": "South Korea"},
    "seoul": {"name": "Seoul, South Korea", "lat": 37.56, "lon": 126.97, "country": "South Korea"},
    "brazil": {"name": "Brazil", "lat": -23.55, "lon": -46.63, "country": "Brazil"},
    "australia": {"name": "Australia", "lat": -33.86, "lon": 151.20, "country": "Australia"},
    "sydney": {"name": "Sydney, Australia", "lat": -33.86, "lon": 151.20, "country": "Australia"},
    "canada": {"name": "Canada", "lat": 45.42, "lon": -75.69, "country": "Canada"},
    "toronto": {"name": "Toronto, Canada", "lat": 43.65, "lon": -79.38, "country": "Canada"},
    "new york": {"name": "New York, USA", "lat": 40.71, "lon": -74.00, "country": "USA"},
    "washington": {"name": "Washington DC, USA", "lat": 38.90, "lon": -77.03, "country": "USA"},
    "silicon valley": {"name": "California, USA", "lat": 37.38, "lon": -122.08, "country": "USA"},
}

@lru_cache(maxsize=1000)
def get_lat_lon(location_name: str):
    """Cache the coordinates to avoid spamming the free Nominatim API."""
    # Check local cache first
    loc_lower = location_name.lower().strip()
    if loc_lower in LOCATION_CACHE:
        return LOCATION_CACHE[loc_lower]

    if not geolocator:
        return None
    try:
        # Rate limit protection: Nominatim requires 1 request per second
        # The ingestion process is queued, but multiple workers could hit this.
        # However, for a single article, we only geocode a few.
        location = geolocator.geocode(location_name, timeout=3)
        if location:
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

    # ── Extra Technology (seeded) ─────────────────────────────
    "micron": "MU", "micron technology": "MU",
    "snap": "SNAP", "snap inc": "SNAP", "snapchat": "SNAP",
    "ouster": "OUST",
    "broadcom": "AVGO", "avgo": "AVGO",
    "salesforce": "CRM", "salesforce inc": "CRM",
    "servicenow": "NOW",
    "adobe": "ADBE", "adobe inc": "ADBE",
    "qualcomm": "QCOM",

    # ── Extra Energy (seeded) ─────────────────────────────────
    "phillips 66": "PSX", "psx": "PSX",
    "valero": "VLO", "valero energy": "VLO",
    "marathon petroleum": "MPC",
    "occidental": "OXY", "occidental petroleum": "OXY",
    "halliburton": "HAL",

    # ── Extra Healthcare (seeded) ─────────────────────────────
    "amgen": "AMGN",
    "gilead": "GILD", "gilead sciences": "GILD",
    "cvs": "CVS", "cvs health": "CVS",
    "cigna": "CI", "the cigna group": "CI",
    "hca": "HCA", "hca healthcare": "HCA",

    # ── Extra Defense & Aerospace (seeded) ────────────────────
    "joby": "JOBY", "joby aviation": "JOBY",
    "l3harris": "LHX", "l3 harris": "LHX",
    "leidos": "LDOS",
    "caci": "CACI", "caci international": "CACI",
    "saic": "SAIC", "science applications": "SAIC",
    "palantir": "PLTR", "palantir technologies": "PLTR",

    # ── Extra Food & Agriculture (seeded) ─────────────────────
    "tyson": "TSN", "tyson foods": "TSN",
    "hormel": "HRL", "hormel foods": "HRL",
    "mccormick": "MKC",
    "ingredion": "INGR",
    "fmc": "FMC", "fmc corporation": "FMC",

    # ── Extra Finance & Banking (seeded) ──────────────────────
    "blackrock": "BLK",
    "schwab": "SCHW", "charles schwab": "SCHW",
    "progressive": "PGR", "progressive corporation": "PGR",
    "metlife": "MET",
    "capital one": "COF",

    # ── Extra Shipping & Logistics (seeded) ───────────────────
    "matson": "MATX",
    "kirby": "KEX", "kirby corporation": "KEX",
    "hub group": "HUBG",
    "landstar": "LSTR",
    "old dominion": "ODFL", "old dominion freight": "ODFL",

    # ── Extra Manufacturing & Industrials (seeded) ────────────
    "ametek": "AME",
    "fortive": "FTV",
    "ingersoll rand": "IR",
    "roper": "ROP", "roper technologies": "ROP",
    "idex": "IEX", "idex corporation": "IEX",

    # ── Extra Water & Environment (seeded) ────────────────────
    "aris water": "ARIS",
    "consolidated water": "CWCO",
    "gfl environmental": "GFL", "gfl": "GFL",
    "heritage crystal clean": "HCCI",
    "evoqua": "AQUA",

    # ── Extra Resources & Mining (seeded) ─────────────────────
    "mp materials": "MP",
    "southern copper": "SCCO",
    "wheaton precious metals": "WPM", "wheaton": "WPM",
    "alamos gold": "AGI",
    "hecla": "HL", "hecla mining": "HL",
    "coeur mining": "CDE", "coeur": "CDE",

    # ── Extra Consumer & Retail (seeded) ──────────────────────
    "best buy": "BBY",
    "tjx": "TJX", "tj maxx": "TJX", "tjx companies": "TJX",
    "lululemon": "LULU",
    "dollar general": "DG",
    "yum brands": "YUM", "yum": "YUM",
    "estee lauder": "EL", "estée lauder": "EL",
}

VALID_TICKERS = set(COMPANY_ALIASES.values())

# Aliases that are also everyday words (or finance jargon such as "bp" = basis
# points). Plain string matching would turn "ups and downs" into UPS, so these
# only count when spaCy recognises them as an organisation in context.
AMBIGUOUS_ALIASES: frozenset[str] = frozenset({
    "bp", "ups", "snap", "yum", "visa", "vale", "progressive", "ouster",
    "coeur", "wheaton", "kirby", "roper", "matson", "landstar", "fortive",
})


def _is_word_boundary_match(text: str, start: int, end: int) -> bool:
    """True when text[start:end] is not glued to letters/digits on either side."""
    before_ok = start == 0 or not text[start - 1].isalnum()
    after_ok = end >= len(text) or not text[end].isalnum()
    return before_ok and after_ok

ALIAS_AUTOMATON = ahocorasick.Automaton()
for idx, alias in enumerate(COMPANY_ALIASES.keys()):
    ALIAS_AUTOMATON.add_word(alias, alias)
ALIAS_AUTOMATON.make_automaton()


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
    alias_counts = {}
    alias_first_pos = {}

    for end_index, alias in ALIAS_AUTOMATON.iter(text_lower):
        start = end_index - len(alias) + 1
        # Aho-Corasick matches substrings: reject "meta" inside "metal",
        # "ups" inside "startups", "citi" inside "cities", etc.
        if not _is_word_boundary_match(text_lower, start, end_index + 1):
            continue
        if alias in AMBIGUOUS_ALIASES:
            continue
        if alias not in alias_counts:
            alias_counts[alias] = 0
            alias_first_pos[alias] = start
        alias_counts[alias] += 1

    for alias, count in alias_counts.items():
        ticker = COMPANY_ALIASES[alias]
        if ticker not in found:
            found[ticker] = {
                "name": alias.title(),
                "mention_count": count,
                "in_title": alias in title_lower,
                "first_position": alias_first_pos[alias],
                "text_length": max(len(full_text), 1),
            }
        else:
            # Already found — update if we find a higher count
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