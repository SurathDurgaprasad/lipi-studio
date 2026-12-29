# Native-speaker review list

**Total strings to review: 63.**

Every Telugu, Hindi and Tamil string in this project was written by an AI assistant, not by a native speaker. Each one below **needs native-speaker review** before it is used for anything real. The app shows a "Machine/draft translation, needs native review" badge on every line until a reviewer approves it, but approval in the app is not a substitute for a fluent reviewer checking the strings below.

`{slot}` marks a value filled in from the brief (a product name, price, date, phone number or email). The English meaning is the intended meaning; a native speaker should confirm the text actually says it, and that the register suits the brief's tone.

How to review: check meaning, grammar, spelling, register and script; then mark the status column (for example `ok`, or your corrected text). The test `tests/test_native_review.py` fails if a phrase-bank, fallback, glossary or UI-label string is missing from this file.

## 1. Demo phrase bank (`regional_content/phrase_bank.py`)

| # | Where | Language | Text | English meaning | Status |
|---|---|---|---|---|---|
| 1 | phrase `intro` | Telugu | {product} ను పరిచయం చేస్తున్నాము. | We are introducing {product}. | needs native-speaker review |
| 2 | phrase `intro` | Hindi | पेश है {product}। | Presenting {product}. | needs native-speaker review |
| 3 | phrase `intro` | Tamil | {product} ஐ அறிமுகப்படுத்துகிறோம். | We are introducing {product}. | needs native-speaker review |
| 4 | phrase `no_sugar` | Telugu | పూర్తి చిరుధాన్యాలతో, అదనపు చక్కెర లేకుండా తయారు చేయబడింది. | Made with whole millets, without added sugar. | needs native-speaker review |
| 5 | phrase `no_sugar` | Hindi | साबुत मोटे अनाज से बना, बिना अतिरिक्त चीनी के। | Made from whole coarse grains, without extra sugar. | needs native-speaker review |
| 6 | phrase `no_sugar` | Tamil | முழு சிறுதானியங்களால், கூடுதல் சர்க்கரை இல்லாமல் தயாரிக்கப்பட்டது. | Made with whole millets, without added sugar. | needs native-speaker review |
| 7 | phrase `price_pack` | Telugu | ఇప్పుడు {grams} గ్రాముల ప్యాక్ కేవలం {price} మాత్రమే. | Now a {grams} gram pack is only {price}. | needs native-speaker review |
| 8 | phrase `price_pack` | Hindi | अब {grams} ग्राम का पैक सिर्फ़ {price} में। | Now a {grams} gram pack for just {price}. | needs native-speaker review |
| 9 | phrase `price_pack` | Tamil | இப்போது {grams} கிராம் பேக் வெறும் {price} மட்டுமே. | Now a {grams} gram pack is just {price}. | needs native-speaker review |
| 10 | phrase `first_order` | Telugu | మీ మొదటి ఆర్డర్‌పై {pct}% తగ్గింపు పొందండి. | Get a {pct}% discount on your first order. | needs native-speaker review |
| 11 | phrase `first_order` | Hindi | अपने पहले ऑर्डर पर {pct}% की छूट पाएँ। | Get a {pct}% discount on your first order. | needs native-speaker review |
| 12 | phrase `first_order` | Tamil | உங்கள் முதல் ஆர்டரில் {pct}% தள்ளுபடி பெறுங்கள். | Get a {pct}% discount on your first order. | needs native-speaker review |
| 13 | phrase `valid_till` | Telugu | ఆఫర్ {date} వరకు చెల్లుతుంది. | The offer is valid until {date}. | needs native-speaker review |
| 14 | phrase `valid_till` | Hindi | ऑफ़र {date} तक मान्य है। | The offer is valid until {date}. | needs native-speaker review |
| 15 | phrase `valid_till` | Tamil | சலுகை {date} வரை செல்லுபடியாகும். | The offer is valid until {date}. | needs native-speaker review |
| 16 | phrase `free_delivery` | Telugu | {amount} పైబడిన ఆర్డర్లకు ఉచిత హోమ్ డెలివరీ. | Free home delivery for orders above {amount}. | needs native-speaker review |
| 17 | phrase `free_delivery` | Hindi | {amount} से ऊपर के ऑर्डर पर मुफ़्त होम डिलीवरी। | Free home delivery on orders above {amount}. | needs native-speaker review |
| 18 | phrase `free_delivery` | Tamil | {amount}க்கு மேற்பட்ட ஆர்டர்களுக்கு இலவச வீட்டு டெலிவரி. | Free home delivery for orders above {amount}. | needs native-speaker review |
| 19 | phrase `call_whatsapp` | Telugu | {phone} కు కాల్ చేయండి లేదా WhatsApp చేయండి. | Call or WhatsApp {phone}. | needs native-speaker review |
| 20 | phrase `call_whatsapp` | Hindi | हमें {phone} पर कॉल या WhatsApp करें। | Call or WhatsApp us at {phone}. | needs native-speaker review |
| 21 | phrase `call_whatsapp` | Tamil | {phone} என்ற எண்ணில் எங்களை அழைக்கவும் அல்லது WhatsApp செய்யவும். | Call us or WhatsApp us at the number {phone}. | needs native-speaker review |
| 22 | phrase `write_email` | Telugu | {email} కు మాకు రాయండి. | Write to us at {email}. | needs native-speaker review |
| 23 | phrase `write_email` | Hindi | हमें {email} पर लिखें। | Write to us at {email}. | needs native-speaker review |
| 24 | phrase `write_email` | Tamil | {email} என்ற முகவரிக்கு எங்களுக்கு எழுதுங்கள். | Write to us at the address {email}. | needs native-speaker review |
| 25 | phrase `order_today` | Telugu | ఈరోజే ఆర్డర్ చేయండి! | Order today itself! | needs native-speaker review |
| 26 | phrase `order_today` | Hindi | आज ही ऑर्डर करें! | Order today itself! | needs native-speaker review |
| 27 | phrase `order_today` | Tamil | இன்றே ஆர்டர் செய்யுங்கள்! | Order today itself! | needs native-speaker review |

