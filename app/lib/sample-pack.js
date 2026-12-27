// The hand-written sample pack for the demo.
// Business: Ammamma's Millet Kitchen, Vijayawada (fictional).
//
// Every target-language line was written by hand for this demo, not by a model.
// "confidence" is the writer's own judgement:
//   "good"  - written with care, still needs a native speaker's read before publishing
//   "check" - a specific doubt is named in notes; a native speaker must confirm it
// back_en is a literal reading of the target text, kept separate from the English
// source so a reviewer can see where the meaning drifted.

export const SAMPLE_BRIEF = {
  business: "Ammamma's Millet Kitchen",
  city: "Vijayawada",
  sells: "Small-batch millet snacks: ragi laddus, jowar murukku and foxtail millet upma mix.",
  audience: "Families in Andhra Pradesh and Telangana who buy festival gifts. Delivery only within AP and Telangana.",
  campaign: "Sankranti gift box: ragi jaggery laddus, jowar murukku and foxtail millet upma mix for ₹799. Order on WhatsApp by 10 January.",
  facts: "Laddu box of 12 ₹349. Jowar murukku 250 g ₹149. Upma mix 500 g ₹199, cooks in about 10 minutes. No maida, no refined sugar in the laddus.",
  tone: "warm",
  keep_english: "Ammamma's Millet Kitchen, WhatsApp, GIFT",
  avoid: "Health claims (no 'healthy', 'diabetic friendly', 'weight loss').",
  languages: ["te", "hi", "ta"],
  types: ["social", "blog", "product", "whatsapp"],
  source: "",
};

