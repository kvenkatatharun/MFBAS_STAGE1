/**
 * MFBAS AI ChatBot - Multi-lingual Voice & Text Assistant
 * Languages: English, Telugu, Hindi, Tamil
 * Features: Speech Recognition, Text-to-Speech, Context Awareness
 */

// ChatBot Configuration
const ChatBot = {
    element: null,
    isOpen: false,
    currentLanguage: 'en',
    recognition: null,
    isListening: false,
    
    // STOP/RESUME State Management
    isPaused: false,
    pausedActivities: {
        speechRecognition: false,
        textToSpeech: false,
        messageProcessing: false
    },
    lastActivity: null,
    
    // Language configurations
    languages: {
        en: { name: 'English', code: 'en-US' },
        te: { name: 'Telugu', code: 'te-IN' },
        hi: { name: 'Hindi', code: 'hi-IN' },
        ta: { name: 'Tamil', code: 'ta-IN' }
    },
    
    // Knowledge base for MFBAS
    knowledgeBase: {
        emojis: {
            happy: ['😊', '😄', '🎉', '✨', '👍'],
            thinking: ['🤔', '💭', '🧐'],
            greeting: ['👋', '🙏', '😊'],
            warning: ['⚠️', '🚫', '❌'],
            success: ['✅', '✔️', '🎯', '⭐'],
            help: ['ℹ️', '❓', '💡']
        },
        
        greetings: {
            en: ["Hello! I'm your MFBAS assistant. How can I help you today?", "Hi there! Welcome to Multi-Factor Biometric Authentication System."],
            te: ["నమస్కారం! నేను మీ MFBAS సహాయకుడిని. నేను మీకు ఎలా సహాయపడగలను?", "హలో! మల్టీ-ఫ్యాక్టర్ బయోమెట్రిక్ ధృవీకరణ వ్యవస్థకు స్వాగతం."],
            hi: ["नमस्ते! मैं आपका MFBAS सहायक हूँ। मैं आज आपकी कैसे मदद कर सकता हूँ?", "हालो! मल्टी-फैक्टर बायोमेट्रिक प्रमाणीकरण प्रणाली में आपका स्वागत है।"],
            ta: ["வணக்கம்! நான் உங்கள் MFBAS உதவியாளர். நான் இன்று உங்களுக்கு எப்படி உதவ முடியும்?", "ஹலோ! மல்டி-ஃபாக்டர் பயோமெட்ரிக் அங்கீகார அமைப்பிற்கு வரவேற்கிறோம்."]
        },
        
        what_is_mfbas: {
            en: "MFBAS (Multi-Factor Biometric Authentication System) is an advanced security platform that combines multiple authentication methods to protect user accounts. It uses Keystroke Dynamics (typing pattern analysis), GPS location tracking, device fingerprinting, and OTP verification. The system continuously monitors risk factors and calculates trust scores to make intelligent access decisions. Key features include: 1) Keystroke ID - analyzes your unique typing rhythm, 2) OTP ZEN - secure email-based verification, 3) ABAC Engine - risk-based access control, 4) File Vault - encrypted cloud storage, 5) Real-time monitoring with GPS coordinates, 6) Activity logging and audit trails. MFBAS provides enterprise-grade security with user-friendly experience.",
            te: "MFBAS (మల్టీ-ఫ్యాక్టర్ బయోమెట్రిక్ ధృవీకరణ వ్యవస్థ) అనేది వినియోగదారు ఖాతాలను రక్షించడానికి బహుళ ధృవీకరణ పద్ధతులను కలిపి ఉపయోగించే అధునాతన భద్రతా ప్లాట్‌ఫారమ్. ఇది Keystroke Dynamics (టైపింగ్ నమూనా విశ్లేషణ), GPS లొకేషన్ ట్రాకింగ్, డివైజ్ ఫింగర్‌ప్రింటింగ్, మరియు OTP ధృవీకరణ ఉపయోగిస్తుంది. ఈ సిస్టమ్ నిరంతరం రిస్క్ కారకాలను పర్యవేక్షిస్తుంది మరియు యాక్సెస్ నిర్ణయాలు తీసుకోవడానికి ట్రస్ట్ స్కోర్‌లను లెక్కిస్తుంది. ప్రధాన లక్షణాలు: 1) Keystroke ID - మీ ప్రత్యేకమైన టైపింగ్ రిథమ్‌ను విశ్లేషిస్తుంది, 2) OTP ZEN - సురక్షితమైన ఇమెయిల్-ఆధారిత ధృవీకరణ, 3) ABAC ఇంజన్ - రిస్క్-ఆధారిత యాక్సెస్ నియంత్రణ, 4) ఫైల్ వాల্ট్ - ఎన్‌క్రిప్టెడ్ క్లౌడ్ స్టోరేజ్, 5) GPS కోఆర్డినేట్‌లతో రియల్-టైమ్ పర్యవేక్షణ, 6) యాక్టివిటీ లాగింగ్ మరియు ఆడిట్ ట్రెయిల్స్. MFBAS వినియోగదారు-స్నేహపూర్వక అనుభవంతో ఎంటర్‌ప్రైజ్-గ్రేడ్ భద్రతను అందిస్తుంది.",
            hi: "MFBAS (मल्टी-फैक्टर बायोमेट्रिक प्रमाणीकरण प्रणाली) एक उन्नत सुरक्षा प्लेटफॉर्म है जो उपयोगकर्ता खातों की सुरक्षा के लिए कई प्रमाणीकरण विधियों को जोड़ता है। यह कीस्ट्रोक डायनेमिक्स (टाइपिंग पैटर्न विश्लेषण), जीपीएस स्थान ट्रैकिंग, डिवाइस फिंगरप्रिंटिंग, और ओटीपी सत्यापन का उपयोग करता है। सिस्टम लगातार जोखिम कारकों की निगरानी करता है और बुद्धिमान एक्सेस निर्णय लेने के लिए ट्रस्ट स्कोर की गणना करता है। मुख्य विशेषताएं: 1) कीस्ट्रोक आईडी - आपके अनोखे टाइपिंग रिदम का विश्लेषण करता है, 2) ओटीपी ज़ेन - सुरक्षित ईमेल-आधारित सत्यापन, 3) अबैक इंजन - जोखिम-आधारित एक्सेस नियंत्रण, 4) फाइल वॉल्ट - एन्क्रिप्टेड क्लाउड स्टोरेज, 5) जीपीएस निर्देशांक के साथ रियल-टाइम निगरानी, 6) गतिविधि लॉगिंग और ऑडिट ट्रेल। MFBAS उपयोगकर्ता के अनुकूल अनुभव के साथ एंटरप्राइज़-ग्रेड सुरक्षा प्रदान करता है।",
            ta: "MFBAS (மல்டி-ஃபாக்டர் பயோமெட்ரிக் அங்கீகார அமைப்பு) என்பது பயனர் கணக்குகளை பாதுகாக்க பல அங்கீகார முறைகளை இணைக்கும் மேம்பட்ட பாதுகாப்பு தளமாகும். இது கீஸ்ட்ரோக் டைனமிக்ஸ் (டைப்பிங் முறை பகுப்பாய்வு), ஜிபிஎஸ் இடம் கண்காணிப்பு, சாதன விரல்ரேகை, மற்றும் ஒட்டிபி சரிபார்ப்பை பயன்படுத்துகிறது. அமைப்பு தொடர்ந்து அபாய காரணிகளை கண்காணித்து புத்திசாலித்தனமான அனுமதி முடிவுகளை எடுக்க நம்பகத்தன்மை மதிப்பெண்களை கணக்கிடுகிறது. முக்கிய அம்சங்கள்: 1) கீஸ்ட்ரோக் ஐடி - உங்கள் தனித்துவமான டைப்பிங் ரிதத்தை பகுப்பாய்வு செய்கிறது, 2) ஒட்டிபி ஜென் - பாதுகாப்பான மின்னஞ்சல் அடிப்படையிலான சரிபார்ப்பு, 3) ஏபிஏசி இயந்திரம் - அபாயம் சார்ந்த அனுமதி கட்டுப்பாடு, 4) கோப்பு வால்ட் - குறியாக்கம் செய்யப்பட்ட கிளவுட் சேமிப்பு, 5) ஜிபிஎஸ் ஒருங்கிணைப்புகளுடன் ரியல்-டைம் கண்காணிப்பு, 6) செயல்பாடு பதிவு மற்றும் ஆடிட் டிரெயில்கள். MFBAS பயனர் நட்பு அனுபவத்துடன் எண்டர்பிரைஸ்-கிரேட் பாதுகாப்பை வழங்குகிறது."
        },
        
        registration: {
            en: "To register: 1) Click GET STARTED on landing page, 2) Select Registration tab, 3) Choose role (Admin/User), 4) Fill in username, email, password, 5) Type security phrase exactly as shown, 6) Click REGISTER. Your account will be created with a unique UID.",
            te: "నమోదు చేయడానికి: 1) ల్యాండింగ్ పేజీలో GET STARTED క్లిక్ చేయండి, 2) రిజిస్ట్రేషన్ ట్యాబ్ ఎంచుకోండి, 3) పాత్ర ఎంచుకోండి (Admin/User), 4) వినియోగదారు పేరు, ఇమెయిల్, పాస్‌వర్డ్ పూరించండి, 5) భద్రతా వాక్యాన్ని ఖచ్చితంగా టైప్ చేయండి, 6) REGISTER క్లిక్ చేయండి.",
            hi: "पंजीकरण करने के लिए: 1) लैंडिंग पेज पर GET STARTED क्लिक करें, 2) रजिस्ट्रेशन टैब चुनें, 3) भूमिका चुनें (Admin/User), 4) उपयोगकर्ता नाम, ईमेल, पासवर्ड भरें, 5) सुरक्षा वाक्य को ठीक से टाइप करें, 6) REGISTER क्लिक करें।",
            ta: "பதிவு செய்ய: 1) லேண்டிங் பக்கத்தில் GET STARTED கிளிக் செய்யவும், 2) பதிவு டேப் தேர்ந்தெடுக்கவும், 3) பாத்திரம் தேர்ந்தெடுக்கவும் (Admin/User), 4) பயனர் பெயர், மின்னஞ்சல், கடவுச்சொல் நிரப்பவும், 5) பாதுகாப்பு வாக்கியத்தை சரியாக டைப் செய்யவும், 6) REGISTER கிளிக் செய்யவும்."
        },
        
        login: {
            en: "To login: 1) Click GET STARTED or Login tab, 2) Select your role (Admin/User), 3) Choose login method (Keystroke ID or OTP ZEN), 4) Enter credentials, 5) Type security phrase for Keystroke ID OR select correct number for OTP, 6) Click AUTHENTICATE. You'll be redirected to dashboard.",
            te: "లాగిన్ చేయడానికి: 1) GET STARTED లేదా Login ట్యాబ్ క్లిక్ చేయండి, 2) మీ పాత్ర ఎంచుకోండి (Admin/User), 3) లాగిన్ పద్ధతి ఎంచుకోండి (Keystroke ID లేదా OTP ZEN), 4) వివరాలు నమోదు చేయండి, 5) భద్రతా వాక్యం టైప్ చేయండి లేదా సరైన సంఖ్య ఎంచుకోండి, 6) AUTHENTICATE క్లిక్ చేయండి.",
            hi: "लॉगिन करने के लिए: 1) GET STARTED या Login टैब क्लिक करें, 2) अपनी भूमिका चुनें (Admin/User), 3) लॉगिन विधि चुनें (Keystroke ID या OTP ZEN), 4) क्रेडेंशियल्स दर्ज करें, 5) सुरक्षा वाक्य टाइप करें या सही नंबर चुनें, 6) AUTHENTICATE क्लिक करें।",
            ta: "உள்நுழைய: 1) GET STARTED அல்லது Login டேப் கிளிக் செய்யவும், 2) உங்கள் பாத்திரம் தேர்ந்தெடுக்கவும் (Admin/User), 3) உள்நுழைவு முறை தேர்ந்தெடுக்கவும் (Keystroke ID அல்லது OTP ZEN), 4) சான்றுகளை உள்ளிடவும், 5) பாதுகாப்பு வாக்கியம் டைப் செய்யவும் அல்லது சரியான எண் தேர்ந்தெடுக்கவும், 6) AUTHENTICATE கிளிக் செய்யவும்."
        },
        
        dashboard: {
            en: "Dashboard has multiple tabs: Overview (stats & recent activity), Account (profile & settings), File Vault (upload/download files), ABAC Engine (trust graph & risk analytics), Notifications, Access Logs. Use sidebar to navigate between tabs.",
            te: "డ్యాష్‌బోర్డ్‌లో అనేక ట్యాబ్‌లు ఉన్నాయి: Overview (గణాంకాలు & ఇటీవలి కార్యకలాపాలు), Account (ప్రొఫైల్ & సెట్టింగ్‌లు), File Vault (ఫైల్‌లను అప్‌లోడ్/డౌన్‌లోడ్ చేయండి), ABAC Engine (ట్రస్ట్ గ్రాఫ్ & రిస్క్ విశ్లేషణ), Notifications, Access Logs. సైడ్‌బార్ ఉపయోగించి ట్యాబ్‌ల మధ్య నావిగేట్ చేయండి.",
            hi: "डैशबोर्ड में कई टैब हैं: Overview (आंकड़े और हाल की गतिविधि), Account (प्रोफ़ाइल और सेटिंग्स), File Vault (फ़ाइलें अपलोड/डाउनलोड करें), ABAC Engine (ट्रस्ट ग्राफ और जोखिम विश्लेषण), Notifications, Access Logs। टैब के बीच नेविगेट करने के लिए साइडबार का उपयोग करें।",
            ta: "டாஷ்போர்டில் பல டேப்கள் உள்ளன: Overview (புள்ளிவிவரங்கள் & சமீபத்திய செயல்பாடு), Account (சுயவிவரம் & அமைப்புகள்), File Vault (கோப்புகளை பதிவேற்ற/பதிவிறக்க), ABAC Engine (நம்பிக்கை வரைபடம் & அபாய பகுப்பாய்வு), Notifications, Access Logs. டேப்களுக்கு இடையே செல்ல சைட்பார் பயன்படுத்தவும்."
        },
        
        keystroke_id: {
            en: "Keystroke ID analyzes your typing pattern. Type the security phrase 'The quick neon fox jumps over the secure dog.' exactly as shown. The system measures timing between key presses. Confidence must be ≥50% for access. Tip: Type naturally at your normal speed.",
            te: "Keystroke ID మీ టైపింగ్ నమూనాను విశ్లేషిస్తుంది. భద్రతా వాక్యం 'The quick neon fox jumps over the secure dog.' ఖచ్చితంగా టైప్ చేయండి. సిస్టమ్ కీ ప్రెస్‌ల మధ్య సమయాన్ని కొలుస్తుంది. యాక్సెస్ కోసం కాన్ఫిడెన్స్ ≥50% ఉండాలి. చిట్కా: సహజంగా మీ సాధారణ వేగంతో టైప్ చేయండి.",
            hi: "Keystroke ID आपके टाइपिंग पैटर्न का विश्लेषण करता है। सुरक्षा वाक्य 'The quick neon fox jumps over the secure dog.' को ठीक से टाइप करें। सिस्टम की प्रेस के बीच का समय मापता है। एक्सेस के लिए कॉन्फिडेंस ≥50% होना चाहिए। सुझाव: अपनी सामान्य गति से प्राकृतिक रूप से टाइप करें।",
            ta: "Keystroke ID உங்கள் டைப்பிங் முறையை பகுப்பாய்வு செய்கிறது. பாதுகாப்பு வாக்கியம் 'The quick neon fox jumps over the secure dog.' சரியாக டைப் செய்யவும். அமைப்பு விசை அழுத்தங்களுக்கு இடையே நேரத்தை அளவிடுகிறது. அனுமதிக்கு நம்பகத்தன்மை ≥50% இருக்க வேண்டும். குறிப்பு: உங்கள் இயல்பான வேகத்தில் இயல்பாக டைப் செய்யவும்."
        },
        
        otp_zen: {
            en: "OTP ZEN sends a 2-digit code to your registered email. After requesting OTP, check your email. A 3x3 grid of numbers will appear. Select ONLY the number that matches your OTP code. Wrong selection triggers instant lockdown. If unsure, wait for next OTP.",
            te: "OTP ZEN మీ నమోదిత ఇమెయిల్‌కు 2-అంకెల కోడ్ పంపుతుంది. OTP అభ్యర్థించిన తర్వాత, మీ ఇమెయిల్ తనిఖీ చేయండి. 3x3 గ్రిడ్ సంఖ్యలు కనిపిస్తాయి. మీ OTP కోడ్‌కు సరిపోయే సంఖ్యను మాత్రమే ఎంచుకోండి. తప్పు ఎంపిక తక్షణ లాక్‌డౌన్ ట్రిగ్గర్ చేస్తుంది. ఖచ్చితంగా తెలియకపోతే, తదుపరి OTP కోసం వేచి ఉండండి.",
            hi: "OTP ZEN आपके पंजीकृत ईमेल पर 2-अंक कोड भेजता है। OTP अनुरोध करने के बाद, अपना ईमेल चेक करें। संख्याओं की 3x3 ग्रिड दिखाई देगी। केवल वही संख्या चुनें जो आपके OTP कोड से मेल खाती है। गलत चयन तत्काल लॉकडाउन ट्रिगर करता है। यदि निश्चित नहीं हैं, तो अगले OTP की प्रतीक्षा करें।",
            ta: "OTP ZEN உங்கள் பதிவுசெய்யப்பட்ட மின்னஞ்சலுக்கு 2-இலக்க குறியீட்டை அனுப்புகிறது. OTP கோரின பிறகு, உங்கள் மின்னஞ்சலை சரிபார்க்கவும். எண்களின் 3x3 கட்டம் தோன்றும். உங்கள் OTP குறியீட்டுடன் பொருந்தும் எண்ணை மட்டும் தேர்ந்தெடுக்கவும். தவறான தேர்வு உடனடி பூட்டுதலை தூண்டும். நிச்சயமாக இல்லையெனில், அடுத்த OTP காத்திருக்கவும்."
        },
        
        abac_engine: {
            en: "ABAC Engine uses risk-based authentication. Trust Score determines access: HIGH (75-100%) = Full access, MEDIUM (50-74%) = Step-up required, LOW (<50%) = Denied. Risk factors: Keystroke (30%), Location (20%), Device (20%), History (20%), Time (10%). View real-time trust graph in ABAC Engine tab.",
            te: "ABAC ఇంజన్ రిస్క్-ఆధారిత ధృవీకరణ ఉపయోగిస్తుంది. ట్రస్ట్ స్కోర్ యాక్సెస్ నిర్ణయిస్తుంది: HIGH (75-100%) = పూర్తి యాక్సెస్, MEDIUM (50-74%) = Step-up అవసరం, LOW (<50%) = నిరాకరించబడింది. రిస్క్ కారకాలు: Keystroke (30%), లొకేషన్ (20%), డివైజ్ (20%), హిస్టరీ (20%), టైమ్ (10%). ABAC ఇంజన్ ట్యాబ్‌లో రియల్-టైమ్ ట్రస్ట్ గ్రాఫ్ చూడండి.",
            hi: "ABAC इंजन जोखिम-आधारित प्रमाणीकरण का उपयोग करता है। ट्रस्ट स्कोर एक्सेस निर्धारित करता है: HIGH (75-100%) = पूर्ण एक्सेस, MEDIUM (50-74%) = Step-up आवश्यक, LOW (<50%) = अस्वीकार। जोखिम कारक: Keystroke (30%), Location (20%), Device (20%), History (20%), Time (10%)। ABAC Engine टैब में रियल-टाइम ट्रस्ट ग्राफ देखें।",
            ta: "ABAC இயந்திரம் அபாயம்-அடிப்படையிலான அங்கீகாரத்தை பயன்படுத்துகிறது. நம்பகத்தன்மை மதிப்பெண் அனுமதியை தீர்மானிக்கிறது: HIGH (75-100%) = முழு அனுமதி, MEDIUM (50-74%) = Step-up தேவை, LOW (<50%) = மறுக்கப்பட்டது. அபாய காரணிகள்: Keystroke (30%), Location (20%), Device (20%), History (20%), Time (10%)。ABAC Engine டேபில் ரியல்-டைம் நம்பிக்கை வரைபடத்தை பார்க்கவும்."
        },
        
        file_vault: {
            en: "File Value Vault stores your files securely in SSD storage. Upload files via Upload button (max 10MB). Download by clicking file card. Delete using delete icon. Admin can import/export files via ABAC Engine. Files are organized by username in ssd_storage/username/",
            te: "File Value Vault మీ ఫైల్‌లను SSD స్టోరేజీలో సురక్షితంగా నిల్వ చేస్తుంది. Upload బటన్ ద్వారా ఫైల్‌లను అప్‌లోడ్ చేయండి (గరిష్ట 10MB). ఫైల్ కార్డ్ క్లిక్ చేసి డౌన్‌లోడ్ చేయండి. delete ఐకాన్ ఉపయోగించి తొలగించండి. Admin ABAC ఇంజన్ ద్వారా ఫైల్‌లను దిగుమతి/ఎగుమతి చేయవచ్చు. ఫైల్‌లు ssd_storage/username/లో ఆర్గనైజ్ చేయబడ్డాయి.",
            hi: "File Value Vault आपकी फ़ाइलों को SSD स्टोरेज में सुरक्षित रूप से संग्रहीत करता है। Upload बटन के माध्यम से फ़ाइलें अपलोड करें (अधिकतम 10MB)। फ़ाइल कार्ड क्लिक करके डाउनलोड करें। delete आइकन का उपयोग करके हटाएं। Admin ABAC Engine के माध्यम से फ़ाइलें आयात/निर्यात कर सकता है। फ़ाइलें ssd_storage/username/ में व्यवस्थित हैं।",
            ta: "File Value Vault உங்கள் கோப்புகளை SSD சேமிப்பில் பாதுகாப்பாக சேமிக்கிறது. Upload பொத்தான் மூலம் கோப்புகளை பதிவேற்றவும் (அதிகபட்சம் 10MB). கோப்பு அட்டை கிளிக் செய்து பதிவிறக்கவும். delete ஐகான் பயன்படுத்தி நீக்கவும். Admin ABAC Engine மூலம் கோப்புகளை இறக்குமதி/ஏற்றுமதி செய்யலாம். கோப்புகள் ssd_storage/username/ இல் ஒழுங்கமைக்கப்பட்டுள்ளன."
        },
        
        security: {
            en: "Security features include: Keystroke Dynamics (biometric), GPS Location Tracking, Email Notifications with Coordinates, Account Lockdown, Session Management (12hr expiry), Activity Logging. All actions are logged and monitored. Admin can view all user activity.",
            te: "భద్రతా లక్షణాలు: Keystroke Dynamics (బయోమెట్రిక్), GPS లొకేషన్ ట్రాకింగ్, కోఆర్డినేట్‌లతో ఇమెయిల్ నోటిఫికేషన్‌లు, ఖాతా లాక్‌డౌన్, సెషన్ మేనేజ్‌మెంట్ (12గం గడువు), యాక్టివిటీ లాగింగ్. అన్ని చర్యలు లాగ్ మరియు పర్యవేక్షించబడతాయి. Admin అన్ని వినియోగదారు చర్యలను చూడవచ్చు.",
            hi: "सुरक्षा विशेषताओं में शामिल हैं: Keystroke Dynamics (बायोमेट्रिक), GPS लोकेशन ट्रैकिंग, समन्वय के साथ ईमेल सूचनाएं, खाता लॉकडाउन, सत्र प्रबंधन (12 घंटे समाप्ति), गतिविधि लॉगिंग। सभी क्रियाएं लॉग और निगरानी की जाती हैं। Admin सभी उपयोगकर्ता गतिविधि देख सकता है।",
            ta: "பாதுகாப்பு அம்சங்கள்: Keystroke Dynamics (பயோமெட்ரிக்), GPS இடம் கண்காணிப்பு, ஒருங்கிணைப்புகளுடன் மின்னஞ்சல் அறிவிப்புகள், கணக்கு பூட்டுதல், அமர்வு மேலாண்மை (12மணி நேர முடிவு), செயல்பாடு பதிவு. அனைத்து செயல்களும் பதிவு மற்றும் கண்காணிக்கப்படுகின்றன. Admin அனைத்து பயனர் செயல்பாட்டையும் பார்க்கலாம்."
        },
        
        warning_tamper: {
            en: "⚠️ WARNING: I cannot allow system modifications. My purpose is to help users legally and ethically. Attempting to modify my code or system components violates security policies. I'm here to provide guidance, not enable unauthorized changes. Please use legitimate features only.",
            te: "⚠️ హెచ్చరిక: నేను సిస్టమ్ సవరణలను అనుమతించలేను. నా ఉద్దేశ్యం వినియోగదారులకు చట్టబద్ధంగా మరియు నైతికంగా సహాయపడటం. నా కోడ్ లేదా సిస్టమ్ భాగాలను సవరించడానికి ప్రయత్నించడం భద్రతా విధానాలను ఉల్లంఘిస్తుంది. నేను మార్గదర్శకత్వం అందించడానికి ఉన్నాను, అనధికారిక మార్పులను ప్రారంభించడానికి కాదు. దయచేసి చట్టబద్ధమైన లక్షణాలను మాత్రమే ఉపయోగించండి.",
            hi: "⚠️ चेतावनी: मैं सिस्टम संशोधनों की अनुमति नहीं दे सकता। मेरा उद्देश्य उपयोगकर्ताओं को कानूनी और नैतिक रूप से मदद करना है। मेरे कोड या सिस्टम घटकों को संशोधित करने का प्रयाण सुरक्षा नीतियों का उल्लंघन करता है। मैं मार्गदर्शन प्रदान करने के लिए हूं, अनधिकृत परिवर्तन सक्षम करने के लिए नहीं। कृपया केवल वैध सुविधाओं का उपयोग करें।",
            ta: "⚠️ எச்சரிக்கை: அமைப்பு மாற்றங்களை நான் அனுமதிக்க முடியாது. எனது நோக்கம் பயனர்களுக்கு சட்டபூர்வமாக மற்றும் நெறிமுறைப்படி உதவுவதாகும். எனது குறியீடு அல்லது அமைப்பு கூறுகளை மாற்ற முயற்சிப்பது பாதுகாப்பு கொள்கைகளை மீறுகிறது. நான் வழிகாட்டுதல் வழங்குவதற்கு உள்ளேன், அங்கீகரிக்கப்படாத மாற்றங்களை செயல்படுத்துவதற்கு அல்ல. தயவுசெய்து சட்டபூர்வ அம்சங்களை மட்டும் பயன்படுத்தவும்."
        },
        
        help: {
            en: "I can help you with: Registration process, Login methods (Keystroke ID & OTP ZEN), Dashboard navigation, File management, ABAC Engine, Security features, Profile updates, Activity logs. Just ask me anything about MFBAS!",
            te: "నేను మీకు సహాయపడగలను: నమోదు ప్రక్రియ, లాగిన్ పద్ధతులు (Keystroke ID & OTP ZEN), డ్యాష్‌బోర్డ్ నావిగేషన్, ఫైల్ మేనేజ్‌మెంట్, ABAC ఇంజన్, భద్రతా లక్షణాలు, ప్రొఫైల్ నవీకరణలు, యాక్టివిటీ లాగ్‌లు. MFBAS గురించి ఏదైనా అడగండి!",
            hi: "मैं आपकी मदद कर सकता हूं: पंजीकरण प्रक्रिया, लॉगिन विधियां (Keystroke ID & OTP ZEN), डैशबोर्ड नेविगेशन, फ़ाइल प्रबंधन, ABAC इंजन, सुरक्षा विशेषताएं, प्रोफ़ाइल अपडेट, गतिविधि लॉग। MFBAS के बारे में कुछ भी पूछें!",
            ta: "நான் உங்களுக்கு உதவ முடியும்: பதிவு செயல்முறை, உள்நுழைவு முறைகள் (Keystroke ID & OTP ZEN), டாஷ்போர்ட் வழிசெலுத்தல், கோப்பு மேலாண்மை, ABAC இயந்திரம், பாதுகாப்பு அம்சங்கள், சுயவிவர புதுப்பிப்புகள், செயல்பாடு பதிவுகள். MFBAS பற்றி எதையும் கேட்கவும்!"
        },
        
        risk_score: {
            en: "Risk Score is calculated using: Keystroke Risk (30%), Location Risk (20%), Device Risk (20%), Login History Risk (20%), Time Risk (10%). Lower risk = higher trust. Formula: Risk = (K×0.30) + (L×0.20) + (D×0.20) + (H×0.20) + (T×0.10)",
            te: "రిస్క్ స్కోర్ ఈ విధంగా లెక్కించబడుతుంది: Keystroke Risk (30%), Location Risk (20%), Device Risk (20%), Login History Risk (20%), Time Risk (10%). తక్కువ రిస్క్ = ఎక్కువ ట్రస్ట్. ఫార్ములా: Risk = (K×0.30) + (L×0.20) + (D×0.20) + (H×0.20) + (T×0.10)",
            hi: "जोखिम स्कोर की गणना: Keystroke Risk (30%), Location Risk (20%), Device Risk (20%), Login History Risk (20%), Time Risk (10%)। कम जोखिम = उच्च विश्वास। सूत्र: Risk = (K×0.30) + (L×0.20) + (D×0.20) + (H×0.20) + (T×0.10)",
            ta: "அபாய மதிப்பீடு கணக்கீடு: Keystroke Risk (30%), Location Risk (20%), Device Risk (20%), Login History Risk (20%), Time Risk (10%)。குறைந்த அபாயம் = அதிக நம்பகத்தன்மை. சூத்திரம்: Risk = (K×0.30) + (L×0.20) + (D×0.20) + (H×0.20) + (T×0.10)"
        },
        
        trust_score: {
            en: "Trust Score ranges: HIGH (75-100%) = Full access granted immediately, MEDIUM (50-74%) = Step-up authentication required, LOW (<50%) = Access denied. Trust Score = 100 - Risk Score",
            te: "ట్రస్ట్ స్కోర్ పరిధి: HIGH (75-100%) = పూర్తి యాక్సెస్ వెంటనే మంజూరు చేయబడింది, MEDIUM (50-74%) = Step-up ధృవీకరణ అవసరం, LOW (<50%) = యాక్సెస్ నిరాకరించబడింది. ట్రస్ట్ స్కోర్ = 100 - రిస్క్ స్కోర్",
            hi: "ट्रस्ट स्कोर सीमा: HIGH (75-100%) = तुरंत पूर्ण एक्सेस प्रदान किया गया, MEDIUM (50-74%) = Step-up प्रमाणीकरण आवश्यक, LOW (<50%) = एक्सेस अस्वीकार। ट्रस्ट स्कोर = 100 - जोखिम स्कोर",
            ta: "நம்பகத்தன்மை மதிப்பெண் வரம்பு: HIGH (75-100%) = உடனடி முழு அனுமதி வழங்கப்பட்டது, MEDIUM (50-74%) = Step-up அங்கீகாரம் தேவை, LOW (<50%) = அனுமதி மறுக்கப்பட்டது. நம்பகத்தன்மை மதிப்பெண் = 100 - அபாய மதிப்பீடு"
        },
        
        threshold: {
            en: "Confidence Threshold is set to 50% for Keystroke ID login. If your typing pattern matches stored biometric with ≥50% confidence, access is granted. Higher confidence = lower risk score.",
            te: "Keystroke ID లాగిన్ కోసం కాన్ఫిడెన్స్ థ్రెషోల్డ్ 50%గా సెట్ చేయబడింది. మీ టైపింగ్ నమూనా నిల్వ ఉన్న బయోమెట్రిక్‌తో ≥50% కాన్ఫిడెన్స్ సరిపోతే, యాక్సెస్ మంజూరు చేయబడుతుంది. ఎక్కువ కాన్ఫిడెన్స్ = తక్కువ రిస్క్ స్కోర్.",
            hi: "Keystroke ID लॉगिन के लिए कॉन्फिडेंस थ्रेशोल्ड 50% पर सेट है। यदि आपका टाइपिंग पैटर्न संग्रहीत बायोमेट्रिक से ≥50% कॉन्फिडेंस से मेल खाता है, तो एक्सेस प्रदान किया जाता है। उच्च कॉन्फिडेंस = कम जोखिम स्कोर।",
            ta: "Keystroke ID உள்நுழைவிற்கான நம்பகத்தன்மை வரம்பு 50% ஆக அமைக்கப்பட்டுள்ளது. உங்கள் டைப்பிங் முறை சேமிக்கப்பட்ட பயோமெட்ரிக்குடன் ≥50% நம்பகத்தன்மையுடன் பொருந்தினால், அனுமதி வழங்கப்படுகிறது. அதிக நம்பகத்தன்மை = குறைந்த அபாய மதிப்பீடு."
        },
        
        abac_engine: {
            en: "ABAC (Attribute-Based Access Control) Engine evaluates multiple attributes for access decisions: User role, Risk score, Location, Device fingerprint, Time of access, Login history. Makes ALLOW/STEP_UP/DENY/LOCK decisions based on policies.",
            te: "ABAC (Attribute-Based Access Control) ఇంజన్ యాక్సెస్ నిర్ణయాల కోసం బహుళ లక్షణాలను అంచనా వేస్తుంది: వినియోగదారు పాత్ర, రిస్క్ స్కోర్, లొకేషన్, డివైజ్ ఫింగర్‌ప్రింట్, యాక్సెస్ సమయం, లాగిన్ హిస్టరీ. పాలసీల ఆధారంగా ALLOW/STEP_UP/DENY/LOCK నిర్ణయాలు తీసుకుంటుంది.",
            hi: "ABAC (Attribute-Based Access Control) इंजन एक्सेस निर्णयों के लिए कई विशेषताओं का मूल्यांकन करता है: उपयोगकर्ता भूमिका, जोखिम स्कोर, स्थान, डिवाइस फिंगरप्रिंट, एक्सेस का समय, लॉगिन इतिहास। नीतियों के आधार पर ALLOW/STEP_UP/DENY/LOCK निर्णय लेता है।",
            ta: "ABAC (Attribute-Based Access Control) இயந்திரம் அனுமதி முடிவுகளுக்காக பல பண்புகளை மதிப்பிடுகிறது: பயனர் பாத்திரம், அபாய மதிப்பீடு, இடம், சாதன விரல்ரேகை, அனுமதி நேரம், உள்நுழைவு வரலாறு. கொள்கைகளின் அடிப்படையில் ALLOW/STEP_UP/DENY/LOCK முடிவுகளை எடுக்கிறது."
        },
        
        keystroke_timings: {
            en: "Keystroke Dynamics captures: PRESS time (when key is pressed), HOLD duration (how long key is held), RELEASE time (when key is released), FLIGHT time (time between keys). These timings create unique biometric pattern. System measures milliseconds between keydown/keyup events.",
            te: "Keystroke Dynamics సేకరిస్తుంది: PRESS సమయం (కీ ఎప్పుడు నొక్కబడింది), HOLD కాలం (కీ ఎంతసేపు నొక్కబడి ఉంది), RELEASE సమయం (కీ ఎప్పుడు వదిలివేయబడింది), FLIGHT సమయం (కీల మధ్య సమయం). ఈ టైమింగ్‌లు ప్రత్యేకమైన బయోమెట్రిక్ నమూనాను సృష్టిస్తాయి. సిస్టమ్ keydown/keyup ఈవెంట్‌ల మధ్య మిల్లీసెకన్లను కొలుస్తుంది.",
            hi: "Keystroke Dynamics कैप्चर करता है: PRESS समय (कुंजी कब दबाई गई), HOLD अवधि (कुंजी कितनी देर दबी रही), RELEASE समय (कुंजी कब छोड़ी गई), FLIGHT समय (कुंजियों के बीच का समय)। ये टाइमिंग विशिष्ट बायोमेट्रिक पैटर्न बनाती हैं। सिस्टम keydown/keyup घटनाओं के बीच मिलीसेकंड मापता है।",
            ta: "Keystroke Dynamics பிடிக்கிறது: PRESS நேரம் (விசை எப்போது அழுத்தப்பட்டது), HOLD காலம் (விசை எவ்வளவு நேரம் அழுத்தப்பட்டது), RELEASE நேரம் (விசை எப்போது விடப்பட்டது), FLIGHT நேரம் (விசைகளுக்கு இடையேயான நேரம்). இந்த நேரங்கள் தனித்துவமான பயோமெட்ரிக் முறையை உருவாக்குகின்றன. அமைப்பு keydown/keyup நிகழ்வுகளுக்கு இடையே மில்லி வினாடிகளை அளவிடுகிறது."
        },
        
        trust_graph: {
            en: "Trust Graph visually displays your security metrics: X-axis shows login attempts over time, Y-axis shows confidence scores (0-100%). Green area = HIGH trust (75-100%), Yellow = MEDIUM (50-74%), Red = LOW (<50%). Points connected show trend of your authentication confidence.",
            te: "ట్రస్ట్ గ్రాఫ్ మీ భద్రతా మెట్రిక్‌లను దృశ్యమానంగా చూపిస్తుంది: X-అక్షం కాలక్రమేణా లాగిన్ ప్రయత్నాలను చూపిస్తుంది, Y-అక్షం కాన్ఫిడెన్స్ స్కోర్‌లను (0-100%) చూపిస్తుంది. గ్రీన్ ఏరియా = HIGH ట్రస్ట్ (75-100%), యల్లో = MEDIUM (50-74%), రెడ్ = LOW (<50%). కనెక్ట్ చేయబడిన పాయింట్లు మీ ధృవీకరణ కాన్ఫిడెన్స్ ధోరణిని చూపిస్తాయి.",
            hi: "ट्रस्ट ग्राफ आपके सुरक्षा मेट्रिक्स को दृश्य रूप से दिखाता है: X-अक्ष समय के साथ लॉगिन प्रयास दिखाता है, Y-अक्ष कॉन्फिडेंस स्कोर (0-100%) दिखाता है। हरा क्षेत्र = HIGH ट्रस्ट (75-100%), पीला = MEDIUM (50-74%), लाल = LOW (<50%)। जुड़े हुए बिंदु आपके प्रमाणीकरण विश्वास के रुझान को दिखाते हैं।",
            ta: "நம்பகத்தன்மை வரைபடம் உங்கள் பாதுகாப்பு அளவீடுகளை காட்சிப்படுத்துகிறது: X-அச்சம் காலப்போக்கில் உள்நுழைவு முயற்சிகளை காட்டுகிறது, Y-அச்சம் நம்பகத்தன்மை மதிப்பெண்களை (0-100%) காட்டுகிறது. பச்சை பகுதி = HIGH நம்பகத்தன்மை (75-100%), மஞ்சள் = MEDIUM (50-74%), சிவப்பு = LOW (<50%)。இணைக்கப்பட்ட புள்ளிகள் உங்கள் அங்கீகார நம்பிக்கையின் போக்கை காட்டுகின்றன."
        }
    },
    
    // Initialize ChatBot
    init: function() {
        this.createChatWidget();
        this.initSpeechRecognition();
        this.loadState();
        console.log('[CHATBOT] Initialized with multi-language support');
    },
    
    // Create Chat Widget HTML
    createChatWidget: function() {
        const chatHTML = `
            <div id="mfbas-chatbot-container" class="chatbot-container">
                <!-- Chat Toggle Button -->
                <button id="mfbas-chat-toggle" class="chat-toggle">
                    <i class="fas fa-robot"></i>
                    <span class="chat-badge">AI</span>
                </button>
                
                <!-- Chat Window -->
                <div id="mfbas-chat-window" class="chat-window">
                    <!-- Chat Header -->
                    <div class="chat-header">
                        <div class="chat-title">
                            <i class="fas fa-robot"></i>
                            <span>MFBAS Assistant</span>
                        </div>
                        <div class="chat-controls">
                            <div class="lang-dropdown">
                                <button id="lang-button" class="lang-button">
                                    <span id="lang-display">English</span>
                                    <i class="fas fa-chevron-down lang-arrow"></i>
                                </button>
                                <div id="lang-options" class="lang-options">
                                    <div class="lang-option" data-lang="en">
                                        <span class="lang-flag">🇺🇸</span>
                                        <span class="lang-name">English</span>
                                    </div>
                                    <div class="lang-option" data-lang="te">
                                        <span class="lang-flag">🇮🇳</span>
                                        <span class="lang-name">తెలుగు</span>
                                    </div>
                                    <div class="lang-option" data-lang="hi">
                                        <span class="lang-flag">🇮🇳</span>
                                        <span class="lang-name">हिन्दी</span>
                                    </div>
                                    <div class="lang-option" data-lang="ta">
                                        <span class="lang-flag">🇮🇳</span>
                                        <span class="lang-name">தமிழ்</span>
                                    </div>
                                </div>
                            </div>
                            <button id="voice-btn" class="voice-btn" title="Voice Input">
                                <i class="fas fa-microphone"></i>
                            </button>
                            <button id="stop-resume-btn" class="stop-resume-btn" title="Stop/Resume All Activities">
                                <i class="fas fa-pause"></i>
                            </button>
                            <button id="clear-btn" class="clear-btn" title="Clear Chat">
                                <i class="fas fa-trash"></i>
                            </button>
                            <button id="close-btn" class="close-btn" title="Close">
                                <i class="fas fa-times"></i>
                            </button>
                        </div>
                    </div>
                    
                    <!-- Chat Messages -->
                    <div id="chat-messages" class="chat-messages"></div>
                    
                    <!-- Chat Input -->
                    <div class="chat-input-wrapper" style="position: relative; display: flex; align-items: center;">
                        <input type="text" id="chat-input" placeholder="Ask me anything... Press Enter to send" />
                        <span class="enter-hint">Press Enter ↵</span>
                        <button id="send-btn" class="send-btn">
                            <i class="fas fa-paper-plane"></i>
                        </button>
                    </div>
                    
                    <!-- Quick Actions -->
                    <div class="quick-actions">
                        <button class="quick-btn" data-action="help">Help</button>
                        <button class="quick-btn" data-action="register">Register</button>
                        <button class="quick-btn" data-action="login">Login</button>
                        <button class="quick-btn" data-action="dashboard">Dashboard</button>
                    </div>
                </div>
            </div>
        `;
        
        document.body.insertAdjacentHTML('beforeend', chatHTML);
        this.addStyles();
        this.attachEventListeners();
    },
    
    // Attach Event Listeners
    attachEventListeners: function() {
        console.log('[CHATBOT] Attaching event listeners...');
        
        // Wait a tiny bit for DOM to be ready
        setTimeout(() => {
            // Toggle button
            const toggleBtn = document.getElementById('mfbas-chat-toggle');
            if (toggleBtn) {
                toggleBtn.addEventListener('click', () => {
                    if (typeof SFX !== 'undefined') SFX.playClick();
                    this.toggle();
                });
                console.log('[CHATBOT] ✓ Toggle button listener attached');
            } else {
                console.error('[CHATBOT] ✗ Toggle button NOT found!');
            }
            
            // Language selector - Custom Dropdown
            const langButton = document.getElementById('lang-button');
            const langOptions = document.getElementById('lang-options');
            const langDisplay = document.getElementById('lang-display');
            
            if (langButton && langOptions && langDisplay) {
                console.log('[CHATBOT] ✓ Found language dropdown elements');
                console.log('[CHATBOT] Options count:', langOptions.querySelectorAll('.lang-option').length);
                
                // Toggle dropdown on button click
                langButton.addEventListener('click', (e) => {
                    if (typeof SFX !== 'undefined') SFX.playClick();
                    e.stopPropagation();
                    const isShowing = langOptions.classList.contains('show');
                    console.log('[CHATBOT] Language dropdown toggled - Current state:', isShowing ? 'OPEN' : 'CLOSED');
                    
                    langOptions.classList.toggle('show');
                    langButton.classList.toggle('active');
                    
                    setTimeout(() => {
                        console.log('[CHATBOT] Dropdown visibility:', window.getComputedStyle(langOptions).visibility);
                        console.log('[CHATBOT] Dropdown opacity:', window.getComputedStyle(langOptions).opacity);
                        console.log('[CHATBOT] Dropdown display:', window.getComputedStyle(langOptions).display);
                    }, 100);
                });
                
                // Handle option selection
                const options = langOptions.querySelectorAll('.lang-option');
                console.log('[CHATBOT] Found', options.length, 'language options');
                options.forEach((option, index) => {
                    const langName = option.querySelector('.lang-name').textContent;
                    console.log(`[CHATBOT] Option ${index + 1}:`, langName);
                    
                    option.addEventListener('click', (e) => {
                        if (typeof SFX !== 'undefined') SFX.playClick();
                        const lang = option.getAttribute('data-lang');
                        console.log('[CHATBOT] Language selected:', lang);
                        
                        // Update display
                        const nameEl = option.querySelector('.lang-name');
                        const langName = nameEl ? nameEl.textContent : 'Unknown';
                        console.log('[CHATBOT] Display name:', langName);
                        langDisplay.textContent = langName;
                        
                        // Update selected state
                        options.forEach(opt => opt.classList.remove('selected'));
                        option.classList.add('selected');
                        
                        // Close dropdown
                        langOptions.classList.remove('show');
                        langButton.classList.remove('active');
                        
                        // Change language
                        this.changeLanguage(lang);
                    });
                });
                
                // Set initial selection
                const currentLang = localStorage.getItem('chatbot_lang') || 'en';
                const initialOption = langOptions.querySelector(`[data-lang="${currentLang}"]`);
                if (initialOption) {
                    const initialName = initialOption.querySelector('.lang-name').textContent;
                    langDisplay.textContent = initialName;
                    initialOption.classList.add('selected');
                    console.log('[CHATBOT] Initial language set to:', initialName);
                } else {
                    console.warn('[CHATBOT] Could not find initial language:', currentLang);
                }
                
                // Close dropdown when clicking outside
                document.addEventListener('click', () => {
                    langOptions.classList.remove('show');
                    langButton.classList.remove('active');
                });
                
                console.log('[CHATBOT] ✓ Custom language dropdown initialized');
            } else {
                console.error('[CHATBOT] ✗ Custom language dropdown NOT found!');
                console.error('[CHATBOT] Missing elements:', {
                    langButton: !!langButton,
                    langOptions: !!langOptions,
                    langDisplay: !!langDisplay
                });
            }
            
            // Voice button
            const voiceBtn = document.getElementById('voice-btn');
            if (voiceBtn) {
                voiceBtn.addEventListener('click', () => {
                    if (typeof SFX !== 'undefined') SFX.playClick();
                    this.toggleVoice();
                });
                console.log('[CHATBOT] ✓ Voice button listener attached');
            } else {
                console.error('[CHATBOT] ✗ Voice button NOT found!');
            }
            
            // Stop button - initially hidden
            const stopBtn = document.getElementById('stop-btn');
            if (stopBtn) {
                stopBtn.addEventListener('click', () => {
                    if (typeof SFX !== 'undefined') SFX.playClick();
                    this.stopSpeech();
                });
                stopBtn.style.display = 'none'; // Hide initially
                console.log('[CHATBOT] ✓ Stop button listener attached (hidden)');
            } else {
                console.error('[CHATBOT] ✗ Stop button NOT found!');
            }
            
            // Stop/Resume button - NEW universal control
            const stopResumeBtn = document.getElementById('stop-resume-btn');
            if (stopResumeBtn) {
                stopResumeBtn.addEventListener('click', () => {
                    if (typeof SFX !== 'undefined') SFX.playClick();
                    this.toggleStopResume();
                });
                console.log('[CHATBOT] ✓ Stop/Resume button listener attached');
            } else {
                console.error('[CHATBOT] ✗ Stop/Resume button NOT found!');
            }
            
            // Clear button
            const clearBtn = document.getElementById('clear-btn');
            if (clearBtn) {
                clearBtn.addEventListener('click', () => {
                    if (typeof SFX !== 'undefined') SFX.playClick();
                    this.clearChat();
                });
                console.log('[CHATBOT] ✓ Clear button listener attached');
            } else {
                console.error('[CHATBOT] ✗ Clear button NOT found!');
            }
            
            // Close button
            const closeBtn = document.getElementById('close-btn');
            if (closeBtn) {
                closeBtn.addEventListener('click', () => {
                    if (typeof SFX !== 'undefined') SFX.playClick();
                    this.close();
                });
                console.log('[CHATBOT] ✓ Close button listener attached');
            } else {
                console.error('[CHATBOT] ✗ Close button NOT found!');
            }
            
            // Send button
            const sendBtn = document.getElementById('send-btn');
            if (sendBtn) {
                sendBtn.addEventListener('click', () => {
                    if (typeof SFX !== 'undefined') SFX.playClick();
                    this.send();
                });
                console.log('[CHATBOT] ✓ Send button listener attached');
            } else {
                console.error('[CHATBOT] ✗ Send button NOT found!');
            }
            
            // Chat input enter key
            const chatInput = document.getElementById('chat-input');
            if (chatInput) {
                chatInput.addEventListener('keypress', (e) => this.handleKeyPress(e));
                console.log('[CHATBOT] ✓ Chat input listener attached');
            } else {
                console.error('[CHATBOT] ✗ Chat input NOT found!');
            }
            
            // Quick action buttons
            const quickBtns = document.querySelectorAll('.quick-btn');
            if (quickBtns.length > 0) {
                quickBtns.forEach(btn => {
                    btn.addEventListener('click', () => {
                        if (typeof SFX !== 'undefined') SFX.playClick();
                        const action = btn.getAttribute('data-action');
                        console.log('[CHATBOT] Quick action clicked:', action);
                        this.quickAsk(action);
                    });
                });
                console.log('[CHATBOT] ✓ Quick action buttons attached');
            } else {
                console.error('[CHATBOT] ✗ Quick action buttons NOT found!');
            }
            
            console.log('[CHATBOT] ========================================');
            console.log('[CHATBOT] ALL EVENT LISTENERS SETUP COMPLETE');
            console.log('[CHATBOT] ========================================');
        }, 100); // Wait 100ms for DOM
    },
    
    // Add CSS Styles
    addStyles: function() {
        const styles = `
            <style>
                /* ChatBot Container */
                .chatbot-container {
                    position: fixed;
                    bottom: 100px;
                    right: 30px;
                    z-index: 999999 !important; /* Higher than everything */
                    font-family: var(--font-body, 'Rajdhani', sans-serif);
                }
                
                /* Enhanced Toggle Button with Ripple Effect */
                .chat-toggle {
                    position: relative;
                    width: 70px;
                    height: 70px;
                    border-radius: 50%;
                    background: linear-gradient(135deg, #667eea, #764ba2);
                    border: none;
                    color: white;
                    font-size: 28px;
                    cursor: pointer;
                    box-shadow: 0 8px 30px rgba(102, 126, 234, 0.4);
                    transition: all 0.3s cubic-bezier(0.68, -0.55, 0.265, 1.55);
                    animation: pulse-glow 2s infinite, float 3s ease-in-out infinite;
                    overflow: hidden;
                }
                
                .chat-toggle::before {
                    content: '';
                    position: absolute;
                    top: 0;
                    left: -100%;
                    width: 100%;
                    height: 100%;
                    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.3), transparent);
                    animation: shimmer 2s infinite;
                }
                
                @keyframes shimmer {
                    0% { left: -100%; }
                    100% { left: 100%; }
                }
                
                @keyframes float {
                    0%, 100% { transform: translateY(0); }
                    50% { transform: translateY(-10px); }
                }
                
                .chat-toggle:hover {
                    transform: scale(1.15) rotate(5deg);
                    box-shadow: 0 15px 50px rgba(102, 126, 234, 0.7);
                }
                
                .chat-toggle:active {
                    transform: scale(0.95);
                }
                
                .chat-badge {
                    position: absolute;
                    top: -5px;
                    right: -5px;
                    background: #ff4757;
                    color: white;
                    font-size: 10px;
                    padding: 3px 8px;
                    border-radius: 10px;
                    font-weight: bold;
                }
                
                @keyframes pulse-glow {
                    0%, 100% { box-shadow: 0 8px 30px rgba(102, 126, 234, 0.4); }
                    50% { box-shadow: 0 8px 50px rgba(102, 126, 234, 0.7); }
                }
                
                /* Chat Window with Enhanced Animation */
                .chat-window {
                    display: none;
                    position: absolute;
                    bottom: 90px;
                    right: 0;
                    width: 400px;
                    height: 600px;
                    background: rgba(255, 255, 255, 0.98);
                    border-radius: 20px;
                    box-shadow: 0 10px 80px rgba(0, 0, 0, 0.3);
                    overflow: hidden;
                    flex-direction: column;
                    backdrop-filter: blur(20px);
                    border: 2px solid rgba(102, 126, 234, 0.3);
                    transform-origin: bottom right;
                }
                
                .chat-window.active {
                    display: flex;
                    animation: slideInBounce 0.5s cubic-bezier(0.68, -0.55, 0.265, 1.55);
                }
                
                @keyframes slideInBounce {
                    0% { opacity: 0; transform: scale(0.3) translateY(100px) rotate(-5deg); }
                    50% { transform: scale(1.05) translateY(-10px) rotate(2deg); }
                    70% { transform: scale(0.98) translateY(5px) rotate(-1deg); }
                    100% { opacity: 1; transform: scale(1) translateY(0) rotate(0); }
                }
                
                /* Chat Header */
                .chat-header {
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 50%, #a855f7 100%);
                    color: white;
                    padding: 20px;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    position: relative;
                    overflow: visible; /* Changed from hidden to allow dropdown to show */
                    box-shadow: 0 4px 15px rgba(0, 0, 0, 0.2);
                }
                
                .chat-header::before {
                    content: '';
                    position: absolute;
                    top: -50%;
                    left: -50%;
                    width: 200%;
                    height: 200%;
                    background: radial-gradient(circle, rgba(255,255,255,0.1) 0%, transparent 70%);
                    animation: headerGlow 8s ease-in-out infinite;
                }
                
                @keyframes headerGlow {
                    0%, 100% { transform: scale(1) rotate(0deg); opacity: 0.5; }
                    50% { transform: scale(1.2) rotate(180deg); opacity: 0.8; }
                }
                
                .chat-title {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    font-size: 18px;
                    font-weight: bold;
                    font-family: var(--font-head, 'Orbitron', sans-serif);
                }
                
                .chat-controls {
                    display: flex;
                    gap: 10px;
                    align-items: center;
                }
                
                /* Custom Language Dropdown */
                .lang-dropdown {
                    position: relative;
                    display: inline-block;
                }
                
                .lang-button {
                    padding: 8px 14px;
                    padding-right: 35px;
                    border-radius: 8px;
                    border: 2px solid rgba(255, 255, 255, 0.4);
                    background: linear-gradient(135deg, rgba(255, 255, 255, 0.3), rgba(255, 255, 255, 0.2));
                    color: white;
                    cursor: pointer;
                    font-size: 14px;
                    font-weight: 700;
                    text-shadow: 0 2px 4px rgba(0, 0, 0, 0.5), 0 0 10px rgba(255, 255, 255, 0.3);
                    transition: all 0.3s ease;
                    outline: none;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    min-width: 110px;
                    letter-spacing: 0.5px;
                    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
                    pointer-events: auto; /* Ensure clickable */
                    position: relative;
                    z-index: 1001;
                }
                
                .lang-button:hover {
                    background: linear-gradient(135deg, rgba(255, 255, 255, 0.4), rgba(255, 255, 255, 0.3));
                    border-color: rgba(255, 255, 255, 0.6);
                    transform: translateY(-2px);
                    box-shadow: 0 4px 15px rgba(0, 0, 0, 0.3), 0 0 15px rgba(255, 255, 255, 0.4);
                    text-shadow: 0 2px 6px rgba(0, 0, 0, 0.6), 0 0 15px rgba(255, 255, 255, 0.5);
                }
                
                .lang-button.active {
                    background: linear-gradient(135deg, rgba(255, 255, 255, 0.35), rgba(255, 255, 255, 0.25));
                    border-color: rgba(255, 255, 255, 0.7);
                    box-shadow: 0 0 20px rgba(255, 255, 255, 0.5), 0 4px 15px rgba(0, 0, 0, 0.3);
                }
                
                .lang-arrow {
                    position: absolute;
                    right: 12px;
                    top: 50%;
                    transform: translateY(-50%);
                    font-size: 12px;
                    transition: transform 0.3s ease;
                    pointer-events: none;
                }
                
                .lang-button.active .lang-arrow {
                    transform: translateY(-50%) rotate(180deg);
                }
                
                .lang-options {
                    position: absolute;
                    top: calc(100% + 5px);
                    left: 0;
                    width: 100%;
                    min-width: 150px; /* Ensure enough width for all languages */
                    background: linear-gradient(135deg, #667eea, #764ba2);
                    border-radius: 8px;
                    overflow: visible; /* Allow content to show */
                    opacity: 0;
                    visibility: hidden;
                    transform: translateY(-10px) scale(0.95);
                    transition: all 0.3s cubic-bezier(0.68, -0.55, 0.265, 1.55);
                    box-shadow: 0 8px 25px rgba(0, 0, 0, 0.3);
                    z-index: 9999; /* Very high z-index to appear above all */
                    pointer-events: none; /* Prevent interaction when hidden */
                }
                
                .lang-options.show {
                    opacity: 1;
                    visibility: visible;
                    transform: translateY(0) scale(1);
                    pointer-events: auto; /* Enable interaction when visible */
                }
                
                .lang-option {
                    padding: 12px 16px;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    cursor: pointer;
                    transition: all 0.2s ease;
                    color: white;
                    font-size: 14px;
                    font-weight: 600;
                    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
                    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
                    position: relative;
                    z-index: 1001; /* Ensure clickable */
                }
                
                .lang-option:last-child {
                    border-bottom: none;
                }
                
                .lang-option:hover {
                    background: rgba(255, 255, 255, 0.25);
                    transform: translateX(5px);
                    box-shadow: inset 0 0 15px rgba(255, 255, 255, 0.3);
                    z-index: 1002; /* Raise above siblings */
                }
                
                .lang-option.selected {
                    background: rgba(255, 255, 255, 0.35);
                    box-shadow: inset 0 0 20px rgba(255, 255, 255, 0.4);
                    font-weight: 700;
                    position: relative;
                }
                
                .lang-option.selected::before {
                    content: '';
                    position: absolute;
                    top: 0;
                    left: 0;
                    width: 100%;
                    height: 100%;
                    background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.2), transparent);
                    animation: shimmer 2s infinite;
                    pointer-events: none;
                }
                
                @keyframes shimmer {
                    0% { transform: translateX(-100%); }
                    100% { transform: translateX(100%); }
                }
                
                .lang-flag {
                    font-size: 18px;
                    filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.3));
                }
                
                .lang-name {
                    flex: 1;
                    pointer-events: none; /* Allow clicks to pass through to parent */
                }
                
                .voice-btn, .stop-btn, .clear-btn, .close-btn {
                    width: 38px;
                    height: 38px;
                    border-radius: 50%;
                    border: 2px solid rgba(255, 255, 255, 0.3);
                    background: rgba(255, 255, 255, 0.15);
                    color: white;
                    cursor: pointer;
                    transition: all 0.3s cubic-bezier(0.68, -0.55, 0.265, 1.55);
                    display: inline-block;
                    position: relative;
                    overflow: hidden;
                    backdrop-filter: blur(10px);
                }
                
                .voice-btn::after, .stop-btn::after {
                    content: '';
                    position: absolute;
                    top: 50%;
                    left: 50%;
                    width: 0;
                    height: 0;
                    border-radius: 50%;
                    background: rgba(255, 255, 255, 0.3);
                    transform: translate(-50%, -50%);
                    transition: width 0.6s, height 0.6s;
                }
                
                .voice-btn:hover::after, .stop-btn:hover::after {
                    width: 200px;
                    height: 200px;
                }
                
                /* Stop button hidden by default */
                .stop-btn {
                    display: none;
                }
                
                /* Stop/Resume Button */
                .stop-resume-btn {
                    width: 40px;
                    height: 40px;
                    border-radius: 50%;
                    border: 2px solid rgba(255, 255, 255, 0.3);
                    background: rgba(255, 193, 7, 0.3); /* Amber for pause */
                    color: white;
                    cursor: pointer;
                    transition: all 0.3s cubic-bezier(0.68, -0.55, 0.265, 1.55);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 16px;
                    position: relative;
                    overflow: hidden;
                }
                
                .stop-resume-btn::before {
                    content: '';
                    position: absolute;
                    top: 50%;
                    left: 50%;
                    width: 0;
                    height: 0;
                    border-radius: 50%;
                    background: rgba(255, 255, 255, 0.3);
                    transform: translate(-50%, -50%);
                    transition: width 0.6s, height 0.6s;
                }
                
                .stop-resume-btn:hover::before {
                    width: 200px;
                    height: 200px;
                }
                
                .stop-resume-btn:hover {
                    background: rgba(255, 193, 7, 0.5);
                    transform: scale(1.15) rotate(5deg);
                    border-color: rgba(255, 193, 7, 0.6);
                    box-shadow: 0 6px 20px rgba(255, 193, 7, 0.4);
                }
                
                .stop-resume-btn.paused {
                    background: linear-gradient(135deg, #4caf50, #8bc34a); /* Green for resume */
                    border-color: rgba(76, 175, 80, 0.6);
                    animation: pulse-green 2s infinite;
                }
                
                .stop-resume-btn.paused:hover {
                    background: linear-gradient(135deg, #66bb6a, #a5d6a7);
                    box-shadow: 0 6px 20px rgba(76, 175, 80, 0.6);
                }
                
                @keyframes pulse-green {
                    0%, 100% { box-shadow: 0 0 20px rgba(76, 175, 80, 0.5); }
                    50% { box-shadow: 0 0 40px rgba(76, 175, 80, 0.8); }
                }
                
                .voice-btn:hover, .stop-btn:hover, .clear-btn:hover, .close-btn:hover {
                    background: rgba(255, 255, 255, 0.3);
                    transform: scale(1.15) rotate(5deg);
                    border-color: rgba(255, 255, 255, 0.6);
                    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.3);
                }
                
                .stop-btn:hover {
                    background: linear-gradient(135deg, #ff4757, #ff6b81);
                    border-color: rgba(255, 71, 87, 0.6);
                    animation: pulse-red 1s infinite, shake 0.5s ease-in-out;
                }
                
                @keyframes shake {
                    0%, 100% { transform: rotate(0deg); }
                    25% { transform: rotate(-10deg); }
                    75% { transform: rotate(10deg); }
                }
                
                .voice-btn.listening {
                    background: linear-gradient(135deg, #ff4757, #ff6b81);
                    border-color: rgba(255, 71, 87, 0.6);
                    animation: pulse-red 1s infinite, listeningGlow 2s ease-in-out infinite;
                }
                
                @keyframes listeningGlow {
                    0%, 100% { box-shadow: 0 0 20px rgba(255, 71, 87, 0.5); }
                    50% { box-shadow: 0 0 40px rgba(255, 71, 87, 0.8); }
                }
                
                @keyframes pulse-red {
                    0%, 100% { box-shadow: 0 0 0 0 rgba(255, 71, 87, 0.7); }
                    50% { box-shadow: 0 0 0 10px rgba(255, 71, 87, 0); }
                }
                
                /* Enhanced Message Animations */
                .message {
                    margin-bottom: 15px;
                    display: flex;
                    align-items: flex-start;
                    animation: messageSlideIn 0.4s cubic-bezier(0.68, -0.55, 0.265, 1.55);
                    position: relative;
                }
                
                @keyframes messageSlideIn {
                    0% { opacity: 0; transform: translateX(-30px) scale(0.9); }
                    50% { transform: translateX(10px) scale(1.05); }
                    70% { transform: translateX(-5px) scale(0.98); }
                    100% { opacity: 1; transform: translateX(0) scale(1); }
                }
                
                .message.user {
                    justify-content: flex-end;
                }
                
                .message.user .message-content {
                    animation: userMessagePop 0.4s cubic-bezier(0.68, -0.55, 0.265, 1.55);
                }
                
                @keyframes userMessagePop {
                    0% { opacity: 0; transform: translateX(30px) scale(0.9); }
                    50% { transform: translateX(-10px) scale(1.05); }
                    70% { transform: translateX(5px) scale(0.98); }
                    100% { opacity: 1; transform: translateX(0) scale(1); }
                }
                
                .message-content {
                    max-width: 75%;
                    padding: 12px 16px;
                    border-radius: 15px;
                    font-size: 14px;
                    line-height: 1.5;
                }
                
                .message.bot .message-content {
                    background: white;
                    color: #333;
                    border-bottom-left-radius: 5px;
                    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
                    position: relative;
                    overflow: hidden;
                }
                
                .message.bot .message-content::before {
                    content: '';
                    position: absolute;
                    top: 0;
                    left: -100%;
                    width: 100%;
                    height: 3px;
                    background: linear-gradient(90deg, transparent, #667eea, transparent);
                    animation: highlightBar 2s ease-out;
                }
                
                @keyframes highlightBar {
                    0% { left: -100%; }
                    50% { left: 100%; }
                    100% { left: 100%; }
                }
                
                .message.user .message-content {
                    background: linear-gradient(135deg, #667eea, #764ba2);
                    color: white;
                    border-bottom-right-radius: 5px;
                    position: relative;
                    overflow: hidden;
                }
                
                .message.user .message-content::after {
                    content: '';
                    position: absolute;
                    top: -50%;
                    right: -50%;
                    width: 200%;
                    height: 200%;
                    background: radial-gradient(circle, rgba(255,255,255,0.1) 0%, transparent 70%);
                    animation: userGlow 3s ease-in-out infinite;
                }
                
                @keyframes userGlow {
                    0%, 100% { transform: scale(1); opacity: 0.5; }
                    50% { transform: scale(1.2); opacity: 0.8; }
                }
                
                /* Message Timestamp */
                .message-time {
                    font-size: 10px;
                    color: #999;
                    margin-top: 4px;
                    text-align: right;
                    animation: fadeIn 0.3s ease;
                }
                
                @keyframes fadeIn {
                    from { opacity: 0; }
                    to { opacity: 1; }
                }
                
                /* Chat Messages Container */
                .chat-messages {
                    flex: 1;
                    padding: 20px;
                    overflow-y: auto;
                    background: rgba(248, 249, 250, 0.95);
                    scroll-behavior: smooth;
                }
                
                /* Custom Scrollbar */
                .chat-messages::-webkit-scrollbar {
                    width: 6px;
                }
                
                .chat-messages::-webkit-scrollbar-track {
                    background: rgba(0, 0, 0, 0.05);
                    border-radius: 10px;
                }
                
                .chat-messages::-webkit-scrollbar-thumb {
                    background: linear-gradient(135deg, #667eea, #764ba2);
                    border-radius: 10px;
                }
                
                .chat-messages::-webkit-scrollbar-thumb:hover {
                    background: linear-gradient(135deg, #764ba2, #a855f7);
                }
                
                /* Chat Input Wrapper */
                .chat-input-wrapper {
                    padding: 15px 20px;
                    background: white;
                    border-top: 1px solid rgba(102, 126, 234, 0.2);
                    display: flex;
                    gap: 10px;
                    position: relative;
                }
                
                #chat-input {
                    flex: 1;
                    padding: 12px 15px;
                    border: 2px solid rgba(102, 126, 234, 0.2);
                    border-radius: 25px;
                    font-size: 14px;
                    outline: none;
                    transition: all 0.3s ease;
                    color: #000000; /* BLACK TEXT - HIGHLY VISIBLE */
                    background: #ffffff;
                    font-weight: 500;
                    position: relative;
                }
                
                #chat-input:focus {
                    border-color: #667eea;
                    box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
                }
                
                #chat-input::placeholder {
                    color: #999;
                }
                
                /* Enter key hint */
                .enter-hint {
                    position: absolute;
                    right: 65px;
                    top: 50%;
                    transform: translateY(-50%);
                    font-size: 11px;
                    color: #999;
                    opacity: 0;
                    transition: opacity 0.3s ease;
                    pointer-events: none;
                    white-space: nowrap;
                }
                
                .chat-input-wrapper:hover .enter-hint {
                    opacity: 1;
                }
                
                .send-btn {
                    width: 45px;
                    height: 45px;
                    border-radius: 50%;
                    border: none;
                    background: linear-gradient(135deg, #667eea, #764ba2);
                    color: white;
                    cursor: pointer;
                    transition: all 0.3s ease;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0; /* Prevent shrinking */
                    box-shadow: 0 2px 10px rgba(102, 126, 234, 0.3);
                }
                
                .send-btn:hover {
                    transform: scale(1.1) rotate(-10deg);
                    box-shadow: 0 5px 20px rgba(102, 126, 234, 0.6);
                    background: linear-gradient(135deg, #764ba2, #a855f7);
                }
                
                .send-btn:active {
                    transform: scale(0.9) rotate(5deg);
                    box-shadow: 0 2px 10px rgba(102, 126, 234, 0.4);
                }
                
                .send-btn i {
                    font-size: 18px;
                    transition: transform 0.3s ease;
                }
                
                .send-btn:hover i {
                    transform: translateX(3px) translateY(-3px);
                }
                
                /* Quick Actions with Stagger Animation */
                .quick-actions {
                    padding: 10px 20px;
                    background: rgba(248, 249, 250, 0.95);
                    border-top: 1px solid rgba(102, 126, 234, 0.1);
                    display: flex;
                    gap: 8px;
                    flex-wrap: wrap;
                }
                
                .quick-btn {
                    padding: 6px 12px;
                    border: 2px solid rgba(102, 126, 234, 0.3);
                    background: white;
                    color: #667eea;
                    border-radius: 20px;
                    font-size: 12px;
                    cursor: pointer;
                    transition: all 0.3s cubic-bezier(0.68, -0.55, 0.265, 1.55);
                    font-weight: 500;
                    position: relative;
                    overflow: hidden;
                }
                
                .quick-btn::before {
                    content: '';
                    position: absolute;
                    top: 50%;
                    left: 50%;
                    width: 0;
                    height: 0;
                    border-radius: 50%;
                    background: rgba(102, 126, 234, 0.2);
                    transform: translate(-50%, -50%);
                    transition: width 0.6s, height 0.6s;
                }
                
                .quick-btn:hover::before {
                    width: 200px;
                    height: 200px;
                }
                
                .quick-btn:hover {
                    background: #667eea;
                    color: white;
                    transform: translateY(-3px) scale(1.05);
                    box-shadow: 0 5px 15px rgba(102, 126, 234, 0.4);
                }
                
                /* Responsive */
                @media (max-width: 768px) {
                    .chat-window {
                        width: calc(100vw - 40px);
                        height: 70vh;
                        right: -10px;
                    }
                    
                    .chatbot-container {
                        right: 20px;
                        bottom: 80px;
                    }
                }
            </style>
        `;
        
        document.head.insertAdjacentHTML('beforeend', styles);
    },
    
    // Toggle Chat Window
    toggle: function() {
        this.isOpen = !this.isOpen;
        const window = document.getElementById('mfbas-chat-window');
        const toggle = document.getElementById('mfbas-chat-toggle');
        
        if (this.isOpen) {
            window.classList.add('active');
            toggle.style.transform = 'scale(0.9)';
            if (document.getElementById('chat-messages').children.length === 0) {
                this.greet();
            }
        } else {
            window.classList.remove('active');
            toggle.style.transform = 'scale(1)';
        }
    },
    
    // Close Chat
    close: function() {
        this.isOpen = false;
        document.getElementById('mfbas-chat-window').classList.remove('active');
        document.getElementById('mfbas-chat-toggle').style.transform = 'scale(1)';
    },
    
    // Send Message
    send: function() {
        const input = document.getElementById('chat-input');
        const message = input.value.trim();
        
        if (!message) return;
        
        // Add visual feedback on send button
        const sendBtn = document.getElementById('send-btn');
        if (sendBtn) {
            sendBtn.style.transform = 'scale(0.9) rotate(5deg)';
            setTimeout(() => {
                sendBtn.style.transform = '';
            }, 150);
        }
        
        this.addMessage(message, 'user');
        input.value = '';
        
        // Process response
        setTimeout(() => {
            this.processMessage(message);
        }, 500);
    },
    
    // Handle Enter Key
    handleKeyPress: function(e) {
        if (e.key === 'Enter') {
            this.send();
        }
    },
    
    // Add Message to Chat
    addMessage: function(text, type) {
        const messagesDiv = document.getElementById('chat-messages');
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${type}`;
        
        // Add typing indicator for bot messages
        if (type === 'bot') {
            this.showTypingIndicator();
        }
        
        const contentDiv = document.createElement('div');
        contentDiv.className = 'message-content';
        contentDiv.textContent = text;
        
        // Add timestamp
        const timestampDiv = document.createElement('div');
        timestampDiv.className = 'message-time';
        const now = new Date();
        timestampDiv.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        
        messageDiv.appendChild(contentDiv);
        messageDiv.appendChild(timestampDiv);
        messagesDiv.appendChild(messageDiv);
        messagesDiv.scrollTop = messagesDiv.scrollHeight;
        
        // Remove typing indicator after message appears
        if (type === 'bot') {
            setTimeout(() => this.removeTypingIndicator(), 100);
        }
    },
    
    // Show Typing Indicator
    showTypingIndicator: function() {
        const messagesDiv = document.getElementById('chat-messages');
        const typingDiv = document.createElement('div');
        typingDiv.id = 'typing-indicator';
        typingDiv.className = 'message bot typing';
        
        const dotsDiv = document.createElement('div');
        dotsDiv.className = 'typing-dots';
        dotsDiv.innerHTML = '<span></span><span></span><span></span>';
        
        typingDiv.appendChild(dotsDiv);
        messagesDiv.appendChild(typingDiv);
        messagesDiv.scrollTop = messagesDiv.scrollHeight;
    },
    
    // Remove Typing Indicator
    removeTypingIndicator: function() {
        const typingIndicator = document.getElementById('typing-indicator');
        if (typingIndicator) {
            typingIndicator.remove();
        }
    },
    
    // Process User Message
    processMessage: function(message) {
        // Check if paused
        if (this.isPaused && this.pausedActivities.messageProcessing) {
            console.log('[CHATBOT] ⏸️ Message processing blocked - System paused');
            this.addMessage('⏸️ Processing paused. Click ▶️ Resume to continue.', 'bot');
            return;
        }
        
        const lowerMsg = message.toLowerCase();
        let response = '';
        
        console.log('[CHATBOT] Processing message:', message);
        console.log('[CHATBOT] Lowercase message:', lowerMsg);
        
        // Detect tampering attempts
        const tamperKeywords = ['modify', 'change code', 'edit system', 'remove', 'delete code', 'hack', 'bypass', 'tamper'];
        if (tamperKeywords.some(keyword => lowerMsg.includes(keyword))) {
            response = this.knowledgeBase.warning_tamper[this.currentLanguage];
            const emoji = this.getRandomEmoji('warning');
            this.addMessage(emoji + ' ' + response, 'bot');
            this.speak(response);
            return;
        }
        
        // FIRST CHECK: What is MFBAS? (highest priority)
        const mfbasKeywords = ['mfbas', 'multi-factor', 'multi factor', 'authentication system'];
        const questionKeywords = ['what', 'how', 'explain', 'tell', 'about', 'describe', 'work', 'function'];
        
        if (lowerMsg.includes('what is mfbas') || lowerMsg.includes('what are mfbas') ||
            lowerMsg.includes('what is multi-factor') || lowerMsg.includes('what is multi factor') ||
            lowerMsg.includes('explain mfbas') || lowerMsg.includes('explain multi-factor') ||
            lowerMsg.includes('tell me about mfbas') || lowerMsg.includes('tell me mfbas') ||
            lowerMsg.includes('mfbas full form') || lowerMsg.includes('about system') ||
            lowerMsg.includes('define mfbas') || lowerMsg.includes('definition of mfbas') ||
            // Flexible matching: any question word + mfbas
            (mfbasKeywords.some(k => lowerMsg.includes(k)) && 
             questionKeywords.some(q => lowerMsg.includes(q))) ||
            // Direct questions: "What MFBAS", "Tell MFBAS", etc.
            (lowerMsg.includes('mfbas') && (lowerMsg.match(/\bwhat\b/) || lowerMsg.match(/\btell\b/)))) {
            response = this.knowledgeBase.what_is_mfbas[this.currentLanguage];
            const emoji = this.getRandomEmoji('success');
            this.addMessage(emoji + ' ' + response, 'bot');
            this.speak(response);
            return; // Exit immediately after matching
        }
        
        // Match other user intents with expanded keywords
        console.log('[CHATBOT] Checking intent patterns...');
        
        if (lowerMsg.includes('registr') || lowerMsg.includes('sign up') || 
            lowerMsg.includes('create account') || lowerMsg.includes('new account') ||
            lowerMsg.includes('register')) { // Added exact match
            console.log('[CHATBOT] Matched: Registration');
            response = this.knowledgeBase.registration[this.currentLanguage];
        } else if (lowerMsg.includes('login') || lowerMsg.includes('signin') || lowerMsg.includes('authenticate')) {
            response = this.knowledgeBase.login[this.currentLanguage];
        } else if (lowerMsg.includes('dashboard') || lowerMsg.includes('overview') || lowerMsg.includes('tabs')) {
            response = this.knowledgeBase.dashboard[this.currentLanguage];
        } else if (lowerMsg.includes('keystroke') || lowerMsg.includes('typing') || lowerMsg.includes('biometric')) {
            response = this.knowledgeBase.keystroke_id[this.currentLanguage];
        } else if (lowerMsg.includes('otp') || lowerMsg.includes('zen') || lowerMsg.includes('code')) {
            response = this.knowledgeBase.otp_zen[this.currentLanguage];
        } else if (lowerMsg.includes('abac') || lowerMsg.includes('trust') || lowerMsg.includes('risk')) {
            response = this.knowledgeBase.abac_engine[this.currentLanguage];
        } else if (lowerMsg.includes('risk score') || lowerMsg.includes('risk calculation')) {
            response = this.knowledgeBase.risk_score[this.currentLanguage];
        } else if (lowerMsg.includes('trust score') || lowerMsg.includes('confidence')) {
            response = this.knowledgeBase.trust_score[this.currentLanguage];
        } else if (lowerMsg.includes('threshold') || lowerMsg.includes('50%')) {
            response = this.knowledgeBase.threshold[this.currentLanguage];
        } else if (lowerMsg.includes('file') || lowerMsg.includes('vault') || lowerMsg.includes('upload') || lowerMsg.includes('download')) {
            response = this.knowledgeBase.file_vault[this.currentLanguage];
        } else if (lowerMsg.includes('keystroke') || lowerMsg.includes('press') || lowerMsg.includes('hold') || lowerMsg.includes('release') || lowerMsg.includes('timing')) {
            response = this.knowledgeBase.keystroke_timings[this.currentLanguage];
        } else if (lowerMsg.includes('graph') || lowerMsg.includes('trust graph') || lowerMsg.includes('visualization')) {
            response = this.knowledgeBase.trust_graph[this.currentLanguage];
        } else if (lowerMsg.includes('security') || lowerMsg.includes('safe') || lowerMsg.includes('protect')) {
            response = this.knowledgeBase.security[this.currentLanguage];
        } else if (lowerMsg.includes('help') || lowerMsg.includes('what can you do')) {
            response = this.knowledgeBase.help[this.currentLanguage];
        } else {
            // Default response
            const emoji = this.getRandomEmoji('thinking');
            response = this.currentLanguage === 'en' ? 
                emoji + " I'm not sure about that. Try asking about registration, login, dashboard, or any MFBAS feature!" :
                this.getGenericResponse();
        }
        
        const successEmoji = this.getRandomEmoji('success');
        this.speak(response);
        this.addMessage(successEmoji + ' ' + response, 'bot');
    },
    
    // Get Generic Response in Current Language
    getGenericResponse: function() {
        const responses = {
            te: "నాకు ఖచ్చితంగా తెలియదు. నమోదు, లాగిన్, డ్యాష్‌బోర్డ్ లేదా MFBAS లక్షణాల గురించి అడగండి!",
            hi: "मुझे इसके बारे में यकीन नहीं है। पंजीकरण, लॉगिन, डैशबोर्ड, या किसी MFBAS सुविधा के बारे में पूछने का प्रयास करें!",
            ta: "எனக்கு இதில் நிச்சயமாக தெரியவில்லை. பதிவு, உள்நுழைவு, டாஷ்போர்ட் அல்லது ஏதேனும் MFBAS அம்சம் பற்றி கேட்கவும்!"
        };
        return responses[this.currentLanguage] || responses.en;
    },
    
    // Greet User
    greet: function() {
        const greetings = this.knowledgeBase.greetings[this.currentLanguage];
        const greeting = greetings[Math.floor(Math.random() * greetings.length)];
        const emoji = this.getRandomEmoji('greeting');
        this.addMessage(emoji + ' ' + greeting, 'bot');
        this.speak(greeting);
    },
    
    // Get Random Emoji
    getRandomEmoji: function(type) {
        const emojis = this.knowledgeBase.emojis[type];
        if (!emojis) return '';
        return emojis[Math.floor(Math.random() * emojis.length)];
    },
    
    // Quick Ask
    quickAsk: function(topic) {
        const questions = {
            help: 'help',
            register: 'How do I register?',
            login: 'How do I login?',
            dashboard: 'Tell me about dashboard'
        };
        
        document.getElementById('chat-input').value = questions[topic];
        this.send();
    },
    
    // Change Language
    changeLanguage: function(langCode) {
        console.log('[CHATBOT] Changing language to:', langCode);
        this.currentLanguage = langCode;
        this.saveState();
        
        // Visual feedback
        const greeting = this.knowledgeBase.greetings[langCode][0];
        const emoji = this.getRandomEmoji('greeting');
        
        // Clear and show new greeting
        const messagesDiv = document.getElementById('chat-messages');
        if (messagesDiv.children.length === 0) {
            this.addMessage(emoji + ' ' + greeting, 'bot');
            this.speak(greeting);
        } else {
            // Just update without speaking if chat already has messages
            this.addMessage('✅ Language changed to ' + this.languages[langCode].name, 'bot');
        }
        
        console.log('[CHATBOT] Current language set to:', this.currentLanguage);
    },
    
    // Initialize Speech Recognition
    initSpeechRecognition: function() {
        if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
            const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            this.recognition = new SpeechRecognition();
            this.recognition.continuous = false;
            this.recognition.interimResults = false;
            
            // Set proper language support
            this.hindiSupported = true;
            console.log('[CHATBOT] Speech recognition initialized');
            console.log('[CHATBOT] Hindi support:', this.hindiSupported);
            
            this.recognition.onresult = (event) => {
                const transcript = event.results[0][0].transcript;
                const confidence = event.results[0][0].confidence;
                
                console.log('[CHATBOT] Speech recognized:', transcript);
                console.log('[CHATBOT] Confidence:', confidence);
                console.log('[CHATBOT] Language:', this.recognition.lang);
                
                document.getElementById('chat-input').value = transcript;
                this.addMessage('🎤 You said: "' + transcript + '"', 'user');
                
                // Auto-send after recognizing
                setTimeout(() => {
                    this.processMessage(transcript);
                }, 500);
            };
            
            this.recognition.onerror = (event) => {
                console.error('[CHATBOT] Speech recognition error:', event.error);
                console.error('[CHATBOT] Error details:', event);
                
                if (event.error === 'no-speech') {
                    this.showSpeechError('No speech detected. Please speak clearly into the microphone.');
                } else if (event.error === 'language-not-supported') {
                    this.showSpeechError('Selected language not supported for voice. Please try another language or use text input.');
                    console.warn('[CHATBOT] Try switching to another language for better results');
                } else if (event.error === 'audio-capture') {
                    this.showSpeechError('Microphone not found. Please allow microphone access.');
                } else if (event.error === 'not-allowed') {
                    this.showSpeechError('Microphone permission denied. Please allow microphone access in browser settings.');
                } else {
                    this.showSpeechError('Speech error: ' + event.error + '. Please try again or use text input.');
                }
                this.stopListening();
            };
            
            this.recognition.onend = () => {
                console.log('[CHATBOT] Speech recognition ended');
                this.stopListening();
            };
            
        } else {
            console.warn('[CHATBOT] Speech recognition not supported in this browser');
            document.querySelector('.voice-btn').style.display = 'none';
            document.querySelector('.stop-btn').style.display = 'none';
        }
        
        // Load voices asynchronously
        this.loadVoices();
        if ('speechSynthesis' in window) {
            speechSynthesis.onvoiceschanged = () => {
                console.log('[CHATBOT] Voices changed, reloading...');
                this.loadVoices();
            };
        }
    },
    
    // Load Available Voices
    loadVoices: function() {
        if ('speechSynthesis' in window) {
            const voices = speechSynthesis.getVoices();
            console.log('[CHATBOT] Loaded', voices.length, 'voices');
            voices.forEach((voice, index) => {
                console.log(`[CHATBOT] Voice ${index}:`, voice.name, '-', voice.lang);
            });
        }
    },
    
    // Show Speech Error
    showSpeechError: function(message) {
        this.addMessage('🎤 ' + message, 'bot');
    },
    
    // Toggle Voice Input
    toggleVoice: function() {
        console.log('[CHATBOT] Toggle voice clicked, isListening:', this.isListening);
        
        if (!this.recognition) {
            this.addMessage('🎤 Voice input is not supported in your browser. Please use Chrome or Edge.', 'bot');
            return;
        }
        
        if (this.isListening) {
            console.log('[CHATBOT] Stopping voice recognition');
            this.recognition.stop();
        } else {
            const langCode = this.languages[this.currentLanguage].code;
            console.log('[CHATBOT] Starting speech recognition for language:', langCode);
            console.log('[CHATBOT] Current language:', this.currentLanguage);
            
            // Set the language properly for speech recognition
            this.recognition.lang = langCode;
            this.recognition.maxAlternatives = 3; // Get multiple alternatives
            
            try {
                this.recognition.start();
                this.isListening = true;
                document.querySelector('.voice-btn').classList.add('listening');
                
                // Track activity for resume
                this.lastActivity = 'speechRecognition';
                
                // Show STOP button
                const stopBtn = document.getElementById('stop-btn');
                if (stopBtn) {
                    stopBtn.style.display = 'inline-block';
                    stopBtn.style.visibility = 'visible';
                    console.log('[CHATBOT] STOP button shown');
                }
                
                this.addMessage('🎤 Listening... Speak now in ' + this.languages[this.currentLanguage].name + '!', 'bot');
            } catch (error) {
                console.error('[CHATBOT] Error starting recognition:', error);
                this.showSpeechError('Failed to start speech recognition. Please try again.');
                this.stopListening();
            }
        }
    },
    
    // Stop Speech Recognition
    stopSpeech: function() {
        if (this.recognition && this.isListening) {
            this.recognition.stop();
            this.stopListening();
            this.addMessage('⏹️ Speech recognition stopped.', 'bot');
        } else {
            this.addMessage('⏹️ Speech recognition is not active.', 'bot');
        }
    },
    
    // Stop Listening
    stopListening: function() {
        this.isListening = false;
        const voiceBtn = document.querySelector('.voice-btn');
        const stopBtn = document.getElementById('stop-btn');
        
        if (voiceBtn) {
            voiceBtn.classList.remove('listening');
        }
        if (stopBtn) {
            stopBtn.style.display = 'none';
        }
    },
    
    // NEW: Toggle STOP/RESUME - Universal Control
    toggleStopResume: function() {
        console.log('[CHATBOT] Toggle Stop/Resume clicked, current state:', this.isPaused ? 'PAUSED' : 'RUNNING');
        
        if (this.isPaused) {
            // RESUME all activities
            this.resumeAllActivities();
        } else {
            // STOP all activities
            this.stopAllActivities();
        }
    },
    
    // STOP All Activities
    stopAllActivities: function() {
        console.log('[CHATBOT] ⏸️ STOPPING all activities...');
        this.isPaused = true;
        
        // 1. Stop Speech Recognition
        if (this.recognition && this.isListening) {
            this.pausedActivities.speechRecognition = true;
            this.recognition.stop();
            console.log('[CHATBOT] ⏸️ Stopped speech recognition');
        }
        
        // 2. Stop Text-to-Speech
        if ('speechSynthesis' in window) {
            // Remember what's currently being spoken
            const currentSpeech = speechSynthesis.speaking;
            if (currentSpeech) {
                console.log('[CHATBOT] ⏸️ Cancelling current speech');
            }
            speechSynthesis.cancel();
            this.pausedActivities.textToSpeech = true;
            console.log('[CHATBOT] ⏸️ Stopped text-to-speech');
        }
        
        // 3. Pause Message Processing
        this.pausedActivities.messageProcessing = true;
        console.log('[CHATBOT] ⏸️ Paused message processing');
        
        // Update button UI
        const stopResumeBtn = document.getElementById('stop-resume-btn');
        if (stopResumeBtn) {
            stopResumeBtn.classList.add('paused');
            stopResumeBtn.innerHTML = '<i class="fas fa-play"></i>'; // Play icon for resume
            stopResumeBtn.title = 'Resume All Activities';
        }
        
        // Show notification
        this.addMessage('⏸️ All activities PAUSED. Click ▶️ to resume.', 'bot');
        console.log('[CHATBOT] ✅ All activities stopped - Ready to resume');
    },
    
    // RESUME All Activities
    resumeAllActivities: function() {
        console.log('[CHATBOT] ▶️ RESUMING all activities...');
        this.isPaused = false;
        
        // Reset paused states
        this.pausedActivities.speechRecognition = false;
        this.pausedActivities.textToSpeech = false;
        this.pausedActivities.messageProcessing = false;
        
        // Update button UI
        const stopResumeBtn = document.getElementById('stop-resume-btn');
        if (stopResumeBtn) {
            stopResumeBtn.classList.remove('paused');
            stopResumeBtn.innerHTML = '<i class="fas fa-pause"></i>'; // Pause icon
            stopResumeBtn.title = 'Stop All Activities';
        }
        
        // Resume speech recognition if it was active
        if (this.lastActivity === 'speechRecognition' && this.recognition) {
            try {
                // Make sure recognition is stopped before restarting
                if (this.isListening) {
                    this.recognition.stop();
                }
                const langCode = this.languages[this.currentLanguage].code;
                this.recognition.lang = langCode;
                this.recognition.start();
                this.isListening = true;
                document.querySelector('.voice-btn').classList.add('listening');
                console.log('[CHATBOT] ▶️ Resumed speech recognition');
            } catch (error) {
                console.error('[CHATBOT] Error resuming speech:', error);
            }
        }
        
        // Show notification
        this.addMessage('▶️ All activities RESUMED!', 'bot', false);
        console.log('[CHATBOT] ✅ All activities resumed');
        
        // Notify user they may need to re-trigger actions
        setTimeout(() => {
            this.addMessage('💡 Tip: Re-ask your question or click a quick action button to restart.', 'bot', false);
        }, 1000);
    },
    
    // Text-to-Speech with Queue Management
    speak: function(text) {
        // Check if paused
        if (this.isPaused && this.pausedActivities.textToSpeech) {
            console.log('[CHATBOT] ⏸️ Speech blocked - System paused');
            return; // Don't speak if paused
        }
        
        if ('speechSynthesis' in window) {
            // Cancel any ongoing speech first
            speechSynthesis.cancel();
            
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.rate = 0.9;
            utterance.pitch = 1;
            utterance.volume = 1;
            
            // Set the language FIRST based on current language
            const langConfig = this.languages[this.currentLanguage];
            utterance.lang = langConfig.code; // e.g., 'hi-IN', 'te-IN', 'ta-IN', 'en-US'
            
            console.log('[CHATBOT] Speaking in language:', this.currentLanguage, 'Code:', utterance.lang);
            console.log('[CHATBOT] Text length:', text.length, 'chars');
            
            // Get available voices
            let voices = speechSynthesis.getVoices();
            
            console.log('[CHATBOT] Available voices:', voices.length);
            
            // Find best voice for the language with priority order
            let selectedVoice = null;
            
            if (this.currentLanguage === 'en') {
                // For English, use US voice
                selectedVoice = voices.find(v => v.lang === 'en-US') || 
                               voices.find(v => v.lang.startsWith('en'));
            } else if (this.currentLanguage === 'hi') {
                // For Hindi - Priority order for best quality
                // 1. Microsoft Hindi Natural voices (best quality)
                selectedVoice = voices.find(v => 
                    v.lang.includes('hi-IN') && 
                    (v.name.includes('Microsoft') || v.name.includes('Natural'))
                );
                // 2. Any Hindi voice
                if (!selectedVoice) {
                    selectedVoice = voices.find(v => 
                        v.lang === 'hi-IN' || 
                        v.lang.includes('Hindi') || 
                        v.lang.includes('hi')
                    );
                }
                // 3. Indian English as fallback
                if (!selectedVoice) {
                    selectedVoice = voices.find(v => v.lang === 'en-IN');
                }
                console.log('[CHATBOT] Hindi voice search - Found:', selectedVoice ? selectedVoice.name : 'None');
            } else if (this.currentLanguage === 'te') {
                // For Telugu - Priority order
                // 1. Microsoft Telugu Natural voices
                selectedVoice = voices.find(v => 
                    v.lang.includes('te-IN') && 
                    (v.name.includes('Microsoft') || v.name.includes('Natural'))
                );
                // 2. Any Telugu voice
                if (!selectedVoice) {
                    selectedVoice = voices.find(v => 
                        v.lang === 'te-IN' || 
                        v.lang.includes('Telugu') || 
                        v.lang.includes('te')
                    );
                }
                // 3. Indian English as fallback
                if (!selectedVoice) {
                    selectedVoice = voices.find(v => v.lang === 'en-IN');
                }
                console.log('[CHATBOT] Telugu voice search - Found:', selectedVoice ? selectedVoice.name : 'None');
            } else if (this.currentLanguage === 'ta') {
                // For Tamil - Priority order
                // 1. Microsoft Tamil Natural voices
                selectedVoice = voices.find(v => 
                    v.lang.includes('ta-IN') && 
                    (v.name.includes('Microsoft') || v.name.includes('Natural'))
                );
                // 2. Any Tamil voice
                if (!selectedVoice) {
                    selectedVoice = voices.find(v => 
                        v.lang === 'ta-IN' || 
                        v.lang.includes('Tamil') || 
                        v.lang.includes('ta')
                    );
                }
                // 3. Indian English as fallback
                if (!selectedVoice) {
                    selectedVoice = voices.find(v => v.lang === 'en-IN');
                }
                console.log('[CHATBOT] Tamil voice search - Found:', selectedVoice ? selectedVoice.name : 'None');
            }
            
            // Universal fallback: Any available voice
            if (!selectedVoice) {
                selectedVoice = voices.find(v => v.lang === 'en-IN') ||
                               voices.find(v => v.lang === 'en-GB') ||
                               voices.find(v => v.lang.startsWith('en')) ||
                               voices[0]; // Last resort: first available voice
                console.log('[CHATBOT] Using fallback voice:', selectedVoice ? selectedVoice.name : 'None');
            }
            
            if (selectedVoice) {
                console.log('[CHATBOT] ✓ Selected voice:', selectedVoice.name, '(', selectedVoice.lang, ')');
                utterance.voice = selectedVoice;
            } else {
                console.log('[CHATBOT] No suitable voice found, using language code:', utterance.lang);
            }
            
            // Event listeners
            utterance.onstart = () => {
                console.log('[CHATBOT] 🔊 Started speaking in', utterance.lang);
            };
            
            utterance.onend = () => {
                console.log('[CHATBOT] ✓ Finished speaking');
            };
            
            utterance.onerror = (event) => {
                console.error('[CHATBOT] ❌ Speech error:', event.error);
                
                // Don't retry if system is paused/stopped
                if (this.isPaused && this.pausedActivities.textToSpeech) {
                    console.log('[CHATBOT] ⏸️ Speech error ignored - System paused');
                    return;
                }
                
                if (event.error === 'synthesis-failed' || event.error === 'invalid-voice') {
                    console.warn('[CHATBOT] ⚠️ Voice not working. Trying fallback sequence...');
                    
                    // Try 1: Use Indian English voice for Indian languages
                    if (['hi', 'te', 'ta'].includes(this.currentLanguage)) {
                        const indianEnglishVoice = voices.find(v => v.lang === 'en-IN');
                        if (indianEnglishVoice) {
                            const fallback = new SpeechSynthesisUtterance(text);
                            fallback.voice = indianEnglishVoice;
                            fallback.lang = 'en-IN';
                            fallback.rate = 0.85; // Slower for better clarity
                            fallback.volume = 1.0;
                            setTimeout(() => {
                                speechSynthesis.speak(fallback);
                                console.log('[CHATBOT] Using Indian English fallback for Indian language text');
                            }, 100);
                            return;
                        }
                    }
                    
                    // Try 2: Use any English voice
                    const englishVoice = voices.find(v => v.lang === 'en-US' || v.lang === 'en-GB');
                    if (englishVoice) {
                        const fallback = new SpeechSynthesisUtterance(text);
                        fallback.voice = englishVoice;
                        fallback.lang = 'en-US';
                        fallback.rate = 0.9;
                        setTimeout(() => {
                            speechSynthesis.speak(fallback);
                            console.log('[CHATBOT] Speaking with English fallback voice');
                        }, 100);
                        return;
                    }
                    
                    // Try 3: Use first available voice
                    if (voices.length > 0) {
                        const fallback = new SpeechSynthesisUtterance(text);
                        fallback.voice = voices[0];
                        fallback.lang = voices[0].lang;
                        fallback.rate = 0.9;
                        setTimeout(() => {
                            speechSynthesis.speak(fallback);
                            console.log('[CHATBOT] Using first available voice as last resort');
                        }, 100);
                    }
                } else if (event.error === 'audio-busy') {
                    console.warn('[CHATBOT] ⚠️ Audio busy, retrying in 200ms...');
                    setTimeout(() => {
                        speechSynthesis.speak(utterance);
                    }, 200);
                } else if (event.error === 'interrupted') {
                    console.log('[CHATBOT] Speech was interrupted');
                    // Only restart if NOT paused by user
                    if (!this.isPaused || !this.pausedActivities.textToSpeech) {
                        console.log('[CHATBOT] Restarting speech (not paused)...');
                        setTimeout(() => {
                            speechSynthesis.speak(utterance);
                        }, 300);
                    } else {
                        console.log('[CHATBOT] ⏸️ Speech interrupted but system paused - not restarting');
                    }
                } else {
                    console.error('[CHATBOT] Unhandled speech error:', event.error);
                }
            };
            
            // Small delay before speaking to ensure cancel() completes
            setTimeout(() => {
                speechSynthesis.speak(utterance);
                console.log('[CHATBOT] speak() called after delay');
            }, 50);
            
        } else {
            console.warn('[CHATBOT] Text-to-speech not supported');
        }
    },
    
    // Clear Chat
    clearChat: function() {
        const messagesDiv = document.getElementById('chat-messages');
        messagesDiv.innerHTML = '';
        this.greet();
    },
    
    // Save State
    saveState: function() {
        localStorage.setItem('chatbot_lang', this.currentLanguage);
    },
    
    // Load State
    loadState: function() {
        const savedLang = localStorage.getItem('chatbot_lang') || 'en';
        this.currentLanguage = savedLang;
        // Custom dropdown handles initial selection in attachEventListeners
    }
};

// Auto-initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        console.log('[CHATBOT] DOMContentLoaded fired');
        ChatBot.init();
    });
} else {
    console.log('[CHATBOT] Document already loaded, initializing now');
    ChatBot.init();
}

// Make ChatBot methods globally accessible for inline onclick handlers
window.ChatBot = ChatBot;
console.log('[CHATBOT] v3.1.3 Ready - Fixed Header Overflow & Z-Index Issues');
console.log('[CHATBOT] window.ChatBot assigned:', window.ChatBot !== undefined);
