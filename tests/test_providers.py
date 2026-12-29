"""Generation providers. The Anthropic provider is always mocked; no real API calls."""
import json
from types import SimpleNamespace

import pytest

from regional_content.models import Brief
from regional_content.providers import (
    DemoProvider,
    AnthropicProvider,
    ProviderError,
    get_provider,
    DEFAULT_MODEL,
    FALLBACK_MARKER,
)
from regional_content.checks import run_all_checks


def test_demo_provider_is_deterministic(sample_brief):
    assert DemoProvider().generate(sample_brief) == DemoProvider().generate(sample_brief)


def test_demo_provider_segments_headline_facts_cta(sample_brief):
    out = DemoProvider().generate(sample_brief)
    sources = [s["source"] for s in out]
    assert sources[0] == "Introducing Zentarra Millet Mix."
    assert sources[1:-1] == sample_brief.key_facts
    assert sources[-1] == "Order today!"


def test_demo_sample_brief_hits_phrase_bank_and_passes_checks(sample_brief):
    for seg in DemoProvider().generate(sample_brief):
        for lang, tr in seg["translations"].items():
            assert FALLBACK_MARKER[lang] not in tr["text"], seg["source"]
            issues = run_all_checks(source=seg["source"], target=tr["text"],
                                    back_translation=tr["back_translation"], language=lang,
                                    fmt=sample_brief.format, glossary=sample_brief.glossary,
                                    banned_words=sample_brief.banned_words)
            assert issues == [], (lang, seg["source"], issues)


def test_demo_applies_fixed_glossary_translation(sample_brief):
    headline = DemoProvider().generate(sample_brief)[0]
    assert "మిల్లెట్ మిక్స్" in headline["translations"]["te"]["text"]
    assert "Zentarra" in headline["translations"]["te"]["text"]


def test_demo_unknown_sentence_uses_marked_fallback(sample_brief_dict):
    sample_brief_dict["key_facts"] = ["Our founders love sunrise hikes with 3 friends."]
    brief = Brief.from_dict(sample_brief_dict)
    seg = DemoProvider().generate(brief)[1]
    te = seg["translations"]["te"]
    assert te["text"].startswith(FALLBACK_MARKER["te"])
    assert "3" in te["text"]  # numbers still carried through
    assert "no phrase-bank entry" in te["back_translation"]


def test_demo_only_requested_languages(sample_brief_dict):
    sample_brief_dict["languages"] = ["ta"]
    out = DemoProvider().generate(Brief.from_dict(sample_brief_dict))
    assert all(set(s["translations"]) == {"ta"} for s in out)


# ---------- Anthropic provider (mocked) ----------

class FakeMessages:
    def __init__(self, payload, stop_reason="end_turn"):
        self.payload = payload
        self.stop_reason = stop_reason
        self.calls = []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        return SimpleNamespace(
            stop_reason=self.stop_reason,
            stop_details=None,
            content=[SimpleNamespace(type="text", text=json.dumps(self.payload))],
        )


class FakeClient:
    def __init__(self, payload, stop_reason="end_turn"):
        self.beta = SimpleNamespace(messages=FakeMessages(payload, stop_reason))


def llm_payload():
    return {"lines": [{
        "source": "Order today!",
        "translations": {
            "te": {"text": "ఈరోజే ఆర్డర్ చేయండి!", "back_translation": "Order today itself!"},
            "hi": {"text": "आज ही ऑर्डर करें!", "back_translation": "Order today itself!"},
            "ta": {"text": "இன்றே ஆர்டர் செய்யுங்கள்!", "back_translation": "Order today itself!"},
        },
    }]}


def test_anthropic_provider_parses_structured_output(sample_brief):
    client = FakeClient(llm_payload())
    out = AnthropicProvider(client=client).generate(sample_brief)
    assert out[0]["source"] == "Order today!"
    assert out[0]["translations"]["hi"]["text"] == "आज ही ऑर्डर करें!"


