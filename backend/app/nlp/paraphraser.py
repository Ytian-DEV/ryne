from __future__ import annotations

import re
from typing import Any

from lemminflect import getInflection
import nltk
from nltk.corpus import wordnet as wn
from wordfreq import zipf_frequency

from app.nlp.extractor import count_words
from app.nlp.lexicon import (
    CONTRACTIONS,
    HUMANIZER_WORD_OVERRIDES,
    PHRASE_PARAPHRASES,
    TRANSITION_CATEGORIES,
    TRANSITION_LOOKUP,
)
from app.nlp.stylometry import compute_voice_match, ensure_nltk_data

_STOP_PROTECT = {
    "be", "is", "are", "was", "were", "been", "being", "am",
    "have", "has", "had", "do", "does", "did", "will", "would",
    "shall", "should", "can", "could", "may", "might", "must",
    "the", "a", "an", "and", "or", "but", "if", "then", "than",
    "of", "in", "on", "at", "to", "for", "from", "by", "with", "as",
    "that", "this", "these", "those", "it", "its", "they", "them",
    "their", "we", "our", "us", "you", "your", "he", "she", "his", "her",
    "not", "no", "very", "also", "just", "more", "most", "such",
}


def _match_case(template: str, target: str) -> str:
    if not template:
        return target
    if template.isupper() and len(template) > 1:
        return target.upper()
    if template[0].isupper():
        return target[0].upper() + target[1:]
    return target


def _wn_pos(penn_tag: str) -> str | None:
    if penn_tag.startswith("NN") and penn_tag not in ("NNP", "NNPS"):
        return wn.NOUN
    if penn_tag.startswith("VB"):
        return wn.VERB
    if penn_tag.startswith("JJ"):
        return wn.ADJ
    if penn_tag.startswith("RB"):
        return wn.ADV
    return None


def _score_candidate(
    orig_word: str,
    cand_word: str,
    penn_tag: str,
    profile: dict[str, Any],
    feedback_weights: dict[str, dict[str, float]],
) -> float:
    """3-part classical ML score: Meaning + Fluency + UserVoice + FeedbackBoost."""
    orig_l = orig_word.lower()
    cand_l = cand_word.lower()

    # 1. Meaning (WordNet Wu-Palmer similarity)
    w_pos = _wn_pos(penn_tag)
    meaning = 0.55
    if w_pos:
        s1 = wn.synsets(orig_l, pos=w_pos)
        s2 = wn.synsets(cand_l, pos=w_pos)
        if s1 and s2:
            sims = [s1[0].wup_similarity(x) or 0.0 for x in s2[:3]]
            meaning = max(sims) if sims else 0.55

    # 2. Fluency (wordfreq Zipf naturalness in English)
    cand_zipf = zipf_frequency(cand_l, "en")
    if cand_zipf < 2.2:
        return -1.0  # Reject obscure/archaic thesaurus words
    fluency = min(1.0, cand_zipf / 6.2)

    # 3. User Voice alignment (appears in user's lexicon + matches register)
    prof_unigrams: dict[str, int] = profile.get("top_unigrams") or {}
    in_user_vocab = 1.0 if cand_l in prof_unigrams else 0.0
    target_zipf = float(profile.get("avg_zipf", 4.9))
    register_fit = max(0.0, 1.0 - abs(cand_zipf - target_zipf) / 2.5)
    user_voice = 0.55 * in_user_vocab + 0.45 * register_fit

    # 4. Online user feedback boost
    fb_map = feedback_weights.get(orig_l, {})
    fb_boost = float(fb_map.get(cand_l, 0.0)) * 0.25

    return round(0.45 * meaning + 0.30 * fluency + 0.25 * user_voice + fb_boost, 4)


