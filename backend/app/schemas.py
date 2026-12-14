from typing import Any, Literal
from pydantic import BaseModel, Field


StrengthLevel = Literal["light", "balanced", "heavy"]


class ExtractResponse(BaseModel):
    filename: str
    text: str
    word_count: int


class TrainVoiceRequest(BaseModel):
    texts: list[str] = Field(..., min_length=1)
    feedback_weights: dict[str, dict[str, float]] = Field(default_factory=dict)


class TrainVoiceResponse(BaseModel):
    total_words: int
    model_data: dict[str, Any]


class ParaphraseRequest(BaseModel):
    text: str = Field(..., min_length=1)
    voice_model: dict[str, Any] = Field(default_factory=dict)
    strength: StrengthLevel = "balanced"
    freeze_words: list[str] = Field(default_factory=list)
    feedback_weights: dict[str, dict[str, float]] = Field(default_factory=dict)


class SpanAlternative(BaseModel):
    text: str
    score: float


class ParaphraseSpan(BaseModel):
    id: str
    start: int
    end: int
    original: str
    current: str
    kind: Literal["phrase", "word", "transition", "frozen", "structure"]
    alternatives: list[SpanAlternative] = Field(default_factory=list)


class MatchBreakdown(BaseModel):
    vocabulary: int
    rhythm: int
    formality: int
    transitions: int


class ParaphraseResponse(BaseModel):
    rewritten_text: str
    original_word_count: int
    rewritten_word_count: int
    match_before: int
    match_after: int
    breakdown: MatchBreakdown
    spans: list[ParaphraseSpan]


class FeedbackRequest(BaseModel):
    original: str = Field(..., min_length=1)
    chosen: str = Field(..., min_length=1)
    feedback_weights: dict[str, dict[str, float]] = Field(default_factory=dict)


class FeedbackResponse(BaseModel):
    feedback_weights: dict[str, dict[str, float]]
