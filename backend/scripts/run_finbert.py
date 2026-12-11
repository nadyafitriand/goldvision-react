from pathlib import Path
import os
import sys

import pandas as pd
import torch

from transformers import (
    AutoTokenizer,
    AutoModelForSequenceClassification,
)


# =========================================
# CONFIGURATION
# =========================================

BASE_DIR = Path(__file__).resolve().parents[1]

INPUT_FILE = (
    BASE_DIR
    / "data"
    / "processed"
    / "news_for_finbert.csv"
)

OUTPUT_DIR = BASE_DIR / "data" / "processed"

OUTPUT_FILE = OUTPUT_DIR / "news_finbert_results.csv"

MODEL_NAME = "ProsusAI/finbert"

BATCH_SIZE = 4

MAX_LENGTH = 256

CHECKPOINT_INTERVAL = 100

# Simpan model cache di project baru.
os.environ.setdefault(
    "HF_HOME",
    str(BASE_DIR / "models" / "huggingface_cache")
)


# =========================================
# DEVICE
# =========================================

DEVICE = torch.device("cpu")

torch.set_num_threads(2)


# =========================================
# HELPERS
# =========================================

def normalize_label(label):

    label = str(label).strip().lower()

    if "positive" in label:
        return "positive"

    if "negative" in label:
        return "negative"

    if "neutral" in label:
        return "neutral"

    raise ValueError(
        f"Label FinBERT tidak dikenali: {label}"
    )


def assign_relevance_tier(reason):

    reason = str(reason).lower()

    if "direct_gold_market" in reason:
        return "direct_gold"

    if "us_monetary_policy" in reason:
        return "monetary_policy"

    if "us_macro_indicator" in reason:
        return "macro_indicator"

    if "us_treasury_or_usd" in reason:
        return "usd_treasury"

    if "us_yield_context" in reason:
        return "yield_context"

    return "other"


def create_model_text(row):

    title = str(row.get("title", "")).strip()

    description = str(
        row.get("description", "")
    ).strip()

    # Jika deskripsi kosong, gunakan judul.
    if description:
        return f"{title}. {description}"

    return title


# =========================================
# SAVE CHECKPOINT
# =========================================

def save_results(records):

    if not records:
        return

    new_data = pd.DataFrame(records)

    if OUTPUT_FILE.exists():

        old_data = pd.read_csv(OUTPUT_FILE)

        combined = pd.concat(
            [old_data, new_data],
            ignore_index=True
        )

    else:

        combined = new_data

    combined = (
        combined
        .drop_duplicates(
            subset=["record_id"],
            keep="last"
        )
        .sort_values("record_id")
    )

    combined.to_csv(
        OUTPUT_FILE,
        index=False,
        encoding="utf-8-sig"
    )


# =========================================
# LOAD INPUT
# =========================================

def load_input():

    if not INPUT_FILE.exists():

        raise FileNotFoundError(
            f"Dataset tidak ditemukan: {INPUT_FILE}"
        )

    df = pd.read_csv(INPUT_FILE)

    required = [
        "title",
        "selection_reason",
    ]

    missing = [
        column for column in required
        if column not in df.columns
    ]

    if missing:

        raise ValueError(
            f"Kolom dataset tidak lengkap: {missing}"
        )

    df["record_id"] = range(len(df))

    df["model_text"] = df.apply(
        create_model_text,
        axis=1
    )

    df["relevance_tier"] = df[
        "selection_reason"
    ].apply(assign_relevance_tier)

    df = df[
        df["model_text"].str.strip() != ""
    ].copy()

    return df


# =========================================
# MAIN FINBERT INFERENCE
# =========================================

