from collections import Counter
import math
import re
from typing import Any

import nltk
import numpy as np
from wordfreq import zipf_frequency

from app.nlp.lexicon import CONTRACTIONS, PHRASE_PARAPHRASES, TRANSITION_LOOKUP

_NLTK_READY = False


def ensure_nltk_data() -> None:
    """Download required lightweight NLTK corpora once if missing."""
    global _NLTK_READY
    if _NLTK_READY:
        return
    packages = [
        ("tokenizers/punkt_tab", "punkt_tab"),
        ("taggers/averaged_perceptron_tagger_eng", "averaged_perceptron_tagger_eng"),
        ("corpora/wordnet", "wordnet"),
        ("corpora/omw-1.4", "omw-1.4"),
    ]
    for path, pkg in packages:
        try:
            nltk.data.find(path)
        except LookupError:
            nltk.download(pkg, quiet=True)
    _NLTK_READY = True


def _split_sentences(text: str) -> list[str]:
    ensure_nltk_data()
    raw = nltk.sent_tokenize(text.strip())
    return [s.strip() for s in raw if len(re.findall(r"[A-Za-z0-9]", s)) > 0]


def _extract_stats(text: str) -> dict[str, Any]:
    sentences = _split_sentences(text)
    if not sentences:
        return {
            "word_count": 0,
            "avg_sentence_len": 15.0,
            "sentence_std": 4.0,
            "rhythm_label": "Balanced",
            "formality": 60,
            "active_ratio": 85,
            "contraction_rate": 0.0,
            "avg_zipf": 4.8,
            "top_unigrams": {},
            "top_bigrams": {},
            "transitions": {},
            "feature_vector": [15.0 / 35.0, 4.0 / 15.0, 0.60, 0.85, 0.0, 4.8 / 7.0],
        }

    sent_lengths: list[int] = []
    all_words: list[str] = []
    passive_hits = 0

    for sent in sentences:
        tokens = re.findall(r"[A-Za-z]+(?:'[A-Za-z]+)?", sent)
        if not tokens:
            continue
        sent_lengths.append(len(tokens))
        all_words.extend(t.lower() for t in tokens)
        if re.search(r"\b(is|are|was|were|be|been|being)\s+\w+(ed|en)\b", sent, re.I):
            passive_hits += 1

    if not all_words:
        all_words = ["text"]
    if not sent_lengths:
        sent_lengths = [12]

    avg_len = float(np.mean(sent_lengths))
    std_len = float(np.std(sent_lengths)) if len(sent_lengths) > 1 else 3.5

    if std_len >= 5.5:
        rhythm_label = "Varied"
    elif std_len >= 3.0:
        rhythm_label = "Balanced"
    else:
        rhythm_label = "Steady"

    # Measure contraction usage
    expanded_hits = sum(len(re.findall(rf"\b{re.escape(exp)}\b", text, re.I)) for exp, _ in CONTRACTIONS)
    contracted_hits = sum(len(re.findall(rf"\b{re.escape(con)}\b", text, re.I)) for _, con in CONTRACTIONS)
    total_con_slots = max(1, expanded_hits + contracted_hits)
    contraction_rate = contracted_hits / total_con_slots

    # Lexical formality via word length + Zipf frequency
    zipf_vals = [zipf_frequency(w, "en") for w in all_words if len(w) > 2]
    avg_zipf = float(np.mean(zipf_vals)) if zipf_vals else 5.0
    long_word_ratio = sum(1 for w in all_words if len(w) >= 7) / len(all_words)

    # Formality 0..100
    raw_formality = 52 + (5.2 - avg_zipf) * 18 + long_word_ratio * 45 - contraction_rate * 26
    formality = int(max(18, min(96, round(raw_formality))))

    active_ratio = int(max(45, min(98, round((1 - passive_hits / max(1, len(sentences))) * 100))))

    unigram_counts = Counter(w for w in all_words if len(w) > 2)
    bigrams = [f"{all_words[i]} {all_words[i+1]}" for i in range(len(all_words) - 1)]
    bigram_counts = Counter(bigrams)

    # Extract transitions actually used in text
    trans_counts: Counter[str] = Counter()
    lower_text = text.lower()
    for phrase in TRANSITION_LOOKUP:
        hits = len(re.findall(rf"\b{re.escape(phrase)}\b", lower_text))
        if hits:
            trans_counts[phrase.title()] += hits

    feature_vector = [
        min(1.0, avg_len / 32.0),
        min(1.0, std_len / 12.0),
        formality / 100.0,
        active_ratio / 100.0,
        contraction_rate,
        min(1.0, avg_zipf / 7.0),
    ]

    return {
        "word_count": len(all_words),
        "avg_sentence_len": round(avg_len, 1),
        "sentence_std": round(std_len, 2),
        "rhythm_label": rhythm_label,
        "formality": formality,
        "active_ratio": active_ratio,
        "contraction_rate": round(contraction_rate, 3),
        "avg_zipf": round(avg_zipf, 2),
        "top_unigrams": dict(unigram_counts.most_common(250)),
        "top_bigrams": dict(bigram_counts.most_common(200)),
        "transitions": dict(trans_counts.most_common(12)),
        "feature_vector": feature_vector,
    }


