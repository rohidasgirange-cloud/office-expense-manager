/* SO Team: "SO मदत" help bot. Free, works inside the app with no outside AI service.
   It answers only questions about the SO Team app, in Marathi, from the list below. */
(function () {
  'use strict';
  const AVATAR = `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#1e1b4b"/>
    <rect x="30.5" y="8" width="3" height="7" rx="1.5" fill="#c4b5fd"/><circle cx="32" cy="8" r="3" fill="#f472b6"/>
    <rect x="14" y="15" width="36" height="28" rx="11" fill="#f5f3ff"/><rect x="18" y="20" width="28" height="17" rx="8" fill="#111827"/>
    <rect x="22.5" y="25" width="6" height="6" rx="3" fill="#22d3ee"/><rect x="35.5" y="25" width="6" height="6" rx="3" fill="#22d3ee"/>
    <rect x="10" y="24" width="4" height="10" rx="2" fill="#c4b5fd"/><rect x="50" y="24" width="4" height="10" rx="2" fill="#c4b5fd"/>
    <path d="M20 46h24a6 6 0 0 1 6 6v6H14v-6a6 6 0 0 1 6-6z" fill="#f5f3ff"/><text x="32" y="55" text-anchor="middle" font-size="7" font-weight="700" font-family="Arial" fill="#7c3aed">SO</text></svg>`;

  // Each topic: words that point to it (Marathi, English, and Marathi typed in English letters) and the answer.
  // a: answer for everyone; adm: extra lines only Admin sees.
  const KB = [
    { id: 'leave', t: 'रजा (Leave) कशी टाकायची', k: ['रजा', 'सुट्टी', 'leave', 'raja', 'sutti', 'chutti', 'छुट्टी', 'apply', 'अर्ज'],
      a: `रजेचा अर्ज असा टाका:
1. खालच्या पट्टीतलं मधलं बटन (Check In) किंवा ☰ More → Attendance / हजेरी उघडा.
2. खाली "Leave / रजा" कार्डमध्ये From (पासून) आणि To (पर्यंत) तारीख निवडा.
3. प्रकार निवडा: पगारी रजा, बिनपगारी रजा किंवा अर्धा दिवस.
4. कारण लिहा.
5. "माझं काम कोण पाहणार" मध्ये सहकारी निवडा, आणि बाकी कामांची यादी लिहा (एका ओळीत एक काम).
6. "Apply for leave / अर्ज पाठवा" दाबा.

पुढे काय होतं: अर्ज आधी तुम्ही निवडलेल्या सहकाऱ्याकडे जातो. त्यांनी कामं स्वीकारली की तो Admin कडे मंजुरीसाठी जातो. सगळ्या मंजुरी मिळवून घेण्याची जबाबदारी रजा घेणाऱ्याची आहे.

रजा आधीच घेतली आणि अर्ज नंतर टाकला, तर तो उशिरा अर्ज धरला जातो. त्याला जास्त वेळ लागतो आणि मंजुरी होईपर्यंत त्या दिवसांचा पगार थांबू शकतो.`,
      adm: `Admin साठी: सहकाऱ्याने स्वीकारलेले अर्ज Attendance → "Leave / रजा" टॅबमध्ये आणि Home वर दिसतात. तिथून Approve किंवा Reject करा.` },
    { id: 'handover', t: 'सहकाऱ्याने सोपवलेलं काम स्वीकारणं', k: ['स्वीकार', 'handover', 'सोपव', 'काम दिलं', 'accept', 'swikar', 'alternate', 'तुमच्याकडे काम'],
      a: `कोणी रजेवर जाताना तुम्हाला काम सोपवलं, तर "तुमच्याकडे काम" असं notification येतं.
1. Attendance पेजवर सगळ्यात वर ते कार्ड दिसतं.
2. बाकी कामांची यादी वाचा आणि "स्वीकारा" दाबा. जमत नसेल तर कारणासह नाकारा.
स्वीकारलेली कामं "📌 मी स्वीकारलेली कामं" कार्डमध्ये आणि Home वर दिसत राहतात.` },
    { id: 'checkin', t: 'Check In कसं करायचं', k: ['check in', 'checkin', 'चेक इन', 'हजेरी लाव', 'in kas', 'in kasa', 'इन', 'attendance', 'हजेरी', 'hajeri'],
      a: `Check In असं करा:
1. खालच्या पट्टीतलं मधलं गोल "Check In" बटन दाबा.
2. कुठे काम करताय ते निवडा: ऑफिस (Karvenagar किंवा Bhugaon), रजिस्ट्रेशन ऑफिस किंवा बाहेर (साईट). रजिस्ट्रेशन ऑफिस किंवा बाहेर असेल तर ठिकाण आणि कामं लिहा.
3. लाईव्ह फोटो काढा. फोटोवर वेळ, तारीख आणि पत्ता आपोआप छापला जातो.
4. फोनने location ची परवानगी मागितली तर Allow करा.
5. "✅ Check In" दाबा.

लक्षात ठेवा: पहिल्यांदा "माझी माहिती" पूर्ण केल्याशिवाय हजेरी लागत नाही.` },
    { id: 'checkout', t: 'Check Out कसं करायचं', k: ['check out', 'checkout', 'चेक आउट', 'आउट', 'out kas', 'निघताना', 'out'],
      a: `Check Out असं करा:
1. खालचं मधलं बटन दाबा (In केल्यानंतर त्यावर "Check Out" लिहिलेलं असतं).
2. लाईव्ह फोटो काढा आणि "🏁 Check Out" दाबा.
Out झाल्यावर त्या बटनावर "Out" दिसतं, आणि रात्री 12 नंतर परत "Check In" येतं.

साईट बदल न करता शेवटच्या ठिकाणापासून 500 मीटरपेक्षा दूरून Out केलं, तर ॲप कारण विचारतं. ते Abhijeet सरांकडे मंजुरीसाठी जातं.` },
    { id: 'site', t: 'दिवसात दुसऱ्या साईटवर जाणं (साईट बदल)', k: ['साईट बदल', 'site change', 'site badal', 'दुसऱ्या साईट', 'साईट', 'site', 'reached', 'पोहोच', 'पोच'],
      a: `दिवसात दुसऱ्या साईटवर जाताना:
1. Attendance पेजवर "🔄 साईट बदल / Site change" दाबा.
2. कुठे जाताय ते निवडा, कारण लिहा (compulsory) आणि फोटो काढा. Abhijeet सरांना लगेच notification जातं.
3. नवीन साईटवर पोहोचल्यावर "📍 नवीन साईटवर In" दाबून तिथून फोटो काढा.
4. काम संपलं की तिथूनच Check Out करा. तेव्हा दिवसाची हजेरी संपते.

हे न करता सरळ दुसऱ्या ठिकाणाहून Out केलं, तर ॲप कारण आणि तपशील विचारतं आणि ते मंजुरीसाठी जातं.` },
    { id: 'late', t: 'Late (उशीर) कधी लागतो', k: ['late', 'लेट', 'उशीर', 'उशिरा', 'ushir', 'office time', 'ऑफिस टाइम', 'वेळ किती', 'timing', 'वाजता'],
      a: `ऑफिसची वेळ सकाळी 10:00 ते संध्याकाळी 7:00 आहे.
सकाळी 10:14 पर्यंत In केलं तर ठीक. 10:15 किंवा नंतर In केलं तर Late mark लागतो.
महिन्यात किती late marks माफ आणि किती late marks नंतर किती पगार कट, हे Admin च्या पगार सेटिंगप्रमाणे ठरतं.
तुमचे late marks Attendance पेजवर "My attendance" मध्ये दिसतात.`,
      adm: `Admin साठी: Team पेजवर एखाद्या व्यक्तीसाठी "⏰ No late mark" लावलं की त्या तारखेपासून त्यांना late लागत नाही.` },
    { id: 'fix', t: 'मिसपंच / वेळ दुरुस्ती', k: ['मिसपंच', 'मिस पंच', 'miss punch', 'misspunch', 'missed', 'दुरुस्ती', 'correction', 'वेळ चुक', 'विसरलो', 'विसरले', 'visarlo', 'time adjust', 'adjust', 'राहिलं'],
      a: `In किंवा Out करायचं राहिलं, किंवा वेळ चुकली असेल तर:
1. Attendance पेजवर "⏱ Missed punch / वेळ दुरुस्ती" कार्डमध्ये "＋ विनंती टाका" दाबा.
2. तारीख निवडा (आजची किंवा मागच्या 31 दिवसांतली).
3. जी वेळ बदलायची ती लिहा: In, Out किंवा दोन्ही.
4. कारण लिहा आणि "मंजुरीसाठी पाठवा" दाबा.
Admin ने मंजूर केल्यावरच हजेरी बदलते, आणि त्या दिवसाला "✎ दुरुस्ती" अशी खूण दिसते. मंजुरीआधी विनंती रद्दही करता येते.`,
      adm: `Admin साठी: विनंत्या Attendance पेजवर सगळ्यात वर आणि Home वर दिसतात. स्वतःची विनंती दुसऱ्या Admin ने मंजूर करायची.` },
    { id: 'woff', t: 'Weekly off (साप्ताहिक सुट्टी)', k: ['weekly off', 'वीकली', 'साप्ताहिक', 'weekoff', 'week off', 'रविवार', 'sunday'],
      a: `तुमचा weekly off Attendance पेजवर "Weekly off / साप्ताहिक सुट्टी" कार्डमध्ये दिसतो. निवडलेला नसेल तर रविवार धरला जातो.
बदलायचा असेल तर हवा तो दिवस निवडून "मंजुरीसाठी पाठवा" दाबा. Admin ने मंजूर केल्यावर तो पक्का होतो.`,
      adm: `Admin साठी: Attendance → "Weekly off" टॅबमध्ये विनंत्या मंजूर करा, किंवा प्रत्येकाचा दिवस "Change…" ने बदला.` },
    { id: 'expense', t: 'खर्च (Expense) कसा टाकायचा', k: ['खर्च', 'expense', 'kharch', 'बिल', 'bill', 'पैसे परत', 'reimburse', 'paise'],
      a: `ऑफिसचा खर्च असा टाका:
1. खालच्या पट्टीत "💵 Expenses" दाबा.
2. तारीख आणि कॅटेगरी निवडा.
3. वस्तू खरेदी की सेवा/चार्जेस ते निवडा.
4. काय काय घेतलं ते लिहा (नाव, नग, रक्कम). एकूण रक्कम आपोआप येते.
5. वस्तू खरेदी असेल तर वस्तूचा फोटो compulsory.
6. बिलाचा फोटो किंवा PDF टाका. बिल नसेल तर "बिल उपलब्ध नाही" टिक करा.
7. "Submit for approval" दाबा.

पुढे: Admin मंजूर करतो, मग पैसे दिले जातात. पैसे मिळाले की ॲपमध्ये Accept करा. खर्चाचा status "My Expenses" मध्ये दिसतो.`,
      adm: `Admin साठी: Approvals पेजवर खर्च मंजूर करा आणि Payments पेजवरून पैसे दिल्याची नोंद करा.` },
    { id: 'stationery', t: 'स्टेशनरी मागणी', k: ['स्टेशनरी', 'stationery', 'पेन', 'कागद', 'फाईल', 'printer', 'प्रिंटर', 'xerox'],
      a: `स्टेशनरी हवी असेल तर:
1. Home वर "Stationery" किंवा ☰ More → Stationery / स्टेशनरी उघडा.
2. काय आणि किती हवं ते लिहून विनंती पाठवा.
खरेदी करणारी व्यक्ती ती पाहून आणते, आणि status तिथेच दिसतो.` },
    { id: 'assets', t: 'कंपनीच्या वस्तू (Assets) आणि परत देणं', k: ['asset', 'assets', 'sim card', 'सिम कार्ड', 'वस्तू', 'मोबाईल', 'सिम', 'sim', 'laptop', 'लॅपटॉप', 'return', 'परत द्या', 'handover asset'],
      a: `कंपनीने दिलेल्या वस्तू (मोबाईल, सिम, लॅपटॉप इत्यादी) Home वर "Assets" मध्ये दिसतात.
1. नवीन वस्तू टाकताना तुमचं नाव आपोआप येतं. फोटो टाका (सिम कार्डला फोटो ऐच्छिक).
2. एकदा टाकलेली नोंद फक्त Admin बदलू शकतो.
3. वस्तू परत द्यायची किंवा दुसऱ्याकडे सोपवायची असेल तर त्या ओळीत "Return / Handover" दाबा. समोरच्या व्यक्तीने स्वीकारल्यावर ती नोंद बदलते.` },
    { id: 'salary', t: 'पगार आणि पगार स्लिप', k: ['पगार', 'salary', 'pagar', 'स्लिप', 'slip', 'पगार कट', 'cut', 'payslip'],
      a: `तुमचा पगार ☰ More → "My Salary / माझा पगार" मध्ये दिसतो.
Admin ने मंजूर केलेल्या पगार स्लिप तिथे दिसतात: हजर दिवस, रजा, late marks, कट आणि एकूण पगार.
पगाराबद्दल शंका असेल तर Admin शी बोला.`,
      adm: `Admin साठी: Salary पेजवर प्रत्येकाचा पगार, late चा नियम आणि महिन्याच्या स्लिप बनवून मंजूर करता येतात.` },
    { id: 'profile', t: 'माझी माहिती (My details) आणि बदल', k: ['माझी माहिती', 'my details', 'profile', 'प्रोफाईल', 'पॅन', 'pan', 'आधार', 'aadhaar', 'aadhar', 'मोबाईल नंबर बदल', 'पत्ता बदल', 'details'],
      a: `पहिल्यांदा ॲप वापरताना "माझी माहिती" पूर्ण करावी लागते: फोटो, जन्मतारीख, मोबाईल, PAN, आधार, emergency contact, पत्ता, जॉइनिंग तारीख इत्यादी. ती पूर्ण केल्याशिवाय हजेरी, रजा, खर्च आणि स्टेशनरी वापरता येत नाही.

माहिती पूर्ण झाल्यावर काही बदलायचं असेल तर ☰ More → "My details" मध्ये बदल करून पाठवा. तो बदल Admin कडे मंजुरीसाठी जातो आणि मंजुरीनंतरच लागू होतो.

तुमची माहिती फक्त तुम्ही आणि Admin बघू शकतात, इतर कर्मचारी नाही.` },
    { id: 'notice', t: 'सूचना (Notice board)', k: ['सूचना', 'notice', 'नोटीस', 'notices', 'सूचना फलक'],
      a: `ऑफिसच्या सूचना ☰ More → "Notice board / सूचना" मध्ये आहेत. नवीन सूचना आली की पॉपअप आणि notification येतं.
सूचना वाचली की "✔ वाचलं" दाबा. कोणीही नवीन सूचना टाकू शकतो, ती सगळ्यांना लगेच जाते.` },
    { id: 'gallery', t: 'Gallery (फोटो आणि व्हिडिओ)', k: ['gallery', 'गॅलरी', 'फोटो टाक', 'photo upload', 'video', 'व्हिडिओ', 'album', 'अल्बम'],
      a: `खालच्या पट्टीत "📸 Gallery" आहे.
1. "Add photos / videos" मध्ये फोटो किंवा व्हिडिओ निवडा (एकावेळी अनेक).
2. हवं तर इव्हेंटचं नाव आणि तारीख द्या, मग "Add" दाबा.
फोटो-व्हिडिओ मूळ HD क्वालिटीत ऑफिसच्या Google Drive मध्ये जातात. सगळे सगळ्यांचे फोटो तारखेनुसार बघू शकतात. मोठा व्हिडिओ जाईपर्यंत पेज उघडं ठेवा.
कर्मचारी फोटो काढू किंवा बदलू शकत नाहीत.`,
      adm: `Admin साठी: "＋ नवीन अल्बम" ने अल्बम बनवा, "☑ निवडा" ने फोटो निवडून अल्बममध्ये हलवा किंवा डिलीट करा (Drive च्या Trash मध्ये जातात).` },
    { id: 'work', t: 'Outdoor work report (बाहेरच्या कामांचा रिपोर्ट)', k: ['work report', 'outdoor', 'बाहेरच्या कामा', 'कामांचा रिपोर्ट', 'रिपोर्ट', 'report', 'pending काम', 'काम झालं'],
      a: `Home वर "Outdoor work" किंवा ☰ More → "Outdoor work report" मध्ये दिवसाची बाहेरची कामं दिसतात: कोणी टाकली, कोणी सांगितली, ठिकाण, वेळ आणि फोटो.
Check In किंवा साईट बदल करताना लिहिलेली कामं इथे येतात. पुढच्या साईट बदलाच्या किंवा Check Out च्या वेळी ॲप आधीच्या प्रत्येक कामासाठी Done की Pending ते विचारतं.` },
    { id: 'partners', t: 'Partners: बिल्डरची रजिस्ट्रेशन आणि खर्च', k: ['partner', 'पार्टनर', 'बिल्डर', 'builder', 'lineup', 'लाईनअप', 'स्टॅम्प ड्युटी', 'stamp duty', 'registration status', 'रजिस्ट्रेशन', 'mis', 'एमआयएस', 'प्रोजेक्ट', 'project'],
      a: `☰ More → "Partners / पार्टनर्स" मध्ये आपण ज्या बिल्डरसाठी काम करतो ते सगळे आहेत.
1. पार्टनर निवडा, मग प्रोजेक्ट निवडा.
2. प्रोजेक्टमध्ये "＋ Registration" ने कस्टमरची नोंद टाका: विंग, फ्लॅट, नाव, मोबाईल, स्टॅम्प ड्युटी, रजिस्ट्रेशनची तारीख आणि वेळ.
3. काम पुढे गेलं की त्या ओळीवर दाबून Status बदला: Lineup → Documents ready → Registered → Index II → Delivered. स्टॅम्प ड्युटी भरली की टिक करा, रजिस्ट्रेशननंतर Document no. टाका.
4. त्या कामाचा खर्च "＋ Expense" ने टाका, बिलाच्या फोटोसह.
5. "📊 MIS उघडा" ने त्या प्रोजेक्टची Google Drive मधली MIS शीट उघडते.
पुढची रजिस्ट्रेशन "Registration lineup" मध्ये तारखेनुसार दिसतात. PAN, आधार नंबर इथे टाकू नका.`,
      adm: `Admin साठी: "＋ Partner" ने नवीन बिल्डर आणि "＋ Project" ने प्रोजेक्ट जोडा. प्रोजेक्टमध्ये MIS शीटची लिंक टाकता येते.` },
    { id: 'calendar', t: 'Team calendar', k: ['calendar', 'कॅलेंडर', 'कोण रजेवर', 'सुट्ट्या'],
      a: `☰ More → "Team calendar / कॅलेंडर" मध्ये कोण कधी रजेवर आहे, weekly off आणि सुट्ट्या दिसतात.` },
    { id: 'notif', t: 'Notifications (🔔)', k: ['notification', 'नोटिफिकेशन', 'bell', 'घंटी', '🔔', 'alert'],
      a: `वरच्या उजव्या कोपऱ्यातल्या 🔔 वर तुमची सगळी notifications आहेत: मंजुरी, नाकारलं, तुमच्याकडे काम, नवीन सूचना इत्यादी. लाल आकडा म्हणजे न वाचलेली.` },
    { id: 'update', t: 'ॲपचा नवीन बदल दिसत नाही / Refresh', k: ['refresh', 'रिफ्रेश', 'update', 'अपडेट', 'जुनं दिसतं', 'नवीन दिसत नाही', 'बदल दिसत', 'reload', 'hang', 'चालत नाही'],
      a: `वरच्या उजव्या कोपऱ्यातलं "Refresh" दाबा. नवीन माहिती येते, आणि ॲपचा नवीन बदल आला असेल तर ॲप आपोआप नव्या आवृत्तीत उघडतं.
तरी जुनं दिसलं तर ॲप एकदा पूर्ण बंद करून परत उघडा.` },
    { id: 'install', t: 'फोनवर ॲप कसं ठेवायचं', k: ['install', 'इन्स्टॉल', 'home screen', 'होम स्क्रीन', 'download', 'डाउनलोड', 'app kasa', 'shortcut', 'आयकॉन', 'icon'],
      a: `हे वेब ॲप आहे, Play Store वरून घ्यायची गरज नाही.
• Android (Chrome): ॲपची लिंक उघडा → वरचे ⋮ → "Add to Home screen" / "Install app".
• iPhone (Safari): लिंक उघडा → खालचं Share बटन → "Add to Home Screen".
मग फोनवर SO Team चं आयकॉन येतं.` },
    { id: 'password', t: 'पासवर्ड आणि लॉगिन', k: ['password visar', 'पासवर्ड विसर', 'password', 'पासवर्ड', 'login', 'लॉगिन', 'logout', 'लॉगआउट', 'पासवर्ड विसर', 'forgot', 'sign in'],
      a: `पासवर्ड बदलायचा असेल तर ☰ More उघडा आणि खाली "Password" दाबा.
पासवर्ड विसरला असेल तर लॉगिन पेजवर तुमचा ईमेल टाकून "Forgot password?" दाबा. ईमेलवर नवीन पासवर्डची लिंक येते. अडचण आली तर Admin ला सांगा.
लॉगआउट करायचं असेल तर ☰ More → खाली "Logout".` },
    { id: 'privacy', t: 'माझी माहिती कोण बघू शकतं', k: ['कोण बघू शकत', 'कोणाला दिसते', 'कोण बघ', 'privacy', 'प्रायव्हसी', 'कोणाला दिसत', 'दिसेल का', 'safe', 'सुरक्षित'],
      a: `तुमची वैयक्तिक माहिती (PAN, आधार, पगार, रजेचं कारण) फक्त तुम्ही आणि Admin बघू शकतात. इतर कर्मचाऱ्यांना ती दिसत नाही.
हजेरीचे आणि साईटचे फोटो, बाहेरच्या कामांचा रिपोर्ट, Gallery आणि सूचना टीममधल्या सगळ्यांना दिसतात.` },
    { id: 'delete', t: 'चुकीची नोंद काढायची आहे', k: ['delete', 'डिलीट', 'काढून टाक', 'चुकीची नोंद', 'remove', 'खोड'],
      a: `ॲपमध्ये नोंदी डिलीट होत नाहीत, म्हणजे हिशोब आणि हजेरी सुरक्षित राहते.
चूक झाली असेल तर: खर्च, रजा किंवा विनंती "Cancel" करा किंवा Admin कडून Reject करून घ्या. हजेरीची वेळ चुकली असेल तर "Missed punch / वेळ दुरुस्ती" विनंती टाका.` }
  ];
  const CHIPS = ['leave', 'checkin', 'fix', 'expense', 'site', 'late', 'salary'];
  const OUT = `मी फक्त SO Team ॲपबद्दल मदत करू शकतो: हजेरी, रजा, मिसपंच, खर्च, स्टेशनरी, वस्तू, पगार, सूचना, Gallery इत्यादी.
ॲपच्या बाहेरच्या प्रश्नांची उत्तरं मी देत नाही. खालीलपैकी एखादा विषय निवडा, किंवा ॲपबद्दलचा प्रश्न परत वेगळ्या शब्दांत विचारा.`;
  const HELLO = n => `नमस्कार${n ? ' ' + n : ''}! 🙏 मी SO मदत. SO Team ॲप कसं वापरायचं ते मराठीत सांगतो.
प्रश्न लिहा, उदा. "रजा कशी टाकायची?", किंवा खालचा विषय निवडा.`;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => ' ' + String(s || '').toLowerCase().replace(/[?!.,;:()"'“”‘’\-_/\\|]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';

  function find(q) {
    const t = norm(q); if (t.trim().length < 2) return null;
    let best = null, score = 0;
    KB.forEach(x => {
      let s = 0;
      x.k.forEach(k => { const kk = norm(k).trim(); if (kk && t.includes(kk)) s += Math.min(kk.length, 12); });
      if (s > score) { score = s; best = x; }
    });
    return score >= 3 ? best : null;
  }
  const isGreeting = q => /^(\s*)(hi|hello|hey|नमस्कार|नमस्ते|हाय|हॅलो|namaskar|namaste)\b/i.test(q.trim());
  const isThanks = q => /(thank|thanks|धन्यवाद|आभार|thx|ok thanks|बरं|ठीक आहे)/i.test(q);

  let open = false, box, ctx = {};
  // ---------- voice: the phone's own free speech (no outside service) ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const TTS = window.speechSynthesis;
  let mode = 'chat', rec = null, listening = false, voice = null;
  function pickVoice() {
    if (!TTS) return null;
    const vs = TTS.getVoices(); if (!vs.length) return null;
    const male = /male(?!.*female)|rishi|hemant|ravi|prabhat|madhur|kalpesh|\bman\b/i, female = /female|woman|lekha|kalpana|swara|aarohi|heera|neerja|sangeeta|google/i;
    const rank = v => {
      let r = 0; const l = (v.lang || '').toLowerCase().replace('_', '-');
      if (l.startsWith('mr')) r += 100; else if (l.startsWith('hi')) r += 60; else if (l === 'en-in') r += 20; else return -1;
      if (male.test(v.name)) r -= 50; if (female.test(v.name)) r += 15;
      if (/natural|neural|enhanced|premium|online/i.test(v.name)) r += 10;
      if (v.localService === false) r += 3;
      return r;
    };
    return vs.map(v => [rank(v), v]).filter(x => x[0] >= 0).sort((a, b) => b[0] - a[0]).map(x => x[1])[0] || null;
  }
  if (TTS) { voice = pickVoice(); TTS.onvoiceschanged = () => { voice = pickVoice(); }; }
  const speakText = t => String(t).replace(/<[^>]+>/g, ' ').replace(/[🙏😊✔✅⏳📍🔄🏁⏱✎📸💵☰＋→•⋮🔔]/g, ' ').replace(/\b(\d+)\.\s/g, '$1) ').replace(/\s+/g, ' ').trim();
  function speak(t) {
    if (!TTS || mode !== 'voice') return;
    TTS.cancel();
    const parts = speakText(t).match(/[^.।!?\n]+[.।!?]?/g) || [];
    parts.forEach(p => { const u = new SpeechSynthesisUtterance(p.trim()); if (!u.text) return;
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'mr-IN';
      u.rate = 0.95; u.pitch = 1.08; TTS.speak(u); });
  }
  function setMode(m) {
    mode = m; box.classList.toggle('voice', m === 'voice');
    box.querySelectorAll('[data-sobmode]').forEach(b => b.classList.toggle('on', b.dataset.sobmode === m));
    if (m === 'chat' && TTS) TTS.cancel();
    if (m === 'voice') {
      if (!SR) add('bot', fmt('या ॲपमध्ये थेट बोलून ऐकता येत नाही, पण उत्तरं मी बोलून सांगेन.' + (isIOS ? '\nप्रश्न बोलून विचारायला: प्रश्नाच्या जागेत दाबा आणि कीबोर्डवरचं 🎤 बटन दाबा.' : '')));
      else add('bot', fmt('🎤 बटन दाबा आणि मराठीत प्रश्न विचारा. मी उत्तर बोलून सांगेन.'));
    }
  }
  let ttsReady = false;
  function unlockTTS() {   // iPhone lets the page speak only after a tap; this empty line inside the tap unlocks it
    if (!TTS || ttsReady) return; ttsReady = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; TTS.speak(u); } catch (_) {}
  }
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  function typeInstead(why) {
    const inp = box.querySelector('.sob-in input');
    add('bot', fmt(why + (isIOS ? '\n\niPhone वर: खालच्या प्रश्नाच्या जागेत दाबा आणि कीबोर्डवरचं 🎤 (Dictation) बटन दाबून बोला. ते दिसत नसेल तर Settings → General → Keyboard → "Enable Dictation" चालू करा.' : '\n\nप्रश्नाच्या जागेत दाबा आणि कीबोर्डवरचं 🎤 बटन दाबून बोला.')));
    setTimeout(() => inp.focus(), 50);
  }
  const blog = (c, m) => { try { if (window.soLogErr) window.soLogErr('bot ' + c, m + ' | SR=' + !!SR + ' TTS=' + !!TTS); } catch (_) {} };
  function listen() {
    unlockTTS();
    blog('mic tap', 'mode=' + mode);
    if (!SR) { blog('mic', 'no SpeechRecognition'); return typeInstead('या ब्राउझरमध्ये ॲपला थेट बोलून ऐकता येत नाही.'); }
    if (listening) { try { rec.stop(); } catch (_) {} return; }
    if (TTS) TTS.cancel();
    const inp = box.querySelector('.sob-in input'), mic = box.querySelector('.sob-mic');
    const langs = ['mr-IN', 'hi-IN', 'en-IN'];
    const start = li => {
      rec = new SR(); rec.lang = langs[li]; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
      let final = '', failed = false, heard = false;
      rec.onstart = () => { inp.placeholder = '🎤 ऐकतोय… बोला'; };
      rec.onresult = e => { heard = true; let t = ''; for (let i = 0; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) final = t; } inp.value = t; };
      rec.onerror = e => {
        failed = true; blog('mic error', rec.lang + ' ' + e.error);
        if (e.error === 'language-not-supported' && li < langs.length - 1) { failed = 'retry'; return; }
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') typeInstead('माईक किंवा बोलून ऐकण्याची परवानगी मिळाली नाही. फोनच्या Settings मध्ये Safari / ब्राउझरला Microphone आणि Speech Recognition ची परवानगी द्या.');
        else if (e.error === 'no-speech') add('bot', 'काही ऐकू आलं नाही. 🎤 दाबून परत बोला.');
        else if (e.error !== 'aborted') typeInstead('बोलणं ऐकता आलं नाही (' + e.error + ').');
      };
      rec.onend = () => {
        listening = false; mic.classList.remove('rec'); inp.placeholder = 'प्रश्न लिहा… उदा. रजा कशी टाकायची?';
        if (failed === 'retry') return start(li + 1);
        const q = (final || inp.value).trim(); inp.value = '';
        if (q) return ask(q);
        if (!failed && !heard) add('bot', 'काही ऐकू आलं नाही. 🎤 दाबून परत बोला.');
      };
      try { rec.start(); listening = true; mic.classList.add('rec'); add('bot', '🎤 ऐकतोय… बोला.'); } catch (err) { blog('mic start', String(err && err.message || err)); listening = false; mic.classList.remove('rec'); typeInstead('बोलणं सुरू करता आलं नाही.'); }
    };
    start(0);
  }

  function fmt(a) { return esc(a).replace(/\n/g, '<br>'); }
  function add(who, html) {
    const list = box.querySelector('.sob-msgs');
    list.insertAdjacentHTML('beforeend', who === 'bot'
      ? `<div class="sob-row bot"><span class="sob-av">${AVATAR}</span><div class="sob-b">${html}${mode === 'voice' && TTS ? '<button type="button" class="sob-say" title="परत ऐका">🔊</button>' : ''}</div></div>`
      : `<div class="sob-row me"><div class="sob-b">${esc(html)}</div></div>`);
    list.scrollTop = list.scrollHeight;
    if (who === 'bot') { const last = list.lastElementChild.querySelector('.sob-b'); const c = last.cloneNode(true); c.querySelectorAll('.sob-chips,.sob-say').forEach(x => x.remove()); last.dataset.say = c.textContent; speak(c.textContent); }
  }
  function chips(ids) {
    return `<div class="sob-chips">${ids.map(id => { const x = KB.find(k => k.id === id); return x ? `<button type="button" data-sob="${id}">${esc(x.t)}</button>` : ''; }).join('')}</div>`;
  }
  function answer(x) {
    const extra = ctx.admin && x.adm ? `<br><br><span class="sob-adm">${fmt(x.adm)}</span>` : '';
    const rel = KB.filter(k => k.id !== x.id && CHIPS.includes(k.id)).slice(0, 3).map(k => k.id);
    add('bot', fmt(x.a) + extra + chips(rel));
  }
  function ask(q) {
    q = String(q || '').trim(); if (!q) return;
    add('me', q);
    setTimeout(() => {
      if (isGreeting(q) && !find(q)) return add('bot', fmt(HELLO(ctx.first)) + chips(CHIPS));
      if (isThanks(q) && !find(q)) return add('bot', 'आनंद झाला! 😊 ॲपबद्दल आणखी काही विचारायचं असेल तर लिहा.');
      const x = find(q);
      if (x) return answer(x);
      if (/(सगळे|सर्व|all|list|menu|विषय|काय काय|options|मदत|help)/i.test(q)) return add('bot', 'हे विषय मी सांगू शकतो:' + chips(KB.map(k => k.id)));
      add('bot', fmt(OUT) + chips(CHIPS));
    }, 250);
  }
  function toggle(v) {
    open = v === undefined ? !open : v;
    box.classList.toggle('on', open);
    if (open && !box.dataset.hi) { box.dataset.hi = '1'; add('bot', fmt(HELLO(ctx.first)) + chips(CHIPS)); }
    if (open) setTimeout(() => box.querySelector('.sob-in input').focus(), 80);
  }
  window.soBotMount = function (c) {
    ctx = c || {};
    if (document.getElementById('soBot')) return;
    const w = document.createElement('div');
    w.id = 'soBot';
    w.innerHTML = `<button type="button" class="sob-fab" aria-label="SO मदत">${AVATAR}<i></i></button>
      <div class="sob-panel" role="dialog" aria-label="SO मदत">
        <div class="sob-head"><span class="sob-av">${AVATAR}</span><div><b>SO मदत</b><div class="sob-sub">SO Team ॲपबद्दल मराठीत मदत</div></div><button type="button" class="sob-x" aria-label="Close">✕</button></div>
        <div class="sob-modes"><button type="button" data-sobmode="chat" class="on">💬 Chat / टाईप</button><button type="button" data-sobmode="voice">🎤 Voice / आवाज</button></div>
        <div class="sob-msgs"></div>
        <form class="sob-in"><button type="button" class="sob-mic" aria-label="बोलून विचारा">🎤</button><input type="text" placeholder="प्रश्न लिहा… उदा. रजा कशी टाकायची?" maxlength="300" autocomplete="off"><button type="submit" aria-label="Send">➤</button></form>
      </div>`;
    document.body.appendChild(w); box = w;
    w.querySelector('.sob-fab').onclick = () => toggle();
    w.querySelector('.sob-x').onclick = () => { if (TTS) TTS.cancel(); if (listening) try { rec.stop(); } catch (_) {} toggle(false); };
    w.querySelector('.sob-mic').onclick = () => listen();
    w.querySelectorAll('[data-sobmode]').forEach(b => b.onclick = () => { unlockTTS(); setMode(b.dataset.sobmode); });
    w.querySelector('.sob-in').onsubmit = e => { e.preventDefault(); unlockTTS(); const i = e.target.querySelector('input'); ask(i.value); i.value = ''; };
    w.addEventListener('click', e => { const sy = e.target.closest('.sob-say'); if (sy) { const m0 = mode; mode = 'voice'; speak(sy.closest('.sob-b').dataset.say || ''); mode = m0; return; } });
    w.addEventListener('click', e => { const b = e.target.closest('[data-sob]'); if (!b) return; const x = KB.find(k => k.id === b.dataset.sob); if (x) { add('me', x.t); setTimeout(() => answer(x), 200); } });
  };
  window.soBotUnmount = function () { const w = document.getElementById('soBot'); if (w) w.remove(); open = false; };
  window.soBotFind = find;   // for tests
})();
