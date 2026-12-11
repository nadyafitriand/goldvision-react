from pathlib import Path
import re
import pandas as pd


# =========================================
# PATH
# =========================================

BASE_DIR = Path(__file__).resolve().parents[1]

INPUT_FILE = BASE_DIR / "data" / "news_sentiment_raw.csv"

OUTPUT_DIR = BASE_DIR / "data" / "processed"

OUTPUT_FILE = OUTPUT_DIR / "news_for_finbert.csv"
REVIEW_FILE = OUTPUT_DIR / "news_manual_review.csv"
EXCLUDED_FILE = OUTPUT_DIR / "news_not_selected.csv"


# =========================================
# KEYWORD PATTERNS
# =========================================

GOLD_PATTERNS = {
    "gold": r"\bgold\b",
    "bullion": r"\bbullion\b",
    "precious_metals": r"\bprecious metals?\b",
    "xauusd": r"\bxau\s*/?\s*usd\b",
}

FED_PATTERNS = {
    "federal_reserve": r"\bfederal reserve\b",
    "fomc": r"\bfomc\b",
    "fed_officials": r"\bfed officials?\b",
    "fed_policy": r"\bfed(?:eral)? policy\b",
    "fed_rate": r"\bfed(?:eral)? (?:funds )?rates?\b",
    "fed_chair": r"\bfed chair\b",
    "powell": r"\bjerome powell\b|\bpowell\b",
}

MACRO_PATTERNS = {
    "cpi": r"\bcpi\b|\bconsumer price index\b",
    "pce": r"\bpce\b|\bpersonal consumption expenditures\b",
    "nfp": r"\bnfp\b|\bnon[- ]farm payrolls?\b",
    "employment": r"\bunemployment\b|\bjobless claims\b|\bjobs report\b|\bemployers added\b",
    "inflation": r"\binflation\b",
    "gdp": r"\bgdp\b|\bgross domestic product\b",
}

US_CONTEXT_PATTERNS = {
    "us": r"(?<![A-Za-z])u\.s\.(?![A-Za-z])|\bus\b|\bunited states\b|\bamerican economy\b",
    "new_york_fed": r"\bnew york fed\b",
    "washington": r"\bwashington\b",
}

USD_PATTERNS = {
    "us_treasury": r"\bu\.s\. treasur(?:y|ies)\b|\bus treasur(?:y|ies)\b",
    "dollar_index": r"\bdollar index\b|\bdxy\b",
    "us_dollar": r"\bu\.s\. dollar\b|\bus dollar\b",
    "real_yields": r"\breal yields?\b",
}

YIELD_PATTERNS = {
    "treasury_yields": r"\btreasury yields?\b|\bbond yields?\b",
}


# =========================================
# AMBIGUOUS / REGIONAL CONTENT
# =========================================

LOCAL_GOLD_PATTERNS = [
    r"\bdelhi\b",
    r"\bindia\b",
    r"\bindian\b",
    r"\brupee\b",
    r"\binr\b",
    r"₹",
    r"\bper\s+10\s*g(?:m|rams?)?\b",
]

NON_US_BOND_PATTERNS = [
    r"\buk bond\b",
    r"\bbritish bond\b",
    r"\bfrench bond\b",
    r"\bfrance\b",
    r"\beurozone\b",
    r"\beuro bounces?\b",
    r"\bgerman bond\b",
    r"\bchina bond\b",
    r"\bjapan bond\b",
]


# =========================================
# MATCH FUNCTION
# =========================================

def matches(text, patterns):

    text = str(text or "").lower()

    return [
        label
        for label, pattern in patterns.items()
        if re.search(pattern, text, re.IGNORECASE)
    ]


def contains_any(text, patterns):

    return any(
        re.search(pattern, str(text or ""), re.IGNORECASE)
        for pattern in patterns
    )


def classify(row):

    title = str(row["title"] or "")
    description = str(row["description"] or "")

    title_lower = title.lower()

    # Matching dilakukan terpisah agar deskripsi
    # tidak otomatis membuat berita terpilih.

    gold = matches(title, GOLD_PATTERNS)
    fed = matches(title, FED_PATTERNS)
    macro = matches(title, MACRO_PATTERNS)
    us_context = matches(title, US_CONTEXT_PATTERNS)
    usd = matches(title, USD_PATTERNS)
    yields = matches(title, YIELD_PATTERNS)

    reasons = []
    review_reasons = []

    local_gold = contains_any(
        title_lower,
        LOCAL_GOLD_PATTERNS
    )

    non_us_bond = contains_any(
        title_lower,
        NON_US_BOND_PATTERNS
    )

    # -------------------------------------
    # 1. DIRECT GOLD NEWS
    # -------------------------------------

    if gold:

        if local_gold:

            review_reasons.append(
                "local_gold_market_needs_review"
            )

        else:

            reasons.append(
                "direct_gold_market"
            )

    # -------------------------------------
    # 2. US MONETARY POLICY
    # -------------------------------------

    if fed:

        reasons.append(
            "us_monetary_policy"
        )

    # -------------------------------------
    # 3. US MACRO INDICATORS
    # -------------------------------------

    if macro and (us_context or fed):

        reasons.append(
            "us_macro_indicator"
        )

    elif macro:

        review_reasons.append(
            "macro_indicator_without_clear_us_context"
        )

    # -------------------------------------
    # 4. US TREASURY / USD
    # -------------------------------------

    if usd and not non_us_bond:

        reasons.append(
            "us_treasury_or_usd"
        )

    elif yields and not non_us_bond:

        if us_context or fed:

            reasons.append(
                "us_yield_context"
            )

        else:

            review_reasons.append(
                "yield_country_not_confirmed"
            )

    # -------------------------------------
    # 5. DESCRIPTION-ONLY MATCH
    # -------------------------------------

    description_matches = (
        matches(description, GOLD_PATTERNS)
        + matches(description, FED_PATTERNS)
        + matches(description, MACRO_PATTERNS)
        + matches(description, USD_PATTERNS)
    )

    if description_matches and not reasons:

        review_reasons.append(
            "relevance_found_only_in_description"
        )

    # -------------------------------------
    # 6. NON-US BOND NEWS
    # -------------------------------------

    if non_us_bond and not gold and not fed:

        reasons = [
            reason for reason in reasons
            if reason != "us_yield_context"
        ]

        review_reasons.append(
            "non_us_bond_market"
        )

    # -------------------------------------
    # FINAL DECISION
    # -------------------------------------

    if reasons:

        status = "selected"

    elif review_reasons:

        status = "manual_review"

    else:

        status = "not_selected"

    return {
        "selection_status": status,
        "selection_reason": " | ".join(sorted(set(reasons))),
        "review_reason": " | ".join(sorted(set(review_reasons))),
    }