## 2. Demo fallback markers (shown when the phrase bank has no match)

| # | Where | Language | Text | English meaning | Status |
|---|---|---|---|---|---|
| 28 | fallback marker | Telugu | [డెమో అనువాదం అందుబాటులో లేదు] | [demo translation not available] | needs native-speaker review |
| 29 | fallback marker | Hindi | [डेमो अनुवाद उपलब्ध नहीं] | [demo translation not available] | needs native-speaker review |
| 30 | fallback marker | Tamil | [டெமோ மொழிபெயர்ப்பு இல்லை] | [no demo translation] | needs native-speaker review |

## 3. UI labels (language tabs, export headings)

| # | Where | Language | Text | English meaning | Status |
|---|---|---|---|---|---|
| 31 | language name | Telugu | తెలుగు | Telugu (name of the language) | needs native-speaker review |
| 32 | language name | Hindi | हिन्दी | Hindi (name of the language) | needs native-speaker review |
| 33 | language name | Tamil | தமிழ் | Tamil (name of the language) | needs native-speaker review |

## 4. Sample brief glossary and sample export (`examples/`)

| # | Where | Language | Text | English meaning | Status |
|---|---|---|---|---|---|
| 34 | glossary fixed translation | Telugu | మిల్లెట్ మిక్స్ | "Millet Mix" (transliterated) | needs native-speaker review |
| 35 | glossary fixed translation | Hindi | मिलेट मिक्स | "Millet Mix" (transliterated) | needs native-speaker review |
| 36 | glossary fixed translation | Tamil | மில்லட் மிக்ஸ் | "Millet Mix" (transliterated) | needs native-speaker review |
| 37 | sample export edit of ta-2 (also used in the e2e test) | Tamil | முழு சிறுதானியங்களால் செய்யப்பட்டது, கூடுதல் சர்க்கரை இல்லை. | Made from whole millets, no added sugar. | needs native-speaker review |
| 38 | sample export reviewer comment on hi-2 | Hindi | मोटे अनाज | coarse grains (millets) | needs native-speaker review |
| 39 | sample export reviewer comment on hi-2 | Hindi | मिलेट्स | millets (English word transliterated) | needs native-speaker review |

