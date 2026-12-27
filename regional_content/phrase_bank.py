"""Built-in phrase bank for the offline demo provider.

Every Telugu / Hindi / Tamil string here is a MACHINE/DRAFT translation written by
an AI assistant and is listed in NATIVE_REVIEW.md. It needs native-speaker review
before any real use.

Each entry: a regex matched against the full English source line, and per language
a (target template, English back-translation template). Named groups become slots.
"""
from __future__ import annotations

import re

PHRASE_BANK: list[dict] = [
    {
        "id": "intro",
        "pattern": r"Introducing (?P<product>.+?)\.",
        "te": ("{product} ను పరిచయం చేస్తున్నాము.", "We are introducing {product}."),
        "hi": ("पेश है {product}।", "Presenting {product}."),
        "ta": ("{product} ஐ அறிமுகப்படுத்துகிறோம்.", "We are introducing {product}."),
    },
    {
        "id": "no_sugar",
        "pattern": r"Made with whole millets and no added sugar\.",
        "te": ("పూర్తి చిరుధాన్యాలతో, అదనపు చక్కెర లేకుండా తయారు చేయబడింది.",
               "Made with whole millets, without added sugar."),
        "hi": ("साबुत मोटे अनाज से बना, बिना अतिरिक्त चीनी के।",
               "Made from whole coarse grains, without extra sugar."),
        "ta": ("முழு சிறுதானியங்களால், கூடுதல் சர்க்கரை இல்லாமல் தயாரிக்கப்பட்டது.",
               "Made with whole millets, without added sugar."),
    },
    {
        "id": "price_pack",
        "pattern": r"Now just (?P<price>₹[0-9][0-9,.]*) for a (?P<grams>[0-9]+) gram pack\.",
        "te": ("ఇప్పుడు {grams} గ్రాముల ప్యాక్ కేవలం {price} మాత్రమే.",
               "Now a {grams} gram pack is only {price}."),
        "hi": ("अब {grams} ग्राम का पैक सिर्फ़ {price} में।", "Now a {grams} gram pack for just {price}."),
        "ta": ("இப்போது {grams} கிராம் பேக் வெறும் {price} மட்டுமே.", "Now a {grams} gram pack is just {price}."),
    },
    {
        "id": "first_order",
        "pattern": r"Get (?P<pct>[0-9]+)% off on your first order\.",
        "te": ("మీ మొదటి ఆర్డర్‌పై {pct}% తగ్గింపు పొందండి.", "Get a {pct}% discount on your first order."),
        "hi": ("अपने पहले ऑर्डर पर {pct}% की छूट पाएँ।", "Get a {pct}% discount on your first order."),
        "ta": ("உங்கள் முதல் ஆர்டரில் {pct}% தள்ளுபடி பெறுங்கள்.", "Get a {pct}% discount on your first order."),
    },
    {
        "id": "valid_till",
        "pattern": r"Offer valid till (?P<date>[0-9]{1,2}/[0-9]{1,2}/[0-9]{4})\.",
        "te": ("ఆఫర్ {date} వరకు చెల్లుతుంది.", "The offer is valid until {date}."),
        "hi": ("ऑफ़र {date} तक मान्य है।", "The offer is valid until {date}."),
        "ta": ("சலுகை {date} வரை செல்லுபடியாகும்.", "The offer is valid until {date}."),
    },
    {
        "id": "free_delivery",
        "pattern": r"Free home delivery on orders above (?P<amount>₹[0-9][0-9,.]*)\.",
        "te": ("{amount} పైబడిన ఆర్డర్లకు ఉచిత హోమ్ డెలివరీ.", "Free home delivery for orders above {amount}."),
        "hi": ("{amount} से ऊपर के ऑर्डर पर मुफ़्त होम डिलीवरी।", "Free home delivery on orders above {amount}."),
        "ta": ("{amount}க்கு மேற்பட்ட ஆர்டர்களுக்கு இலவச வீட்டு டெலிவரி.",
               "Free home delivery for orders above {amount}."),
    },
    {
        "id": "call_whatsapp",
        "pattern": r"Call or WhatsApp us at (?P<phone>\+?[0-9][0-9 ]*[0-9])\.",
        "te": ("{phone} కు కాల్ చేయండి లేదా WhatsApp చేయండి.", "Call or WhatsApp {phone}."),
        "hi": ("हमें {phone} पर कॉल या WhatsApp करें।", "Call or WhatsApp us at {phone}."),
        "ta": ("{phone} என்ற எண்ணில் எங்களை அழைக்கவும் அல்லது WhatsApp செய்யவும்.",
               "Call us or WhatsApp us at the number {phone}."),
    },
    {
        "id": "write_email",
        "pattern": r"Write to us at (?P<email>[^\s]+@[^\s]+?)\.",
        "te": ("{email} కు మాకు రాయండి.", "Write to us at {email}."),
        "hi": ("हमें {email} पर लिखें।", "Write to us at {email}."),
        "ta": ("{email} என்ற முகவரிக்கு எங்களுக்கு எழுதுங்கள்.", "Write to us at the address {email}."),
    },
    {
        "id": "order_today",
        "pattern": r"Order today!",
        "te": ("ఈరోజే ఆర్డర్ చేయండి!", "Order today itself!"),
        "hi": ("आज ही ऑर्डर करें!", "Order today itself!"),
        "ta": ("இன்றே ஆர்டர் செய்யுங்கள்!", "Order today itself!"),
    },
]

# Shown in place of a translation when the phrase bank has no match.
FALLBACK_MARKER = {
    "te": "[డెమో అనువాదం అందుబాటులో లేదు]",  # "[demo translation not available]"
    "hi": "[डेमो अनुवाद उपलब्ध नहीं]",          # "[demo translation not available]"
    "ta": "[டெமோ மொழிபெயர்ப்பு இல்லை]",        # "[no demo translation]"
}

_COMPILED = [(e, re.compile(r"\s*" + e["pattern"] + r"\s*$")) for e in PHRASE_BANK]


def lookup(source: str):
    """Return (entry, slots) for the first phrase-bank entry matching ``source``, or (None, {})."""
    for entry, rx in _COMPILED:
        m = rx.match(source)
        if m:
            return entry, m.groupdict()
    return None, {}
