"""Generation providers.

A provider turns a :class:`Brief` into segments::

    [{"source": "English line",
      "translations": {"te": {"text": "...", "back_translation": "..."}, ...}}, ...]

* ``DemoProvider``  - deterministic, offline, uses the built-in phrase bank.
* ``AnthropicProvider`` - calls the Claude API (key from ANTHROPIC_API_KEY only).
"""
from __future__ import annotations

import json
import os
import re
from typing import Any, Protocol

from .checks import extract_numbers, EMAIL_RE
from .models import Brief
from .phrase_bank import FALLBACK_MARKER, lookup

DEFAULT_MODEL = "claude-opus-5-5"

__all__ = ["Provider", "DemoProvider", "AnthropicProvider", "ProviderError", "get_provider",
           "DEFAULT_MODEL", "FALLBACK_MARKER", "source_lines"]


class ProviderError(RuntimeError):
    """Generation failed or the provider is not configured."""


class Provider(Protocol):
    name: str

    def generate(self, brief: Brief) -> list[dict[str, Any]]: ...


def source_lines(brief: Brief) -> list[str]:
    """English source lines for a brief: optional headline, key facts, optional CTA."""
    lines = []
    if brief.product:
        lines.append(f"Introducing {brief.product}.")
    lines.extend(brief.key_facts)
    if brief.cta:
        lines.append(brief.cta)
    return lines


def _apply_fixed_glossary(value: str, brief: Brief, lang: str) -> str:
    for g in sorted(brief.glossary, key=lambda g: len(g.term), reverse=True):
        if g.mode == "fixed" and g.translations.get(lang):
            value = re.sub(re.escape(g.term), g.translations[lang], value, flags=re.IGNORECASE)
    return value


class DemoProvider:
    """Offline provider. Same brief in, same output out."""

    name = "demo"

    def generate(self, brief: Brief) -> list[dict[str, Any]]:
        segments = []
        for source in source_lines(brief):
            entry, slots = lookup(source)
            translations = {}
            for lang in brief.languages:
                if entry:
                    tmpl, back = entry[lang]
                    local = {k: _apply_fixed_glossary(v, brief, lang) for k, v in slots.items()}
                    text, back_text = tmpl.format(**local), back.format(**slots)
                else:
                    keep = [g.term for g in brief.glossary if g.mode == "keep"
                            and re.search(re.escape(g.term), source, re.IGNORECASE)]
                    carried = extract_numbers(source) + EMAIL_RE.findall(source) + keep
                    text = " ".join([FALLBACK_MARKER[lang], *carried]).strip()
                    back_text = ("[Demo provider has no phrase-bank entry for this line. "
                                 "Write the translation by hand or use the Claude provider.]")
                translations[lang] = {"text": text, "back_translation": back_text}
            segments.append({"source": source, "translations": translations})
        return segments


SYSTEM_PROMPT = """You are a senior marketing translator for Indian regional languages.
You receive an English content brief. Write the English copy line by line, then translate
each line into the requested languages (te = Telugu in Telugu script, hi = Hindi in
Devanagari, ta = Tamil in Tamil script). For each translation also give a literal English
back-translation so a non-speaker reviewer can check the meaning.

Rules:
- One idea per line. Keep the line order: headline (if a product is given), each key fact, the call to action (if given).
- Copy every number, price, percentage, date and phone number exactly, using ASCII digits and the same currency symbol.
- Glossary terms with mode "keep" stay in English exactly as written. Terms with mode "fixed" use the given translation.
- Do not use any banned word, in English or translated.
- No other Latin-script words in the translations except emails and URLs.
- Respect the per-line length limit for the format."""


def _schema(languages: list[str]) -> dict[str, Any]:
    tr = {"type": "object",
          "properties": {"text": {"type": "string"}, "back_translation": {"type": "string"}},
          "required": ["text", "back_translation"], "additionalProperties": False}
    return {
        "type": "object",
        "properties": {"lines": {"type": "array", "items": {
            "type": "object",
            "properties": {
                "source": {"type": "string"},
                "translations": {"type": "object", "properties": {l: tr for l in languages},
                                 "required": list(languages), "additionalProperties": False},
            },
            "required": ["source", "translations"], "additionalProperties": False,
        }}},
        "required": ["lines"], "additionalProperties": False,
    }


class AnthropicProvider:
    """Claude-backed provider. Pass ``client`` to inject a fake in tests."""

    name = "anthropic"

    def __init__(self, client: Any = None, model: str | None = None):
        self._client = client
        self.model = model or DEFAULT_MODEL

    @property
    def client(self) -> Any:
        # Built on first use: importing the SDK is slow, and the demo path never needs it.
        if self._client is None:
            import anthropic
            self._client = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY from the environment
        return self._client

    def generate(self, brief: Brief) -> list[dict[str, Any]]:
        from .checks import FORMAT_LIMITS
        brief_json = json.dumps(brief.to_dict(), ensure_ascii=False, indent=2)
        prompt = (f"Brief:\n{brief_json}\n\nRequested languages: {', '.join(brief.languages)}\n"
                  f"Per-line character limit for {brief.format}: {FORMAT_LIMITS.get(brief.format)}\n"
                  f"Expected English lines (keep this order and wording unless a fact is unclear):\n"
                  + "\n".join(f"- {s}" for s in source_lines(brief)))
        response = self.client.beta.messages.create(
            model=self.model,
            max_tokens=16000,
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": prompt}],
            output_config={"effort": "medium",
                           "format": {"type": "json_schema", "schema": _schema(brief.languages)}},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
        if response.stop_reason == "refusal":
            raise ProviderError("The model declined this brief. Revise the brief or use the demo provider.")
        if response.stop_reason == "max_tokens":
            raise ProviderError("The response was cut off. Shorten the brief and try again.")
        text = next((b.text for b in response.content if getattr(b, "type", "") == "text"), "")
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            raise ProviderError(f"The model returned invalid JSON: {exc}") from exc
        lines = data.get("lines") or []
        if not lines:
            raise ProviderError("The model returned no lines.")
        for seg in lines:
            for lang in brief.languages:
                if lang not in seg.get("translations", {}):
                    raise ProviderError(f"The model left out language '{lang}' for: {seg.get('source')}")
        return lines


def get_provider(name: str = "auto") -> Provider:
    """'demo', 'anthropic', or 'auto' (anthropic when ANTHROPIC_API_KEY is set, else demo)."""
    has_key = bool(os.environ.get("ANTHROPIC_API_KEY"))
    if name == "auto":
        name = "anthropic" if has_key else "demo"
    if name == "demo":
        return DemoProvider()
    if name == "anthropic":
        if not has_key:
            raise ProviderError("The anthropic provider needs ANTHROPIC_API_KEY set in the environment. "
                                "Use --provider demo to work offline.")
        return AnthropicProvider(model=os.environ.get("REGIONAL_CONTENT_MODEL") or None)
    raise ProviderError(f"Unknown provider '{name}'. Use demo, anthropic or auto.")

