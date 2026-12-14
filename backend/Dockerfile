FROM python:3.13-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Pre-download NLTK corpora so runtime startup is instant
RUN python -c "import nltk; [nltk.download(p, quiet=True) for p in ('punkt_tab', 'averaged_perceptron_tagger_eng', 'wordnet', 'omw-1.4')]"

COPY app ./app

ENV PORT=8000
EXPOSE 8000

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