def test_anthropic_provider_request_shape(sample_brief):
    client = FakeClient(llm_payload())
    AnthropicProvider(client=client).generate(sample_brief)
    call = client.beta.messages.calls[0]
    assert call["model"] == DEFAULT_MODEL == "claude-opus-5-5"
    assert call["output_config"]["format"]["type"] == "json_schema"
    assert call["fallbacks"] == "default"
    assert "server-side-fallback-2026-07-01" in call["betas"]
    prompt = call["messages"][0]["content"]
    assert "Zentarra" in prompt and "guaranteed" in prompt and "whatsapp_message" in prompt


def test_anthropic_provider_refusal_raises(sample_brief):
    client = FakeClient(llm_payload(), stop_reason="refusal")
    with pytest.raises(ProviderError, match="declined"):
        AnthropicProvider(client=client).generate(sample_brief)


def test_anthropic_provider_missing_language_raises(sample_brief):
    payload = llm_payload()
    del payload["lines"][0]["translations"]["ta"]
    with pytest.raises(ProviderError, match="ta"):
        AnthropicProvider(client=FakeClient(payload)).generate(sample_brief)


def test_get_provider_anthropic_without_key_fails_clearly():
    with pytest.raises(ProviderError, match="ANTHROPIC_API_KEY"):
        get_provider("anthropic")


def test_get_provider_auto_falls_back_to_demo_without_key():
    assert isinstance(get_provider("auto"), DemoProvider)


def test_get_provider_model_override_from_env(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-placeholder")
    monkeypatch.setenv("REGIONAL_CONTENT_MODEL", "claude-sonnet-5-5")
    p = get_provider("anthropic")
    assert isinstance(p, AnthropicProvider) and p.model == "claude-sonnet-5-5"


def test_get_provider_unknown_name():
    with pytest.raises(ProviderError):
        get_provider("gpt")


# ---------- Blind read-back (ported from the cloud build's read-back stage) ----------

class ScriptedMessages:
    """Returns the given payloads in order, one per call."""

    def __init__(self, payloads):
        self.payloads = list(payloads)
        self.calls = []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        payload = self.payloads[len(self.calls) - 1]
        return SimpleNamespace(stop_reason="end_turn", stop_details=None,
                               content=[SimpleNamespace(type="text", text=json.dumps(payload))])


def test_blind_readback_replaces_back_translations_without_showing_the_source(sample_brief_dict):
    sample_brief_dict["languages"] = ["te", "hi"]
    brief = Brief.from_dict(sample_brief_dict)
    first = llm_payload()
    del first["lines"][0]["translations"]["ta"]
    messages = ScriptedMessages([first, {"readings": ["Do the order today."]}, {"readings": ["Order only today."]}])
    client = SimpleNamespace(beta=SimpleNamespace(messages=messages))
    out = AnthropicProvider(client=client, blind_readback=True).generate(brief)
    assert out[0]["translations"]["te"]["back_translation"] == "Do the order today."
    assert out[0]["translations"]["hi"]["back_translation"] == "Order only today."
    assert len(messages.calls) == 3
    for call in messages.calls[1:]:
        prompt = call["messages"][0]["content"]
        assert "Order today!" not in prompt  # the English source is never shown to the reader
        assert call["output_config"]["format"]["type"] == "json_schema"
    assert "ఈరోజే ఆర్డర్ చేయండి!" in messages.calls[1]["messages"][0]["content"]


def test_blind_readback_count_mismatch_raises(sample_brief_dict):
    sample_brief_dict["languages"] = ["te"]
    brief = Brief.from_dict(sample_brief_dict)
    first = llm_payload()
    for lang in ("hi", "ta"):
        del first["lines"][0]["translations"][lang]
    messages = ScriptedMessages([first, {"readings": []}])
    client = SimpleNamespace(beta=SimpleNamespace(messages=messages))
    with pytest.raises(ProviderError, match="read-back"):
        AnthropicProvider(client=client, blind_readback=True).generate(brief)


def test_blind_readback_is_off_by_default_and_switched_on_by_env(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-placeholder")
    assert get_provider("anthropic").blind_readback is False
    monkeypatch.setenv("REGIONAL_CONTENT_READBACK", "blind")
    assert get_provider("anthropic").blind_readback is True
