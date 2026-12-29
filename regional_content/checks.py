"""Per-line quality checks.

Every check returns a list of :class:`Issue`. An empty list means the line passed.
Checks are advisory: they flag problems for the human reviewer, they never block
approval on their own.
"""
from __future__ import annotations

import re
from collections import Counter
from typing import Iterable

from .models import GlossaryEntry, Issue

# Unicode blocks for the supported scripts.
SCRIPT_RANGES = {
    "hi": (0x0900, 0x097F),  # Devanagari
    "ta": (0x0B80, 0x0BFF),  # Tamil
    "te": (0x0C00, 0x0C7F),  # Telugu
}
# Danda and double danda are shared punctuation across Indic scripts.
SHARED_INDIC = {0x0964, 0x0965}
# Any other Indic block (Bengali..Malayalam) counts as a foreign script.
INDIC_RANGE = (0x0900, 0x0DFF)

# Per-line character limits by format. WhatsApp uses the 160-char SMS segment so
# a line can be forwarded as a single SMS.
FORMAT_LIMITS = {
    "social_post": 280,
    "ad_copy": 125,
    "product_description": 400,
    "whatsapp_message": 160,
    "short_article": 600,
}

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
URL_RE = re.compile(r"https?://[^\s]+|www\.[^\s]+")
LATIN_WORD_RE = re.compile(r"[A-Za-z]+(?:['’-][A-Za-z]+)*")
# ASCII digits only: native digits (e.g. Devanagari ४) are NOT an exact preservation.
NUMBER_RE = re.compile(r"(?:₹\s?)?[0-9]+(?:[.,:/-][0-9]+)*%?")


def _script_of_char(ch: str) -> str | None:
    cp = ord(ch)
    if cp in SHARED_INDIC:
        return None
    for lang, (lo, hi) in SCRIPT_RANGES.items():
        if lo <= cp <= hi:
            return lang
    if INDIC_RANGE[0] <= cp <= INDIC_RANGE[1]:
        return "other_indic"
    if ("A" <= ch <= "Z") or ("a" <= ch <= "z"):
        return "latin"
    return None


def _script_counts(text: str) -> Counter:
    return Counter(s for s in (_script_of_char(c) for c in text) if s)


def detect_script(text: str) -> str | None:
    """Return the dominant script code ('te', 'hi', 'ta', 'latin', 'other_indic') or None."""
    counts = _script_counts(text)
    if not counts:
        return None
    return counts.most_common(1)[0][0]


def _protected_terms(glossary: Iterable[GlossaryEntry], language: str) -> list[str]:
    terms = []
    for g in glossary:
        if g.mode == "keep":
            terms.append(g.term)
        elif g.translations.get(language):
            terms.append(g.translations[language])
    # Longest first so "Millet Mix" is removed before "Millet".
    return sorted(set(terms), key=len, reverse=True)


def _strip_protected(text: str, glossary: Iterable[GlossaryEntry], language: str) -> str:
    text = EMAIL_RE.sub(" ", text)
    text = URL_RE.sub(" ", text)
    for term in _protected_terms(glossary, language):
        text = re.sub(re.escape(term), " ", text, flags=re.IGNORECASE)
    return text


def check_script(text: str, language: str, glossary: Iterable[GlossaryEntry] = ()) -> list[Issue]:
    """Target text must be written in the language's script.

    Latin is allowed only for glossary terms kept in English, emails and URLs.
    """
    glossary = list(glossary)
    cleaned = _strip_protected(text, glossary, language)
    counts = _script_counts(cleaned)
    native = counts.get(language, 0)
    foreign_indic = sum(v for k, v in counts.items() if k not in (language, "latin"))
    issues: list[Issue] = []
    if native == 0 and (foreign_indic or counts.get("latin")):
        found = detect_script(cleaned)
        issues.append(Issue("wrong_script", "script",
                            f"Expected {language} script but the line is mostly '{found}'."))
    elif native and foreign_indic:
        issues.append(Issue("mixed_script", "script",
                            f"Line mixes {language} script with characters from another Indic script."))
    stray = LATIN_WORD_RE.findall(cleaned)
    if stray and native:
        issues.append(Issue("stray_latin", "script",
                            f"Stray Latin text not in the glossary: {', '.join(sorted(set(stray)))}."))
    return issues


def extract_numbers(text: str) -> list[str]:
    """Numbers, prices, percentages and dates, in order of appearance."""
    return [m.group(0).replace(" ", "") for m in NUMBER_RE.finditer(text)]


def check_numbers(source: str, target: str) -> list[Issue]:
    """Every number/date/price in the source must appear exactly in the target."""
    src, tgt = Counter(extract_numbers(source)), Counter(extract_numbers(target))
    missing = list((src - tgt).elements())
    extra = list((tgt - src).elements())
    issues = []
    if missing:
        issues.append(Issue("number_missing", "numbers",
                            f"Numbers from the source are missing or changed: {', '.join(missing)}."))
    if extra:
        issues.append(Issue("number_extra", "numbers",
                            f"Numbers in the translation that are not in the source: {', '.join(extra)}."))
    return issues


def _term_in(term: str, text: str) -> bool:
    return re.search(r"(?<!\w)" + re.escape(term) + r"(?!\w)", text, flags=re.IGNORECASE) is not None


def check_glossary(source: str, target: str, language: str, glossary: Iterable[GlossaryEntry]) -> list[Issue]:
    """Brand terms in the source must stay in English or use their fixed translation."""
    issues = []
    for g in glossary:
        if not _term_in(g.term, source):
            continue
        if g.mode == "keep":
            if g.term not in target:
                issues.append(Issue("glossary_keep", "glossary",
                                    f"'{g.term}' must stay in English exactly as written."))
        else:
            fixed = g.translations.get(language)
            if not fixed:
                issues.append(Issue("glossary_fixed_missing", "glossary",
                                    f"Glossary has no fixed {language} translation for '{g.term}'.",
                                    severity="warning"))
            elif fixed not in target:
                issues.append(Issue("glossary_fixed", "glossary",
                                    f"'{g.term}' must be translated as '{fixed}'."))
    return issues


def check_banned_words(texts: dict[str, str], banned_words: Iterable[str]) -> list[Issue]:
    """Banned words may not appear in any of the given fields (whole-word for Latin)."""
    issues = []
    for field_name, text in texts.items():
        if not text:
            continue
        for word in banned_words:
            if word.isascii():
                hit = re.search(r"\b" + re.escape(word) + r"\b", text, flags=re.IGNORECASE)
            else:
                hit = word in text
            if hit:
                issues.append(Issue("banned_word", "banned_words",
                                    f"Banned word '{word}' found in {field_name}.", field=field_name))
    return issues


def check_length(text: str, fmt: str) -> list[Issue]:
    limit = FORMAT_LIMITS.get(fmt)
    if limit is None or len(text) <= limit:
        return []
    return [Issue("too_long", "length",
                  f"{len(text)} characters; the {fmt.replace('_', ' ')} limit is {limit} per line.")]


def run_all_checks(*, source: str, target: str, back_translation: str, language: str, fmt: str,
                   glossary: Iterable[GlossaryEntry], banned_words: Iterable[str]) -> list[dict]:
    glossary = list(glossary)
    if not target.strip():
        return [Issue("empty", "script", "The translation is empty.").to_dict()]
    issues: list[Issue] = []
    issues += check_script(target, language, glossary)
    issues += check_numbers(source, target)
    issues += check_glossary(source, target, language, glossary)
    issues += check_banned_words({"target": target, "back_translation": back_translation}, banned_words)
    issues += check_length(target, fmt)
    return [i.to_dict() for i in issues]