## 5. Test fixtures (`tests/`)

These strings exist only to exercise the checks. Several are **deliberately wrong** (marked) so a check has something to catch; they must never be used as real copy. Test strings that repeat a phrase-bank entry are not listed again.

| # | Where | Language | Text | English meaning | Status |
|---|---|---|---|---|---|
| 40 | test_api.py | Hindi | बिना चीनी, 100% guaranteed | without sugar, 100% guaranteed (deliberately wrong: Latin + banned word + extra number) | needs native-speaker review |
| 41 | test_checks.py | Telugu | ఈరోజే order చేయండి! | Do the order today! (deliberately wrong: stray English word) | needs native-speaker review |
| 42 | test_checks.py | Telugu | Zentarra ను WhatsApp చేయండి. | WhatsApp Zentarra. | needs native-speaker review |
| 43 | test_checks.py | Telugu | ఈరోజే आज చేయండి | Today [Hindi: today] do it (deliberately wrong: mixes Telugu and Devanagari) | needs native-speaker review |
| 44 | test_checks.py | Telugu | ఈరోజే ఆర్డర్ చేయండి। | Order today. (ends with a danda) | needs native-speaker review |
| 45 | test_checks.py | Telugu | 20% తగ్గింపు | 20% discount | needs native-speaker review |
| 46 | test_checks.py | Telugu | కేవలం ₹449 | only ₹449 (deliberately wrong price) | needs native-speaker review |
| 47 | test_checks.py | Hindi | सिर्फ़ ₹४९९ | only ₹499 written in Devanagari digits (deliberately not exact) | needs native-speaker review |
| 48 | test_checks.py | Telugu | కేవలం Rs 499 | only Rs 499 (deliberately wrong currency form) | needs native-speaker review |
| 49 | test_checks.py | Telugu | Zentarra ను ప్రయత్నించండి | Try Zentarra | needs native-speaker review |
| 50 | test_checks.py | Telugu | జెంటారా ను ప్రయత్నించండి | Try Zentarra, brand transliterated (deliberately wrong: brand must stay in English) | needs native-speaker review |
| 51 | test_checks.py | Hindi | मिलेट मिक्स खरीदें | Buy Millet Mix | needs native-speaker review |
| 52 | test_checks.py | Hindi | बाजरा मिश्रण खरीदें | Buy pearl-millet mixture (deliberately wrong: ignores the fixed glossary term) | needs native-speaker review |
| 53 | test_checks.py | Hindi | यह गारंटी है | This is a guarantee | needs native-speaker review |
| 54 | test_checks.py | Hindi | गारंटी | guarantee (used as a banned word) | needs native-speaker review |
| 55 | test_checks.py | Telugu | అ | Telugu letter 'a' (length filler) | needs native-speaker review |
| 56 | test_checks.py | Telugu | మీ మొదటి order పై తగ్గింపు పొందండి. | Get a discount on your first order (deliberately wrong: English word, number missing) | needs native-speaker review |
| 57 | test_review.py | Telugu | ఇది order | This is order (deliberately wrong: English word) | needs native-speaker review |
| 58 | test_review.py | Telugu | మార్పు | change | needs native-speaker review |
| 59 | test_review.py | Telugu | ఇప్పుడే ఆర్డర్ చేయండి | Order right now | needs native-speaker review |

## 6. Web page lettering (`regional_content/static/`)

The review desk's opening screen also shows three sample lines (a product fact, the price line and the call to action)
for the sample brief. They are the demo phrase-bank rows above with the brief's values filled in, so they are not
listed again.

| # | Where | Language | Text | English meaning | Status |
|---|---|---|---|---|---|
| 60 | brand mark in the page header | Telugu | లి | "li", first syllable of lipi (script) | needs native-speaker review |
| 61 | large letter on the opening screen | Telugu | అ | the letter 'a' | needs native-speaker review |
| 62 | large letter on the opening screen | Hindi | अ | the letter 'a' | needs native-speaker review |
| 63 | large letter on the opening screen | Tamil | அ | the letter 'a' | needs native-speaker review |