def _word_candidates(
    word: str,
    penn_tag: str,
    profile: dict[str, Any],
    feedback_weights: dict[str, dict[str, float]],
) -> list[tuple[str, float]]:
    """Generate grammatical, inflected alternatives ranked by the 3-part ML score."""
    lower = word.lower()
    if lower in _STOP_PROTECT or len(lower) <= 3 or not word.isalpha():
        return []

    raw_pool: list[str] = []
    if lower in HUMANIZER_WORD_OVERRIDES:
        raw_pool.extend(HUMANIZER_WORD_OVERRIDES[lower])

    w_pos = _wn_pos(penn_tag)
    if w_pos:
        synsets = wn.synsets(lower, pos=w_pos)
        for syn in synsets[:2]:
            for lemma in syn.lemmas()[:5]:
                name = lemma.name().replace("_", " ")
                if " " in name or name.lower() == lower or not name.isalpha():
                    continue
                inflected = getInflection(name.lower(), tag=penn_tag)
                cand = inflected[0] if inflected else name.lower()
                if cand.lower() != lower and cand.lower() not in raw_pool:
                    raw_pool.append(cand.lower())

    scored: list[tuple[str, float]] = []
    seen: set[str] = set()
    for cand in raw_pool:
        if cand in seen or cand == lower:
            continue
        seen.add(cand)
        sc = _score_candidate(lower, cand, penn_tag, profile, feedback_weights)
        if sc > 0.38:
            scored.append((_match_case(word, cand), sc))

    scored.sort(key=lambda x: x[1], reverse=True)
    return scored[:4]


def _protect_segments(text: str, freeze_words: list[str]) -> tuple[str, dict[str, str]]:
    """Replace citations, quotes, numbers, and frozen terms with safe placeholders."""
    placeholders: dict[str, str] = {}
    counter = 0

    def stash(match: re.Match[str]) -> str:
        nonlocal counter
        key = f"__RYNE_LOCK_{counter}__"
        counter += 1
        placeholders[key] = match.group(0)
        return key

    protected = text
    # 1. Explicit user freeze words (longest first)
    cleaned_freeze = sorted({fw.strip() for fw in freeze_words if fw.strip()}, key=len, reverse=True)
    for fw in cleaned_freeze:
        pattern = re.compile(rf"(?<!\w){re.escape(fw)}(?!\w)", re.IGNORECASE)
        protected = pattern.sub(stash, protected)

    # 2. Academic citations like (Smith, 2023) or (Smith & Jones, 2021) or [12]
    protected = re.sub(r"\([A-Z][A-Za-z&.,\s-]+?\d{4}[a-z]?\)", stash, protected)
    protected = re.sub(r"\[\d+(?:[\s,-]+\d+)*\]", stash, protected)

    # 3. Quoted spans
    protected = re.sub(r'"[^"\n]{2,140}"|“[^”\n]{2,140}”', stash, protected)

    # 4. Numbers / percentages / years
    protected = re.sub(r"\b\d+(?:[.,]\d+)?%?\b", stash, protected)

    return protected, placeholders


def _apply_contraction_alignment(text: str, target_rate: float, strength: str) -> str:
    if strength == "light":
        return text
    updated = text
    if target_rate >= 0.35:
        for expanded, contracted in CONTRACTIONS:
            updated = re.sub(
                rf"\b{re.escape(expanded)}\b",
                lambda m, c=contracted: _match_case(m.group(0), c),
                updated,
                flags=re.IGNORECASE,
            )
    elif target_rate <= 0.12:
        for expanded, contracted in CONTRACTIONS:
            updated = re.sub(
                rf"\b{re.escape(contracted)}\b",
                lambda m, e=expanded: _match_case(m.group(0), e),
                updated,
                flags=re.IGNORECASE,
            )
    return updated


def _fix_articles(text: str) -> str:
    def repl(m: re.Match[str]) -> str:
        art = m.group(1)
        nxt = m.group(2)
        if nxt.startswith("__RYNE_LOCK_"):
            return m.group(0)
        vowel_sound = nxt[0].lower() in "aeiou"
        new_art = ("an" if vowel_sound else "a")
        if art[0].isupper():
            new_art = new_art.capitalize()
        return f"{new_art} {nxt}"

    return re.sub(r"\b(a|an)\s+([A-Za-z_]+)", repl, text, flags=re.IGNORECASE)


def _reorder_clause_if_eligible(sentence: str, strength: str) -> str:
    if strength == "light":
        return sentence
    m = re.match(r"^(Although|Since|While|Because)\s+([^,]{8,90}),\s+([^.!?]{8,140})([.!?])$", sentence.strip())
    if not m:
        return sentence
    conj, clause1, clause2, end_punc = m.groups()
    if "__RYNE_LOCK_" in clause1[:14] or "__RYNE_LOCK_" in clause2[:14]:
        return sentence
    new_lead = clause2[0].upper() + clause2[1:]
    return f"{new_lead}, {conj.lower()} {clause1[0].lower() + clause1[1:]}{end_punc}"