def main():

    OUTPUT_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    print("=" * 55)
    print("GOLDVISION FINBERT INFERENCE")
    print("=" * 55)

    print("\nLoading candidate news...")

    df = load_input()

    print("Total candidate:", len(df))

    # -------------------------------------
    # RESUME CHECKPOINT
    # -------------------------------------

    processed_ids = set()

    if OUTPUT_FILE.exists():

        previous = pd.read_csv(
            OUTPUT_FILE,
            usecols=["record_id"]
        )

        processed_ids = set(
            previous["record_id"].astype(int)
        )

        print(
            "Previously processed:",
            len(processed_ids)
        )

    pending = df[
        ~df["record_id"].isin(processed_ids)
    ].copy()

    print("Remaining:", len(pending))

    if pending.empty:

        print("\nAll news already processed.")

        print("Output:", OUTPUT_FILE)

        return

    # -------------------------------------
    # LOAD FINBERT
    # -------------------------------------

    print("\nLoading model:", MODEL_NAME)

    print("Device:", DEVICE)

    tokenizer = AutoTokenizer.from_pretrained(
        MODEL_NAME
    )

    model = AutoModelForSequenceClassification.from_pretrained(
        MODEL_NAME
    )

    model.to(DEVICE)

    model.eval()

    id2label = model.config.id2label

    label_map = {
        int(index): normalize_label(label)
        for index, label in id2label.items()
    }

    expected = {
        "positive",
        "negative",
        "neutral",
    }

    if set(label_map.values()) != expected:

        raise ValueError(
            f"Label model tidak sesuai: {label_map}"
        )

    print("Model loaded successfully.")

    # -------------------------------------
    # INFERENCE
    # -------------------------------------

    texts = pending["model_text"].tolist()

    record_ids = pending["record_id"].tolist()

    results = []

    total = len(texts)

    print("\nStarting inference...")

    for start in range(0, total, BATCH_SIZE):

        end = min(
            start + BATCH_SIZE,
            total
        )

        batch_text = texts[start:end]

        encoded = tokenizer(
            batch_text,
            padding=True,
            truncation=True,
            max_length=MAX_LENGTH,
            return_tensors="pt",
        )

        encoded = {
            key: value.to(DEVICE)
            for key, value in encoded.items()
        }

        with torch.inference_mode():

            outputs = model(**encoded)

            probabilities = torch.softmax(
                outputs.logits,
                dim=-1
            )

        probabilities = (
            probabilities
            .cpu()
            .numpy()
        )

        for index, probability in enumerate(
            probabilities
        ):

            scores = {
                label_map[label_id]: float(
                    probability[label_id]
                )
                for label_id in label_map
            }

            predicted_label = max(
                scores,
                key=scores.get
            )

            row_id = record_ids[start + index]

            source_row = df.loc[
                df["record_id"] == row_id
            ].iloc[0]

            results.append({

                "record_id": row_id,

                "date": source_row.get("date"),

                "published_at": source_row.get(
                    "published_at"
                ),

                "title": source_row["title"],

                "source": source_row.get("source"),

                "topic": source_row.get("topic"),

                "selection_reason": (
                    source_row["selection_reason"]
                ),

                "relevance_tier": (
                    source_row["relevance_tier"]
                ),

                "finbert_label": predicted_label,

                "finbert_confidence": scores[
                    predicted_label
                ],

                "finbert_positive": scores[
                    "positive"
                ],

                "finbert_neutral": scores[
                    "neutral"
                ],

                "finbert_negative": scores[
                    "negative"
                ],

                # Sentiment tone, bukan arah emas.
                "finbert_compound": (
                    scores["positive"]
                    - scores["negative"]
                ),

            })

        completed = end

        if (
            completed % CHECKPOINT_INTERVAL == 0
            or completed == total
        ):

            save_results(results)

            results = []

        print(
            f"Progress: {end}/{total}",
            f"({end / total * 100:.1f}%)"
        )

    # -------------------------------------
    # FINAL SAVE
    # -------------------------------------

    if results:
        save_results(results)

    print("\n" + "=" * 55)

    print("FINBERT INFERENCE COMPLETED")

    print("Output:", OUTPUT_FILE)

    final_df = pd.read_csv(OUTPUT_FILE)

    print("\nSentiment distribution:")

    print(
        final_df["finbert_label"]
        .value_counts()
        .to_string()
    )

    print("\nRelevance tier distribution:")

    print(
        final_df["relevance_tier"]
        .value_counts()
        .to_string()
    )

    print("\nConfidence summary:")

    print(
        final_df["finbert_confidence"]
        .describe()
        .round(4)
        .to_string()
    )


if __name__ == "__main__":
    main()