export const SAMPLE_PACK = {
  id: "ammammas-sankranti-2027",
  business: "Ammamma's Millet Kitchen",
  written_by: "hand (demo sample)",
  languages: ["te", "hi", "ta"],
  pack_notes: [
    "Tamil copy says Pongal, not Sankranti, because that is the name Tamil speakers use for the same festival. Confirm you want that.",
    "The brief says delivery is only within Andhra Pradesh and Telangana. The Tamil posts suit Tamil speakers living there. Don't boost them to Tamil Nadu until delivery reaches it.",
    "Hindi copy uses नानी (nani) for grandmother in running text, and keeps the brand name Ammamma's as it is.",
    "[name] and [date] in the WhatsApp confirmation are placeholders your order system fills in.",
    "No health claims were added. 'No maida, no refined sugar' comes from your brief; keep it only if it is true for every batch.",
  ],
  items: [
    {
      id: "post-giftbox",
      kind: "social",
      title: "Instagram / Facebook post: gift box launch",
      source_en:
        "This Sankranti, gift something made the way Ammamma made it. Our gift box has ragi jaggery laddus, jowar murukku and foxtail millet upma mix. ₹799. Order on WhatsApp by 10 January.",
      out: {
        te: {
          text:
            "ఈ సంక్రాంతికి అమ్మమ్మ చేతి రుచిని కానుకగా ఇవ్వండి. మా గిఫ్ట్ బాక్స్‌లో రాగి బెల్లం లడ్డూలు, జొన్న మురుకులు, కొర్రల ఉప్మా మిక్స్ ఉన్నాయి. ₹799. జనవరి 10 లోపు WhatsAppలో ఆర్డర్ చేయండి.\n#సంక్రాంతి #చిరుధాన్యాలు #AmmammasMilletKitchen",
          back_en:
            "This Sankranti, give Grandma's home-cooked taste (literally 'the taste of Grandma's hand') as a gift. Our gift box has ragi jaggery laddus, jowar murukulu and foxtail millet (korralu) upma mix. ₹799. Order on WhatsApp before 10 January.",
          confidence: "good",
          notes: ["'చేతి రుచి' (taste of the hand) is the everyday Telugu way to say home cooking; it replaces the English 'made the way Ammamma made it'."],
        },
        hi: {
          text:
            "इस संक्रांति, तोहफ़े में दीजिए नानी के हाथों जैसा स्वाद। हमारे गिफ़्ट बॉक्स में हैं रागी-गुड़ के लड्डू, ज्वार मुरुक्कु और कंगनी (फॉक्सटेल मिलेट) उपमा मिक्स। ₹799. 10 जनवरी तक WhatsApp पर ऑर्डर करें।\n#मकरसंक्रांति #मिलेट #AmmammasMilletKitchen",
          back_en:
            "This Sankranti, give as a gift a taste like Grandma's (nani's) hands. Our gift box has ragi-jaggery laddus, jowar murukku and kangni (foxtail millet) upma mix. ₹799. Order on WhatsApp by 10 January.",
          confidence: "good",
          notes: ["North Indian readers may know the festival as Makar Sankranti or Lohri; the hashtag uses Makar Sankranti."],
        },
        ta: {
          text:
            "இந்த பொங்கலுக்கு, பாட்டி கை மணத்தைப் பரிசாகக் கொடுங்கள். எங்கள் பரிசுப் பெட்டியில் கேழ்வரகு வெல்ல லட்டு, சோள முறுக்கு, தினை உப்புமா மிக்ஸ் உள்ளன. ₹799. ஜனவரி 10-க்குள் WhatsApp-இல் ஆர்டர் செய்யுங்கள்.\n#பொங்கல் #சிறுதானியம் #AmmammasMilletKitchen",
          back_en:
            "This Pongal, give Grandma's home-cooking aroma (literally 'the fragrance of Grandma's hand') as a gift. Our gift box has ragi (kezhvaragu) jaggery laddu, jowar (cholam) murukku and foxtail millet (thinai) upma mix. ₹799. Order on WhatsApp by 10 January.",
          confidence: "check",
          notes: [
            "Festival renamed to Pongal for Tamil readers.",
            "'கேழ்வரகு வெல்ல லட்டு' is understandable but a native speaker may prefer 'ராகி லட்டு', which is what many shops print.",
          ],
        },
      },
    },
    {
      id: "post-laddu",
      kind: "social",
      title: "Instagram / Facebook post: what goes into the laddu",
      source_en:
        "Ragi, jaggery, ghee and a little cardamom. That's all that goes into our ragi laddus. No maida, no refined sugar. Box of 12, ₹349.",
      out: {
        te: {
          text:
            "రాగి పిండి, బెల్లం, నెయ్యి, కొంచెం యాలకులు. మా రాగి లడ్డూల్లో వేసేది ఇంతే. మైదా లేదు, రిఫైన్డ్ చక్కెర లేదు. 12 లడ్డూల బాక్స్, ₹349.",
          back_en:
            "Ragi flour, jaggery, ghee, a little cardamom. This is all we put in our ragi laddus. No maida, no refined sugar. Box of 12 laddus, ₹349.",
          confidence: "good",
          notes: [],
        },
        hi: {
          text:
            "रागी, गुड़, घी और थोड़ी-सी इलायची। हमारे रागी लड्डू में बस इतना ही जाता है। न मैदा, न रिफ़ाइंड चीनी। 12 लड्डू का डिब्बा, ₹349.",
          back_en:
            "Ragi, jaggery, ghee and a little cardamom. Only this much goes into our ragi laddus. No maida, no refined sugar. A box of 12 laddus, ₹349.",
          confidence: "good",
          notes: [],
        },
        ta: {
          text:
            "கேழ்வரகு, வெல்லம், நெய், கொஞ்சம் ஏலக்காய். எங்கள் கேழ்வரகு லட்டில் சேர்ப்பது இவ்வளவுதான். மைதா இல்லை, சுத்திகரிக்கப்பட்ட சர்க்கரை இல்லை. 12 லட்டு கொண்ட பெட்டி, ₹349.",
          back_en:
            "Ragi, jaggery, ghee, a little cardamom. This is all we add to our ragi laddu. No maida, no purified (refined) sugar. A box containing 12 laddus, ₹349.",
          confidence: "check",
          notes: ["'சுத்திகரிக்கப்பட்ட சர்க்கரை' is the formal word for refined sugar. On a post, 'வெள்ளை சர்க்கரை இல்லை' (no white sugar) may sound more natural; ask a native speaker."],
        },
      },
    },
    {
      id: "blog-sankranti",
      kind: "blog",
      title: "Short blog article: three millet snacks for the festival",
      source_en:
        "Three millet snacks for your Sankranti table\n\nWhen we were children, Ammamma kept ragi laddus in a steel box on the top shelf. We started Ammamma's Millet Kitchen in Vijayawada to make those snacks again, in small batches, with the same simple ingredients.\n\nThis Sankranti we have put our three favourites in one gift box. The ragi laddus are made with jaggery and ghee. The jowar murukku is crisp and lightly spiced. The foxtail millet upma mix cooks in about 10 minutes.\n\nThe gift box costs ₹799 and we deliver across Andhra Pradesh and Telangana. Order on WhatsApp by 10 January so it reaches you before the festival.",
      out: {
        te: {
          text:
            "సంక్రాంతి పండుగకు మూడు చిరుధాన్యాల స్నాక్స్\n\nమా చిన్నప్పుడు అమ్మమ్మ పై అల్మారాలో ఒక స్టీల్ డబ్బాలో రాగి లడ్డూలు దాచి పెట్టేది. అవే స్నాక్స్‌ని మళ్ళీ, చిన్న చిన్న బ్యాచ్‌లలో, అవే సాదా పదార్థాలతో చేయాలని విజయవాడలో Ammamma's Millet Kitchen మొదలుపెట్టాం.\n\nఈ సంక్రాంతికి మాకు ఇష్టమైన మూడింటిని ఒకే గిఫ్ట్ బాక్స్‌లో పెట్టాం. రాగి లడ్డూలను బెల్లం, నెయ్యితో చేస్తాం. జొన్న మురుకులు కరకరలాడుతూ, కొంచెం కారంగా ఉంటాయి. కొర్రల ఉప్మా మిక్స్ దాదాపు 10 నిమిషాల్లో ఉడికిపోతుంది.\n\nగిఫ్ట్ బాక్స్ ధర ₹799. ఆంధ్రప్రదేశ్, తెలంగాణ అంతటా డెలివరీ చేస్తాం. పండుగ ముందే మీకు చేరాలంటే జనవరి 10 లోపు WhatsAppలో ఆర్డర్ చేయండి.",
          back_en:
            "Three millet snacks for the Sankranti festival\n\nWhen we were small, Ammamma used to keep ragi laddus hidden away in a steel box on the top shelf. We started Ammamma's Millet Kitchen in Vijayawada to make those same snacks again, in small batches, with the same plain ingredients.\n\nThis Sankranti we have put three that we love into one gift box. We make the ragi laddus with jaggery and ghee. The jowar murukulu are crunchy and a little spicy. The foxtail millet upma mix cooks in about 10 minutes.\n\nThe gift box price is ₹799. We deliver all over Andhra Pradesh and Telangana. If you want it to reach you before the festival, order on WhatsApp before 10 January.",
          confidence: "good",
          notes: ["'దాచి పెట్టేది' adds 'hidden away', a small warm touch that is not in the English. Remove it if you want a strict translation."],
        },
        hi: {
          text:
            "संक्रांति की थाली के लिए तीन मिलेट स्नैक्स\n\nबचपन में अम्मम्मा, यानी हमारी नानी, ऊपर वाली शेल्फ़ पर स्टील के डिब्बे में रागी के लड्डू रखती थीं। हमने विजयवाड़ा में Ammamma's Millet Kitchen इसीलिए शुरू किया, ताकि वही स्नैक्स फिर से, छोटे-छोटे बैच में और उन्हीं सीधी-सादी चीज़ों से बना सकें।\n\nइस संक्रांति हमने अपनी तीन पसंदीदा चीज़ें एक गिफ़्ट बॉक्स में रखी हैं। रागी लड्डू गुड़ और घी से बनते हैं। ज्वार मुरुक्कु कुरकुरी और हल्की मसालेदार है। कंगनी उपमा मिक्स लगभग 10 मिनट में पक जाता है।\n\nगिफ़्ट बॉक्स की कीमत ₹799 है और हम पूरे आंध्र प्रदेश और तेलंगाना में डिलीवरी करते हैं। 10 जनवरी तक WhatsApp पर ऑर्डर करें, ताकि त्योहार से पहले यह आप तक पहुँच जाए।",
          back_en:
            "Three millet snacks for the Sankranti thali\n\nIn our childhood Ammamma, that is our nani (maternal grandmother), kept ragi laddus in a steel box on the upper shelf. That is why we started Ammamma's Millet Kitchen in Vijayawada, so we could make the same snacks again, in small batches and with the same simple things.\n\nThis Sankranti we have put our three favourite things in one gift box. The ragi laddus are made from jaggery and ghee. The jowar murukku is crunchy and lightly spiced. The kangni upma mix cooks in about 10 minutes.\n\nThe gift box costs ₹799 and we deliver throughout Andhra Pradesh and Telangana. Order on WhatsApp by 10 January so that it reaches you before the festival.",
          confidence: "good",
          notes: ["'थाली' (festive plate) replaces 'table', which is not how a Hindi reader pictures a festival meal."],
        },
        ta: {
          text:
            "பொங்கல் விருந்துக்கு மூன்று சிறுதானிய ஸ்நாக்ஸ்\n\nநாங்கள் சிறுவர்களாக இருந்தபோது, பாட்டி மேல் அலமாரியில் ஒரு எவர்சில்வர் டப்பாவில் கேழ்வரகு லட்டுகளை வைத்திருப்பார். அதே ஸ்நாக்ஸை மீண்டும், சிறிய அளவில், அதே எளிய பொருட்களைக் கொண்டு செய்வதற்காக விஜயவாடாவில் Ammamma's Millet Kitchen-ஐத் தொடங்கினோம்.\n\nஇந்த பொங்கலுக்கு எங்களுக்குப் பிடித்த மூன்றையும் ஒரே பரிசுப் பெட்டியில் வைத்திருக்கிறோம். கேழ்வரகு லட்டு வெல்லமும் நெய்யும் சேர்த்து செய்யப்படுகிறது. சோள முறுக்கு மொறுமொறுப்பாகவும் லேசான காரத்துடனும் இருக்கும். தினை உப்புமா மிக்ஸ் சுமார் 10 நிமிடங்களில் வெந்துவிடும்.\n\nபரிசுப் பெட்டியின் விலை ₹799. ஆந்திரப் பிரதேசம், தெலங்கானா முழுவதும் டெலிவரி செய்கிறோம். பண்டிகைக்கு முன்பே உங்களுக்கு வந்து சேர, ஜனவரி 10-க்குள் WhatsApp-இல் ஆர்டர் செய்யுங்கள்.",
          back_en:
            "Three millet snacks for the Pongal feast\n\nWhen we were children, Grandma (paati) kept ragi laddus in an 'eversilver' (steel) tin on the upper shelf. We started Ammamma's Millet Kitchen in Vijayawada to make the same snacks again, in small quantities, using the same simple ingredients.\n\nThis Pongal we have kept all three of our favourites in one gift box. The ragi laddu is made with jaggery and ghee. The jowar murukku is crisp and mildly spicy. The foxtail millet upma mix cooks in about 10 minutes.\n\nThe price of the gift box is ₹799. We deliver all over Andhra Pradesh and Telangana. To reach you before the festival, order on WhatsApp by 10 January.",
          confidence: "check",
          notes: [
            "'சிறிய அளவில்' (in small quantities) stands in for 'small batches'; a native speaker may prefer a different phrase.",
            "This article tells Tamil readers that delivery is only in AP and Telangana. That is accurate, but check it fits where you plan to post.",
          ],
        },
      },
    },
    {
      id: "product-laddu",
      kind: "product",
      title: "Product description: Ragi Jaggery Laddu",
      source_en: "Soft laddus made with ragi flour, jaggery, ghee and cardamom. Box of 12, ₹349.",
      out: {
        te: {
          text: "రాగి పిండి, బెల్లం, నెయ్యి, యాలకులతో చేసిన మెత్తని లడ్డూలు. 12 లడ్డూల బాక్స్, ₹349.",
          back_en: "Soft laddus made with ragi flour, jaggery, ghee and cardamom. Box of 12 laddus, ₹349.",
          confidence: "good",
          notes: [],
        },
        hi: {
          text: "रागी के आटे, गुड़, घी और इलायची से बने नरम लड्डू। 12 लड्डू का डिब्बा, ₹349.",
          back_en: "Soft laddus made from ragi flour, jaggery, ghee and cardamom. A box of 12 laddus, ₹349.",
          confidence: "good",
          notes: [],
        },
        ta: {
          text: "கேழ்வரகு மாவு, வெல்லம், நெய், ஏலக்காய் சேர்த்து செய்த மென்மையான லட்டுகள். 12 லட்டு கொண்ட பெட்டி, ₹349.",
          back_en: "Soft laddus made by adding ragi flour, jaggery, ghee and cardamom. A box containing 12 laddus, ₹349.",
          confidence: "good",
          notes: [],
        },
      },
    },
    {
      id: "product-murukku",
      kind: "product",
      title: "Product description: Jowar Murukku",
      source_en: "Crisp murukku made with jowar flour, sesame and cumin, fried in groundnut oil. 250 g pack, ₹149.",
      out: {
        te: {
          text: "జొన్న పిండి, నువ్వులు, జీలకర్రతో చేసి, వేరుశెనగ నూనెలో వేయించిన కరకరలాడే మురుకులు. 250 గ్రాముల ప్యాక్, ₹149.",
          back_en: "Crunchy murukulu made with jowar flour, sesame and cumin and fried in groundnut oil. 250 gram pack, ₹149.",
          confidence: "good",
          notes: [],
        },
        hi: {
          text: "ज्वार के आटे, तिल और जीरे से बनी कुरकुरी मुरुक्कु, मूँगफली के तेल में तली हुई। 250 ग्राम पैक, ₹149.",
          back_en: "Crunchy murukku made of jowar flour, sesame and cumin, fried in groundnut oil. 250 gram pack, ₹149.",
          confidence: "check",
          notes: ["Hindi readers may not know the word murukku. Consider adding 'चकली जैसी' (like chakli) after it."],
        },
        ta: {
          text: "சோள மாவு, எள், சீரகம் சேர்த்து, கடலை எண்ணெயில் பொரித்த மொறுமொறுப்பான முறுக்கு. 250 கிராம் பாக்கெட், ₹149.",
          back_en: "Crisp murukku made with jowar flour, sesame and cumin, fried in groundnut oil. 250 gram packet, ₹149.",
          confidence: "check",
          notes: ["In parts of Tamil Nadu 'சோளம்' can also mean maize. 'வெள்ளைச் சோளம்' (white jowar) removes the doubt; confirm with a native speaker."],
        },
      },
    },
    {
      id: "product-upma",
      kind: "product",
      title: "Product description: Foxtail Millet Upma Mix",
      source_en:
        "Roasted foxtail millet rava with curry leaves, mustard and chana dal. Cook with water for about 10 minutes. 500 g, ₹199.",
      out: {
        te: {
          text: "వేయించిన కొర్ర రవ్వ, కరివేపాకు, ఆవాలు, శనగపప్పు. నీళ్ళు పోసి దాదాపు 10 నిమిషాలు ఉడికించండి. 500 గ్రాములు, ₹199.",
          back_en: "Roasted foxtail millet rava, curry leaves, mustard seeds, chana dal. Pour in water and cook for about 10 minutes. 500 grams, ₹199.",
          confidence: "good",
          notes: [],
        },
        hi: {
          text: "भुनी हुई कंगनी रवा, करी पत्ता, राई और चना दाल। पानी डालकर लगभग 10 मिनट पकाएँ। 500 ग्राम, ₹199.",
          back_en: "Roasted kangni rava, curry leaves, mustard seeds and chana dal. Add water and cook for about 10 minutes. 500 grams, ₹199.",
          confidence: "good",
          notes: [],
        },
        ta: {
          text: "வறுத்த தினை ரவை, கறிவேப்பிலை, கடுகு, கடலைப் பருப்பு. தண்ணீர் சேர்த்து சுமார் 10 நிமிடம் வேகவையுங்கள். 500 கிராம், ₹199.",
          back_en: "Roasted foxtail millet rava, curry leaves, mustard seeds, chana dal. Add water and cook for about 10 minutes. 500 grams, ₹199.",
          confidence: "good",
          notes: [],
        },
      },
    },
    {
      id: "wa-broadcast",
      kind: "whatsapp",
      title: "WhatsApp broadcast: gift box is ready",
      source_en:
        "Namaste! Our Sankranti gift box is ready: ragi laddus, jowar murukku and foxtail millet upma mix, ₹799. Reply GIFT to order. Orders close on 10 January.",
      out: {
        te: {
          text:
            "నమస్కారం! మా సంక్రాంతి గిఫ్ట్ బాక్స్ సిద్ధం: రాగి లడ్డూలు, జొన్న మురుకులు, కొర్రల ఉప్మా మిక్స్, ₹799. ఆర్డర్ చేయడానికి GIFT అని రిప్లై ఇవ్వండి. ఆర్డర్లు జనవరి 10న ముగుస్తాయి.",
          back_en:
            "Namaskaram! Our Sankranti gift box is ready: ragi laddus, jowar murukulu, foxtail millet upma mix, ₹799. To order, reply 'GIFT'. Orders end on 10 January.",
          confidence: "good",
          notes: [],
        },
        hi: {
          text:
            "नमस्ते! हमारा संक्रांति गिफ़्ट बॉक्स तैयार है: रागी लड्डू, ज्वार मुरुक्कु और कंगनी उपमा मिक्स, ₹799. ऑर्डर करने के लिए GIFT लिखकर जवाब दें। ऑर्डर 10 जनवरी को बंद होंगे।",
          back_en:
            "Namaste! Our Sankranti gift box is ready: ragi laddus, jowar murukku and kangni upma mix, ₹799. To order, reply by writing GIFT. Orders will close on 10 January.",
          confidence: "good",
          notes: [],
        },
        ta: {
          text:
            "வணக்கம்! எங்கள் பொங்கல் பரிசுப் பெட்டி தயார்: கேழ்வரகு லட்டு, சோள முறுக்கு, தினை உப்புமா மிக்ஸ், ₹799. ஆர்டர் செய்ய GIFT என்று பதில் அனுப்புங்கள். ஆர்டர்கள் ஜனவரி 10 அன்று முடிவடையும்.",
          back_en:
            "Vanakkam! Our Pongal gift box is ready: ragi laddu, jowar murukku, foxtail millet upma mix, ₹799. To order, send the reply 'GIFT'. Orders end on 10 January.",
          confidence: "good",
          notes: [],
        },
      },
    },
    {
      id: "wa-confirm",
      kind: "whatsapp",
      title: "WhatsApp message: order confirmed",
      source_en:
        "Thank you, [name]. Your gift box order is confirmed. We will send it on [date] and share the tracking link here.",
      out: {
        te: {
          text: "ధన్యవాదాలు, [name]. మీ గిఫ్ట్ బాక్స్ ఆర్డర్ కన్ఫర్మ్ అయింది. [date]న పంపిస్తాం, ట్రాకింగ్ లింక్ ఇక్కడే షేర్ చేస్తాం.",
          back_en: "Thank you, [name]. Your gift box order is confirmed. We will send it on [date] and share the tracking link right here.",
          confidence: "good",
          notes: ["Keep [name] and [date] as they are; your order system fills them in."],
        },
        hi: {
          text: "धन्यवाद, [name]। आपका गिफ़्ट बॉक्स ऑर्डर कन्फ़र्म हो गया है। हम इसे [date] को भेजेंगे और ट्रैकिंग लिंक यहीं भेज देंगे।",
          back_en: "Thank you, [name]. Your gift box order has been confirmed. We will send it on [date] and will send the tracking link right here.",
          confidence: "good",
          notes: ["Keep [name] and [date] as they are; your order system fills them in."],
        },
        ta: {
          text: "நன்றி, [name]. உங்கள் பரிசுப் பெட்டி ஆர்டர் உறுதி செய்யப்பட்டது. [date] அன்று அனுப்புவோம், டிராக்கிங் லிங்கை இங்கேயே பகிர்வோம்.",
          back_en: "Thank you, [name]. Your gift box order has been confirmed. We will send it on [date] and share the tracking link right here.",
          confidence: "good",
          notes: ["Keep [name] and [date] as they are; your order system fills them in."],
        },
      },
    },
  ],
};