def paraphrase_text(
    text: str,
    voice_model: dict[str, Any] | None = None,
    strength: str = "balanced",
    freeze_words: list[str] | None = None,
    feedback_weights: dict[str, dict[str, float]] | None = None,
) -> dict[str, Any]:
    """Run Ryne's 4-stage personal-voice paraphrasing & humanizer pipeline."""
    ensure_nltk_data()
    profile = voice_model or {}
    fb_weights = {**(profile.get("feedback_weights") or {}), **(feedback_weights or {})}
    freeze_list = [f.strip() for f in (freeze_words or []) if f.strip()]

    match_before = compute_voice_match(text, profile)["score"]
    protected, placeholders = _protect_segments(text, freeze_list)

    # Contraction alignment
    contraction_rate = float(profile.get("contraction_rate", 0.15))
    working = _apply_contraction_alignment(protected, contraction_rate, strength)

    # Track edits as marker tokens so exact character offsets are preserved after detokenizing/unfreezing
    span_records: list[dict[str, Any]] = []

    def make_span_token(original: str, current: str, kind: str, alts: list[tuple[str, float]]) -> str:
        idx = len(span_records)
        span_records.append(
            {
                "id": f"span-{idx}",
                "original": original,
                "current": current,
                "kind": kind,
                "alternatives": [{"text": t, "score": s} for t, s in alts],
            }
        )
        return f"__RYNE_SPAN_{idx}__"

    # Stage 2 & 3A: Curated AI-phrase humanizer + multi-word phrase swaps
    sorted_phrases = sorted(PHRASE_PARAPHRASES.keys(), key=len, reverse=True)
    for phrase in sorted_phrases:
        pattern = re.compile(rf"(?<!\w){re.escape(phrase)}(?!\w)", re.IGNORECASE)
        if not pattern.search(working):
            continue

        def replace_phrase(m: re.Match[str], p_key: str = phrase) -> str:
            orig_slice = m.group(0)
            cands = PHRASE_PARAPHRASES[p_key]
            # Rank candidates with UserVoice & feedback bias
            ranked: list[tuple[str, float]] = []
            fb_map = fb_weights.get(orig_slice.lower(), {})
            prof_bigrams = profile.get("top_bigrams") or {}
            for i, c in enumerate(cands):
                formatted = _match_case(orig_slice, c)
                bonus = float(fb_map.get(formatted.lower(), 0.0)) * 0.3
                bigram_hit = 0.12 if any(bg in formatted.lower() for bg in prof_bigrams) else 0.0
                score = round(0.88 - i * 0.06 + bonus + bigram_hit, 3)
                ranked.append((formatted, score))
            ranked.sort(key=lambda x: x[1], reverse=True)
            chosen = ranked[0][0]
            return make_span_token(orig_slice, chosen, "phrase", ranked)

        working = pattern.sub(replace_phrase, working)

    # Stage 3B: Transition alignment toward user's preferred connectors
    user_trans_lower = [t.lower() for t in (profile.get("top_transitions") or [])]
    for cat, options in TRANSITION_CATEGORIES.items():
        preferred_in_cat = [t for t in user_trans_lower if TRANSITION_LOOKUP.get(t) == cat]
        target_pool = preferred_in_cat + [o for o in options if o not in preferred_in_cat]
        for trans in options:
            if trans in preferred_in_cat and strength == "light":
                continue
            pat = re.compile(rf"(?<!\w){re.escape(trans)}(?!\w)", re.IGNORECASE)

            def replace_trans(m: re.Match[str], orig_t: str = trans, pool: list[str] = target_pool) -> str:
                orig_slice = m.group(0)
                cands = [c for c in pool if c != orig_t][:3]
                if not cands:
                    return orig_slice
                ranked = [(_match_case(orig_slice, c), round(0.90 - idx * 0.05, 3)) for idx, c in enumerate(cands)]
                return make_span_token(orig_slice, ranked[0][0], "transition", ranked)

            working = pat.sub(replace_trans, working)

    # Stage 3C: Sentence-level structural reordering + POS-aware lexical rewriting
    sentences = nltk.sent_tokenize(working)
    rebuilt_sentences: list[str] = []

    skip_prob_mod = {"light": 4, "balanced": 2, "heavy": 1}.get(strength, 2)
    min_score_threshold = {"light": 0.72, "balanced": 0.60, "heavy": 0.48}.get(strength, 0.60)
    eligible_idx = 0

    for sent in sentences:
        sent = _reorder_clause_if_eligible(sent, strength)
        tokens = re.findall(r"__RYNE_(?:LOCK|SPAN)_\d+__|[A-Za-z]+(?:'[A-Za-z]+)?|[^\sA-Za-z]+|\s+", sent)
        word_tokens = [tok for tok in tokens if re.match(r"^[A-Za-z]+$", tok)]
        pos_map: dict[int, str] = {}
        if word_tokens:
            tagged = nltk.pos_tag(word_tokens)
            w_ptr = 0
            for idx, tok in enumerate(tokens):
                if re.match(r"^[A-Za-z]+$", tok):
                    pos_map[idx] = tagged[w_ptr][1]
                    w_ptr += 1

        out_tokens: list[str] = []
        for idx, tok in enumerate(tokens):
            if tok.startswith("__RYNE_") or not re.match(r"^[A-Za-z]+$", tok):
                out_tokens.append(tok)
                continue

            penn = pos_map.get(idx, "NN")
            # Keep proper nouns safe
            if penn in ("NNP", "NNPS") and idx > 0:
                out_tokens.append(tok)
                continue

            cands = _word_candidates(tok, penn, profile, fb_weights)
            if cands and cands[0][1] >= min_score_threshold:
                eligible_idx += 1
                if eligible_idx % skip_prob_mod == 0 or tok.lower() in HUMANIZER_WORD_OVERRIDES:
                    out_tokens.append(make_span_token(tok, cands[0][0], "word", cands))
                    continue

            out_tokens.append(tok)

        rebuilt_sentences.append("".join(out_tokens))

    assembled = " ".join(rebuilt_sentences)
    assembled = re.sub(r"\s+([,.;:!?])", r"\1", assembled)
    assembled = _fix_articles(assembled)

    # Restore frozen placeholders (track explicit freeze words as 'frozen' spans too)
    freeze_lower_set = {f.lower() for f in freeze_list}
    for key, val in placeholders.items():
        if val.lower() in freeze_lower_set:
            tok = make_span_token(val, val, "frozen", [])
            assembled = assembled.replace(key, tok)
        else:
            assembled = assembled.replace(key, val)

    # Resolve __RYNE_SPAN_i__ into exact character start/end offsets in final rewritten_text
    final_spans: list[dict[str, Any]] = []
    marker_re = re.compile(r"__RYNE_SPAN_(\d+)__")
    cursor = 0
    final_parts: list[str] = []
    current_len = 0

    for m in marker_re.finditer(assembled):
        before = assembled[cursor:m.start()]
        final_parts.append(before)
        current_len += len(before)

        rec = span_records[int(m.group(1))]
        rep_text = rec["current"]
        start = current_len
        end = start + len(rep_text)
        final_parts.append(rep_text)
        current_len = end

        final_spans.append(
            {
                "id": rec["id"],
                "start": start,
                "end": end,
                "original": rec["original"],
                "current": rep_text,
                "kind": rec["kind"],
                "alternatives": rec["alternatives"],
            }
        )
        cursor = m.end()

    final_parts.append(assembled[cursor:])
    rewritten_text = "".join(final_parts).strip()

    after_metrics = compute_voice_match(rewritten_text, profile)
    match_after = max(match_before, after_metrics["score"]) if rewritten_text != text else after_metrics["score"]

    return {
        "rewritten_text": rewritten_text,
        "original_word_count": count_words(text),
        "rewritten_word_count": count_words(rewritten_text),
        "match_before": match_before,
        "match_after": match_after,
        "breakdown": {
            "vocabulary": after_metrics["vocabulary"],
            "rhythm": after_metrics["rhythm"],
            "formality": after_metrics["formality"],
            "transitions": after_metrics["transitions"],
        },
        "spans": final_spans,
    }