def _pick_sample_excerpt(texts: list[str], top_transitions: list[str]) -> dict[str, Any]:
    """Pick a representative 1-sentence excerpt from the user's own writing."""
    best_sent = ""
    best_highlights: list[str] = []
    for doc in texts:
        for sent in _split_sentences(doc):
            w_count = len(sent.split())
            if 12 <= w_count <= 28:
                highlights = [t for t in top_transitions if re.search(rf"\b{re.escape(t)}\b", sent, re.I)]
                if highlights or not best_sent:
                    best_sent = sent
                    best_highlights = highlights[:2]
                    if highlights:
                        return {"text": best_sent, "highlights": best_highlights}
    if not best_sent and texts:
        sents = _split_sentences(texts[0])
        best_sent = sents[0] if sents else texts[0][:160]
    if not best_highlights and best_sent:
        for phrase in PHRASE_PARAPHRASES:
            if phrase in best_sent.lower():
                best_highlights.append(phrase)
                break
    return {"text": best_sent, "highlights": best_highlights[:2]}


def train_voice_profile(texts: list[str], feedback_weights: dict[str, dict[str, float]] | None = None) -> dict[str, Any]:
    """Build a compact statistical Voice Profile from user's original texts."""
    combined = "\n\n".join(t.strip() for t in texts if t.strip())
    stats = _extract_stats(combined)

    top_transitions = list(stats["transitions"].keys())
    if not top_transitions:
        top_transitions = ["However", "Therefore", "Specifically"]

    sample_excerpt = _pick_sample_excerpt(texts, top_transitions)

    return {
        **stats,
        "top_transitions": top_transitions[:6],
        "sample_excerpt": sample_excerpt,
        "feedback_weights": feedback_weights or {},
    }


def compute_voice_match(text: str, profile: dict[str, Any]) -> dict[str, Any]:
    """Score how closely `text` aligns with the trained `profile` across 4 dimensions."""
    if not profile or not text.strip():
        return {
            "score": 68,
            "vocabulary": 70,
            "rhythm": 66,
            "formality": 68,
            "transitions": 65,
        }

    cand = _extract_stats(text)
    prof_words = set((profile.get("top_unigrams") or {}).keys())
    cand_words = set((cand.get("top_unigrams") or {}).keys())

    # 1. Vocabulary overlap + Zipf register similarity
    if prof_words and cand_words:
        overlap = len(prof_words & cand_words) / max(1, min(len(prof_words), len(cand_words)))
    else:
        overlap = 0.35
    zipf_diff = abs(float(cand.get("avg_zipf", 5.0)) - float(profile.get("avg_zipf", 5.0)))
    vocab_score = int(max(42, min(98, round(58 + overlap * 32 + max(0, 1 - zipf_diff) * 10))))

    # 2. Rhythm (sentence length + burstiness closeness)
    len_diff = abs(float(cand["avg_sentence_len"]) - float(profile.get("avg_sentence_len", 16.0)))
    std_diff = abs(float(cand["sentence_std"]) - float(profile.get("sentence_std", 4.5)))
    rhythm_score = int(max(44, min(98, round(96 - len_diff * 2.1 - std_diff * 3.0))))

    # 3. Formality closeness
    form_diff = abs(int(cand["formality"]) - int(profile.get("formality", 65)))
    formality_score = int(max(45, min(98, round(97 - form_diff * 0.85))))

    # 4. Transition style alignment
    prof_trans = {t.lower() for t in (profile.get("top_transitions") or [])}
    cand_trans = {t.lower() for t in (cand.get("transitions") or {}).keys()}
    if cand_trans and prof_trans:
        t_overlap = len(prof_trans & cand_trans) / max(1, len(cand_trans))
        trans_score = int(max(50, min(98, round(68 + t_overlap * 28))))
    else:
        # Cosine similarity fallback on overall stylometric vectors
        v1 = np.array(profile.get("feature_vector", [0.5] * 6), dtype=float)
        v2 = np.array(cand.get("feature_vector", [0.5] * 6), dtype=float)
        denom = float(np.linalg.norm(v1) * np.linalg.norm(v2))
        cos = float(np.dot(v1, v2) / denom) if denom > 0 else 0.8
        trans_score = int(max(50, min(95, round(cos * 92))))

    overall = int(round(0.32 * vocab_score + 0.26 * rhythm_score + 0.24 * formality_score + 0.18 * trans_score))
    return {
        "score": overall,
        "vocabulary": vocab_score,
        "rhythm": rhythm_score,
        "formality": formality_score,
        "transitions": trans_score,
    }
