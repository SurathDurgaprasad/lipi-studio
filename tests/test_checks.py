"""Unit tests for per-line quality checks."""
from regional_content.checks import (
    detect_script,
    check_script,
    extract_numbers,
    check_numbers,
    check_glossary,
    check_banned_words,
    check_length,
    run_all_checks,
    FORMAT_LIMITS,
)
from regional_content.models import GlossaryEntry

GLOSSARY = [
    GlossaryEntry(term="Zentarra", mode="keep"),
    GlossaryEntry(term="WhatsApp", mode="keep"),
    GlossaryEntry(
        term="Millet Mix",
        mode="fixed",
        translations={"te": "మిల్లెట్ మిక్స్", "hi": "मिलेट मिक्स", "ta": "மில்லட் மிக்ஸ்"},
    ),
]


# ---------- script detection ----------

def test_detect_script_telugu():
    assert detect_script("ఈరోజే ఆర్డర్ చేయండి!") == "te"


def test_detect_script_devanagari():
    assert detect_script("आज ही ऑर्डर करें!") == "hi"


def test_detect_script_tamil():
    assert detect_script("இன்றே ஆர்டர் செய்யுங்கள்!") == "ta"


def test_detect_script_latin():
    assert detect_script("Order today!") == "latin"


def test_detect_script_empty_is_none():
    assert detect_script("123 !!") is None


def test_script_check_passes_for_correct_script():
    assert check_script("ఈరోజే ఆర్డర్ చేయండి!", "te", GLOSSARY) == []


def test_script_check_flags_wrong_script():
    issues = check_script("आज ही ऑर्डर करें!", "te", GLOSSARY)
    assert any(i.code == "wrong_script" for i in issues)


def test_script_check_flags_stray_latin():
    issues = check_script("ఈరోజే order చేయండి!", "te", GLOSSARY)
    stray = [i for i in issues if i.code == "stray_latin"]
    assert stray and "order" in stray[0].message


def test_script_check_allows_glossary_keep_terms():
    assert check_script("Zentarra ను WhatsApp చేయండి.", "te", GLOSSARY) == []


def test_script_check_allows_email_and_url():
    assert check_script("hello@example.com కు మాకు రాయండి. https://example.com", "te", GLOSSARY) == []


def test_script_check_flags_mixed_indic_scripts():
    issues = check_script("ఈరోజే आज చేయండి", "te", GLOSSARY)
    assert any(i.code == "mixed_script" for i in issues)


def test_script_check_allows_danda_in_tamil_and_telugu():
    # U+0964 danda is shared punctuation across Indic scripts
    assert check_script("ఈరోజే ఆర్డర్ చేయండి।", "te", GLOSSARY) == []


# ---------- numbers ----------

def test_extract_numbers_prices_percent_dates_phones():
    nums = extract_numbers("Now ₹499 with 20% off till 31/01/2027. Call +91 90000 00012.")
    assert nums == ["₹499", "20%", "31/01/2027", "91", "90000", "00012"]


def test_extract_numbers_decimal_and_thousands():
    assert extract_numbers("Pay ₹1,299.50 today") == ["₹1,299.50"]


def test_numbers_preserved_passes():
    assert check_numbers("Now just ₹499 for a 500 gram pack.",
                         "ఇప్పుడు 500 గ్రాముల ప్యాక్ కేవలం ₹499 మాత్రమే.") == []


def test_numbers_missing_flagged():
    issues = check_numbers("Get 20% off till 31/01/2027.", "20% తగ్గింపు")
    assert len(issues) == 1
    assert issues[0].code == "number_missing"
    assert "31/01/2027" in issues[0].message


def test_numbers_changed_value_flagged_as_missing_and_extra():
    issues = check_numbers("Only ₹499", "కేవలం ₹449")
    codes = sorted(i.code for i in issues)
    assert codes == ["number_extra", "number_missing"]


def test_numbers_native_digits_not_accepted_as_preserved():
    # Devanagari digits ४९९ are not an exact preservation of 499
    issues = check_numbers("Only ₹499", "सिर्फ़ ₹४९९")
    assert any(i.code == "number_missing" for i in issues)


def test_numbers_currency_symbol_must_match():
    issues = check_numbers("Only ₹499", "కేవలం Rs 499")
    assert any(i.code == "number_missing" and "₹499" in i.message for i in issues)


# ---------- glossary ----------

def test_glossary_keep_term_present_passes():
    assert check_glossary("Try Zentarra today", "Zentarra ను ప్రయత్నించండి", "te", GLOSSARY) == []


def test_glossary_keep_term_translated_is_flagged():
    issues = check_glossary("Try Zentarra today", "జెంటారా ను ప్రయత్నించండి", "te", GLOSSARY)
    assert issues and issues[0].code == "glossary_keep"


def test_glossary_fixed_translation_required():
    ok = check_glossary("Buy Millet Mix", "मिलेट मिक्स खरीदें", "hi", GLOSSARY)
    bad = check_glossary("Buy Millet Mix", "बाजरा मिश्रण खरीदें", "hi", GLOSSARY)
    assert ok == []
    assert bad and bad[0].code == "glossary_fixed"
    assert "मिलेट मिक्स" in bad[0].message


def test_glossary_term_absent_from_source_is_ignored():
    assert check_glossary("Order today", "ఈరోజే ఆర్డర్ చేయండి", "te", GLOSSARY) == []


def test_glossary_matching_is_case_insensitive_on_source():
    issues = check_glossary("zentarra rocks", "జెంటారా", "te", GLOSSARY)
    assert issues and issues[0].code == "glossary_keep"


# ---------- banned words ----------

def test_banned_word_in_target_or_back_translation():
    issues = check_banned_words(
        {"target": "100% guaranteed", "back_translation": "This is a guaranteed cure"},
        ["guaranteed", "cure"],
    )
    found = sorted((i.field, i.message.split("'")[1]) for i in issues)
    assert found == [("back_translation", "cure"), ("back_translation", "guaranteed"),
                     ("target", "guaranteed")]


def test_banned_word_whole_word_only():
    assert check_banned_words({"target": "cured meats"}, ["cure"]) == []


def test_banned_native_word_substring_match():
    issues = check_banned_words({"target": "यह गारंटी है"}, ["गारंटी"])
    assert issues and issues[0].code == "banned_word"


# ---------- length ----------

def test_length_limit_whatsapp():
    limit = FORMAT_LIMITS["whatsapp_message"]
    assert check_length("అ" * limit, "whatsapp_message") == []
    issues = check_length("అ" * (limit + 1), "whatsapp_message")
    assert issues and issues[0].code == "too_long"


def test_length_unknown_format_has_no_limit():
    assert check_length("x" * 5000, "unknown_format") == []


# ---------- aggregate ----------

def test_run_all_checks_returns_flat_issue_dicts():
    result = run_all_checks(
        source="Get 20% off on your first order.",
        target="మీ మొదటి order పై తగ్గింపు పొందండి.",
        back_translation="Get discount on your first order.",
        language="te",
        fmt="social_post",
        glossary=GLOSSARY,
        banned_words=[],
    )
    codes = {i["code"] for i in result}
    assert {"stray_latin", "number_missing"} <= codes
    assert all({"code", "check", "message", "severity"} <= set(i) for i in result)