# =========================================
# MAIN
# =========================================

def main():

    if not INPUT_FILE.exists():

        raise FileNotFoundError(
            f"Dataset tidak ditemukan: {INPUT_FILE}"
        )

    print("Membaca berita...")

    df = pd.read_csv(INPUT_FILE)

    required = [
        "date",
        "published_at",
        "title",
        "description",
    ]

    missing = [
        col for col in required
        if col not in df.columns
    ]

    if missing:

        raise ValueError(
            f"Kolom tidak ditemukan: {missing}"
        )

    df["event_time"] = pd.to_datetime(
        df["published_at"],
        errors="coerce",
        utc=True
    )

    fallback = pd.to_datetime(
        df["date"],
        errors="coerce",
        utc=True
    )

    df["event_time"] = df["event_time"].fillna(
        fallback
    )

    df["title"] = (
        df["title"]
        .fillna("")
        .astype(str)
        .str.strip()
    )

    df["description"] = (
        df["description"]
        .fillna("")
        .astype(str)
        .str.strip()
    )

    print("Menilai relevansi berita...")

    classifications = df.apply(
        classify,
        axis=1
    )

    classification_df = pd.DataFrame(
        classifications.tolist(),
        index=df.index
    )

    df = pd.concat(
        [df, classification_df],
        axis=1
    )

    df["model_text"] = (
        df["title"] + ". " + df["description"]
    ).str.replace(r"\s+", " ", regex=True).str.strip()


    # -------------------------------------
    # DEDUPLICATION
    # -------------------------------------

    df = df.sort_values(
        "event_time",
        ascending=False
    )

    url = df["url"].fillna("").astype(str).str.strip().str.lower()
    title_key = df["title"].str.lower()

    df["_dedup"] = url

    no_url = df["_dedup"] == ""

    df.loc[no_url, "_dedup"] = (
        title_key[no_url]
        + "_"
        + df.loc[no_url, "event_time"].dt.strftime("%Y-%m-%d")
    )

    duplicates = df.duplicated("_dedup", keep="first")

    df.loc[duplicates, "selection_status"] = "not_selected"
    df.loc[duplicates, "review_reason"] = "duplicate_article"


    # -------------------------------------
    # OUTPUT GROUPS
    # -------------------------------------

    selected = df[
        df["selection_status"] == "selected"
    ].copy()

    review = df[
        df["selection_status"] == "manual_review"
    ].copy()

    excluded = df[
        df["selection_status"] == "not_selected"
    ].copy()

    OUTPUT_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    for data in [selected, review, excluded]:

        data.drop(
            columns=["_dedup"],
            errors="ignore"
        ).to_csv(
            {
                "selected": OUTPUT_FILE,
                "manual_review": REVIEW_FILE,
                "not_selected": EXCLUDED_FILE,
            }[data["selection_status"].iloc[0]]
            if not data.empty else OUTPUT_DIR / "empty.csv",
            index=False,
            encoding="utf-8-sig"
        )

    # Pastikan file selalu dibuat walau kelompok kosong.
    if selected.empty:
        selected.to_csv(OUTPUT_FILE, index=False)

    if review.empty:
        review.to_csv(REVIEW_FILE, index=False)

    if excluded.empty:
        excluded.to_csv(EXCLUDED_FILE, index=False)


    # -------------------------------------
    # REPORT
    # -------------------------------------

    print("\n========== FILTER V2 ==========")

    print("Total:", len(df))
    print("Selected:", len(selected))
    print("Manual review:", len(review))
    print("Not selected:", len(excluded))

    if not selected.empty:

        print("\nSelected reasons:")

        print(
            selected["selection_reason"]
            .str.split(" | ", regex=False)
            .explode()
            .value_counts()
            .to_string()
        )

        print("\nSelected topics:")

        print(
            selected["topic"]
            .value_counts(dropna=False)
            .to_string()
        )

    print("\nFiles:")

    print(OUTPUT_FILE)
    print(REVIEW_FILE)
    print(EXCLUDED_FILE)


if __name__ == "__main__":
    main()