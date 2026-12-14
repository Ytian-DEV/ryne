from fastapi.testclient import TestClient

from app.main import app
from app.nlp.paraphraser import paraphrase_text
from app.nlp.stylometry import train_voice_profile


SAMPLE_PAPERS = [
    (
        "However, empirical findings suggest that consistent study routines shape long-term academic outcomes. "
        "Students often rely on clear visual structure to retain complex arguments. "
        "Therefore, designing readable notes matters deeply when preparing research syntheses."
    ),
    (
        "In contrast, rushed memorization rarely supports deep comprehension across semesters. "
        "Specifically, writers who revise their own drafts build stronger rhetorical clarity over time. "
        "As a result, authentic phrasing emerges naturally from repeated practice."
    ),
]

SAMPLE_DRAFT = (
    "Since the ancient Egyptians (Smith, 2023), flowers have played a significant role in our existence. "
    "It is important to note that they serve as a constant reminder of natural beauty. "
    "Furthermore, poets have drawn inspiration from them throughout the ages."
)


def test_train_voice_profile_extracts_stats_and_sample():
    profile = train_voice_profile(SAMPLE_PAPERS)
    assert profile["word_count"] > 40
    assert profile["avg_sentence_len"] > 5
    assert "However" in profile["top_transitions"] or "Therefore" in profile["top_transitions"]
    assert profile["sample_excerpt"]["text"]


def test_paraphrase_preserves_freeze_words_and_citations():
    profile = train_voice_profile(SAMPLE_PAPERS)
    res = paraphrase_text(
        text=SAMPLE_DRAFT,
        voice_model=profile,
        strength="balanced",
        freeze_words=["ancient Egyptians", "flowers"],
    )
    assert "(Smith, 2023)" in res["rewritten_text"]
    assert "ancient Egyptians" in res["rewritten_text"]
    assert "flowers" in res["rewritten_text"].lower()
    assert res["rewritten_text"] != SAMPLE_DRAFT
    assert len(res["spans"]) > 0
    for sp in res["spans"]:
        assert res["rewritten_text"][sp["start"]:sp["end"]] == sp["current"]


def test_strength_levels_and_api_endpoints():
    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        train_resp = client.post("/api/voice/train", json={"texts": SAMPLE_PAPERS})
        assert train_resp.status_code == 200
        model_data = train_resp.json()["model_data"]

        light_res = client.post(
            "/api/paraphrase",
            json={"text": SAMPLE_DRAFT, "voice_model": model_data, "strength": "light", "freeze_words": []},
        )
        heavy_res = client.post(
            "/api/paraphrase",
            json={"text": SAMPLE_DRAFT, "voice_model": model_data, "strength": "heavy", "freeze_words": []},
        )
        assert light_res.status_code == 200
        assert heavy_res.status_code == 200

        fb_resp = client.post(
            "/api/feedback",
            json={"original": "played a significant role in", "chosen": "shaped", "feedback_weights": {}},
        )
        assert fb_resp.status_code == 200
        assert fb_resp.json()["feedback_weights"]["played a significant role in"]["shaped"] > 0
