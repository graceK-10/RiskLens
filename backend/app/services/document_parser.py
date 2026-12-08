import hashlib
import io
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path

import docx
import pymupdf
from fastapi import HTTPException, status

ALLOWED_FILE_TYPES = {"pdf", "docx", "txt"}

CONTENT_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "txt": "text/plain; charset=utf-8",
}

_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._ -]+")


@dataclass(frozen=True)
class ValidatedFile:
    """Validated upload metadata and cryptographic hash."""

    sanitized_filename: str
    file_type: str
    content_type: str
    file_size_bytes: int
    sha256_hash: str


@dataclass(frozen=True)
class ExtractedSegment:
    """Logical text segment extracted with page or section provenance."""

    text: str
    page_number: int | None = None
    section_heading: str | None = None


@dataclass(frozen=True)
class ChunkData:
    """Chunk ready for persistence and vector embedding."""

    chunk_index: int
    page_number: int | None
    section_heading: str | None
    content: str
    char_count: int


def sanitize_filename(raw_filename: str | None) -> str:
    """Strip directory paths and unsafe characters while preserving extension."""
    basename = Path(raw_filename or "document").name.strip()
    cleaned = _SAFE_FILENAME_RE.sub("_", basename).strip(" .")
    if not cleaned:
        return "document"
    return cleaned[:255]


def validate_and_detect_file(
    filename: str | None,
    content: bytes,
    max_bytes: int,
) -> ValidatedFile:
    """Validate extension, size limits, and magic bytes for PDF/DOCX/TXT uploads."""
    sanitized = sanitize_filename(filename)
    ext = Path(sanitized).suffix.lower().lstrip(".")
    if ext not in ALLOWED_FILE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Allowed formats: PDF, DOCX, and TXT.",
        )

    size = len(content)
    if size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if size > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
        )

    if ext == "pdf":
        if not content.startswith(b"%PDF-"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid PDF file signature.",
            )
    elif ext == "docx":
        if not content.startswith(b"PK\x03\x04"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid DOCX file signature.",
            )
        try:
            with zipfile.ZipFile(io.BytesIO(content)) as archive:
                if "word/document.xml" not in archive.namelist():
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Invalid DOCX archive structure.",
                    )
        except zipfile.BadZipFile as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Corrupted or invalid DOCX archive.",
            ) from exc
    elif ext == "txt":
        if b"\x00" in content:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Binary content detected in TXT upload.",
            )
        try:
            content.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="TXT file must be valid UTF-8 text.",
            ) from exc

    sha256_hash = hashlib.sha256(content).hexdigest()
    return ValidatedFile(
        sanitized_filename=sanitized,
        file_type=ext,
        content_type=CONTENT_TYPES[ext],
        file_size_bytes=size,
        sha256_hash=sha256_hash,
    )


def _normalize_whitespace(text: str) -> str:
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.splitlines()]
    collapsed = "\n".join(lines)
    return re.sub(r"\n{3,}", "\n\n", collapsed).strip()


def extract_segments(content: bytes, file_type: str) -> tuple[list[ExtractedSegment], int]:
    """Extract text segments with page numbers (PDF) or section headings (DOCX/TXT)."""
    segments: list[ExtractedSegment] = []

    if file_type == "pdf":
        try:
            with pymupdf.open(stream=content, filetype="pdf") as pdf_doc:
                page_count = len(pdf_doc)
                for idx, page in enumerate(pdf_doc, start=1):
                    text = _normalize_whitespace(page.get_text("text"))
                    if text:
                        segments.append(ExtractedSegment(text=text, page_number=idx))
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unable to parse PDF content.",
            ) from exc

    elif file_type == "docx":
        try:
            doc = docx.Document(io.BytesIO(content))
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unable to parse DOCX content.",
            ) from exc

        current_heading: str | None = None
        buffer: list[str] = []

        def _flush_buffer() -> None:
            joined = _normalize_whitespace("\n\n".join(buffer))
            if joined:
                segments.append(ExtractedSegment(text=joined, section_heading=current_heading))
            buffer.clear()

        for paragraph in doc.paragraphs:
            text = paragraph.text.strip()
            if not text:
                continue
            style_name = paragraph.style.name if paragraph.style else ""
            if style_name.lower().startswith("heading"):
                _flush_buffer()
                current_heading = text[:255]
                buffer.append(text)
            else:
                buffer.append(text)

        for table in doc.tables:
            row_texts = [
                " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                for row in table.rows
            ]
            non_empty_rows = [r for r in row_texts if r]
            if non_empty_rows:
                buffer.append("\n".join(non_empty_rows))

        _flush_buffer()
        page_count = max(1, len(segments))

    elif file_type == "txt":
        decoded = _normalize_whitespace(content.decode("utf-8"))
        if decoded:
            segments.append(ExtractedSegment(text=decoded, section_heading="Document Body"))
        page_count = 1
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type.",
        )

    if not segments:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No extractable text was found in the uploaded document.",
        )

    return segments, page_count


def _split_text_with_overlap(text: str, max_chars: int, overlap_chars: int) -> list[str]:
    if len(text) <= max_chars:
        return [text]

    chunks: list[str] = []
    start = 0
    text_len = len(text)
    step_floor = max(1, max_chars - overlap_chars)

    while start < text_len:
        end = min(text_len, start + max_chars)
        if end < text_len:
            boundary = max(
                text.rfind("\n\n", start + step_floor // 2, end),
                text.rfind("\n", start + step_floor // 2, end),
                text.rfind(". ", start + step_floor // 2, end),
                text.rfind(" ", start + step_floor // 2, end),
            )
            if boundary > start:
                end = boundary + (1 if text[boundary] == "." else 0)

        piece = text[start:end].strip()
        if piece:
            chunks.append(piece)

        if end >= text_len:
            break

        raw_next = max(start + 1, end - overlap_chars)
        if raw_next < end and not text[raw_next - 1].isspace():
            ws_pos = raw_next
            while ws_pos < end and not text[ws_pos].isspace():
                ws_pos += 1
            while ws_pos < end and text[ws_pos].isspace():
                ws_pos += 1
            if ws_pos < end:
                raw_next = ws_pos
        while raw_next < text_len and text[raw_next].isspace():
            raw_next += 1
        start = raw_next if raw_next > start else end

    return chunks


def chunk_segments(
    segments: list[ExtractedSegment],
    max_chars: int = 900,
    overlap_chars: int = 150,
) -> list[ChunkData]:
    """Split extracted segments into overlapping chunks retaining citations."""
    chunks: list[ChunkData] = []
    chunk_index = 0

    for segment in segments:
        for piece in _split_text_with_overlap(segment.text, max_chars, overlap_chars):
            chunks.append(
                ChunkData(
                    chunk_index=chunk_index,
                    page_number=segment.page_number,
                    section_heading=segment.section_heading,
                    content=piece,
                    char_count=len(piece),
                )
            )
            chunk_index += 1

    return chunks
