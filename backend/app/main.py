from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from app.auth import verify_user
from app.config import get_settings
from app.nlp.extractor import extract_text_from_bytes
from app.nlp.paraphraser import paraphrase_text
from app.nlp.stylometry import ensure_nltk_data, train_voice_profile
from app.schemas import (
    ExtractResponse,
    FeedbackRequest,
    FeedbackResponse,
    ParaphraseRequest,
    ParaphraseResponse,
    TrainVoiceRequest,
    TrainVoiceResponse,
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    ensure_nltk_data()
    yield


settings = get_settings()

app = FastAPI(
    title="Ryne Classical NLP & Voice Engine",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "engine": "classical-nlp"}


@app.post("/api/extract", response_model=ExtractResponse)
async def extract_document(
    file: UploadFile = File(...),
    _: str = Depends(verify_user),
) -> ExtractResponse:
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    try:
        text, word_count = extract_text_from_bytes(file.filename or "document.txt", raw)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not text:
        raise HTTPException(status_code=422, detail="Could not extract readable text from this file.")

    return ExtractResponse(
        filename=file.filename or "document.txt",
        text=text,
        word_count=word_count,
    )


@app.post("/api/voice/train", response_model=TrainVoiceResponse)
def train_voice(
    payload: TrainVoiceRequest,
    _: str = Depends(verify_user),
) -> TrainVoiceResponse:
    model_data = train_voice_profile(payload.texts, payload.feedback_weights)
    return TrainVoiceResponse(
        total_words=int(model_data.get("word_count", 0)),
        model_data=model_data,
    )


@app.post("/api/paraphrase", response_model=ParaphraseResponse)
def paraphrase(
    payload: ParaphraseRequest,
    _: str = Depends(verify_user),
) -> ParaphraseResponse:
    result = paraphrase_text(
        text=payload.text,
        voice_model=payload.voice_model,
        strength=payload.strength,
        freeze_words=payload.freeze_words,
        feedback_weights=payload.feedback_weights,
    )
    return ParaphraseResponse(**result)


@app.post("/api/feedback", response_model=FeedbackResponse)
def record_feedback(
    payload: FeedbackRequest,
    _: str = Depends(verify_user),
) -> FeedbackResponse:
    weights = {k: dict(v) for k, v in payload.feedback_weights.items()}
    orig_key = payload.original.strip().lower()
    chosen_key = payload.chosen.strip().lower()
    bucket = weights.setdefault(orig_key, {})
    bucket[chosen_key] = round(min(2.0, float(bucket.get(chosen_key, 0.0)) + 0.4), 2)
    return FeedbackResponse(feedback_weights=weights)
