"""Core data structures: brief, glossary entries, lines and check issues."""
from __future__ import annotations

from dataclasses import dataclass, field, asdict
from typing import Any

LANGUAGES = {
    "te": {"name": "Telugu", "native": "తెలుగు", "script": "Telugu"},
    "hi": {"name": "Hindi", "native": "हिन्दी", "script": "Devanagari"},
    "ta": {"name": "Tamil", "native": "தமிழ்", "script": "Tamil"},
}

FORMATS = ["social_post", "ad_copy", "product_description", "whatsapp_message", "short_article"]


class BriefError(ValueError):
    """Raised when a brief is missing required fields or has invalid values."""


@dataclass
class GlossaryEntry:
    term: str
    mode: str = "keep"  # "keep" = must stay in English; "fixed" = must use the given translation
    translations: dict[str, str] = field(default_factory=dict)

    @classmethod
    def from_dict(cls, d: dict[str, Any]) -> "GlossaryEntry":
        mode = d.get("mode", "keep")
        if mode not in ("keep", "fixed"):
            raise BriefError(f"Glossary term '{d.get('term')}' has unknown mode '{mode}' (use keep or fixed).")
        term = (d.get("term") or "").strip()
        if not term:
            raise BriefError("Every glossary entry needs a 'term'.")
        return cls(term=term, mode=mode, translations=dict(d.get("translations") or {}))


@dataclass
class Brief:
    topic: str
    audience: str
    tone: str
    format: str
    key_facts: list[str]
    languages: list[str] = field(default_factory=lambda: ["te", "hi", "ta"])
    product: str = ""
    cta: str = ""
    banned_words: list[str] = field(default_factory=list)
    glossary: list[GlossaryEntry] = field(default_factory=list)

    @classmethod
    def from_dict(cls, d: dict[str, Any]) -> "Brief":
        for key in ("topic", "audience", "tone", "format"):
            if not str(d.get(key) or "").strip():
                raise BriefError(f"The brief needs a '{key}'.")
        fmt = d["format"]
        if fmt not in FORMATS:
            raise BriefError(f"Unknown format '{fmt}'. Use one of: {', '.join(FORMATS)}.")
        facts = [str(f).strip() for f in (d.get("key_facts") or []) if str(f).strip()]
        if not facts:
            raise BriefError("The brief needs at least one key fact.")
        langs = d.get("languages") or ["te", "hi", "ta"]
        for lang in langs:
            if lang not in LANGUAGES:
                raise BriefError(f"Unsupported language '{lang}'. Use te, hi or ta.")
        return cls(
            topic=d["topic"].strip(),
            audience=d["audience"].strip(),
            tone=d["tone"].strip(),
            format=fmt,
            key_facts=facts,
            languages=list(langs),
            product=str(d.get("product") or "").strip(),
            cta=str(d.get("cta") or "").strip(),
            banned_words=[w.strip() for w in (d.get("banned_words") or []) if w.strip()],
            glossary=[GlossaryEntry.from_dict(g) for g in (d.get("glossary") or [])],
        )

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class Issue:
    code: str
    check: str
    message: str
    severity: str = "error"  # "error" or "warning"
    field: str = "target"

    def to_dict(self) -> dict[str, str]:
        return asdict(self)
