import io
import re
from docx import Document
from pypdf import PdfReader


def normalize_whitespace(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def count_words(text: str) -> int:
    return len(re.findall(r"\b[\w'-]+\b", text))


def extract_text_from_bytes(filename: str, raw: bytes) -> tuple[str, int]:
    """Extract readable plain text from PDF, DOCX, or TXT bytes."""
    lower = filename.lower()
    if lower.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(raw))
        pages = [page.extract_text() or "" for page in reader.pages]
        text = normalize_whitespace("\n\n".join(pages))
    elif lower.endswith(".docx"):
        doc = Document(io.BytesIO(raw))
        paras = [p.text for p in doc.paragraphs if p.text.strip()]
        text = normalize_whitespace("\n\n".join(paras))
    elif lower.endswith(".txt") or lower.endswith(".md"):
        text = normalize_whitespace(raw.decode("utf-8", errors="replace"))
    else:
        raise ValueError("Unsupported file type. Please upload a .pdf, .docx, or .txt file.")

    return text, count_words(text)
