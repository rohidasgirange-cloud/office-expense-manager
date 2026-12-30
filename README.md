# Second Opinion – Office Expense Manager

**One Stop for Property Solution** — ऑफिसचं उत्पन्न, खर्च, बिल्डर पेमेंट आणि खर्च मंजुरीसाठी वेब ॲप.

- Frontend: HTML / CSS / JavaScript (GitHub Pages वर चालतं, build ची गरज नाही)
- Backend: Supabase free plan (Login, Database, Bill storage)

## काय काय आहे

| भाग | कोण | काय |
|---|---|---|
| Dashboard | सगळे | Admin: एकूण उत्पन्न, मंजूर खर्च, शिल्लक, बिल्डरला द्यायची बाकी, pending खर्च, ६ महिन्यांचा चार्ट. Member: फक्त स्वतःचे खर्च |
| Income / उत्पन्न | Admin | Agreement to Sale (ऑफिस ₹11,400), Supplementary Deed (ऑफिस ₹10,300), Other (हाताने). उरलेली रक्कम आपोआप "बिल्डरला द्यायची". "Mark paid" बटण |
| Add Expense | सगळे | तारीख, कॅटेगरी, वर्णन, रक्कम, बिलाचा फोटो / PDF. स्टेटस Pending |
| Approvals / मंजुरी | Admin | बिलासकट pending खर्च, Approve / Reject (कारणासह). फक्त Approved खर्च बॅलन्समधून वजा |
| Reports | Admin | महिन्यानुसार, कॅटेगरीनुसार, व्यक्तीनुसार. Excel/CSV डाउनलोड (बिल लिंकसह) + Audit trail |
| Team | Admin | नाव, Role, Active/Inactive |
| Attendance / हजेरी | सगळे | Member: Check In / Check Out बटण (वेळ server ची, फोनचं location सोबत). Admin: आजची हजेरी, Late marks, रजा/गैरहजर/half day दुरुस्ती, 26 ते 25 पगार cycle चा महिन्याचा रिपोर्ट + CSV |

**कोणतीही नोंद कायमची डिलीट होत नाही** — database मध्येच delete बंद आहे. चुकीची receipt → *Cancel* (कारणासह), चुकीचा खर्च → *Reject*. प्रत्येक बदल `audit_log` मध्ये कोणी, कधी, काय बदललं यासह कायम राहतो. अपलोड केलेलं बिल बदलता / काढता येत नाही.

## फाइल्स

```
index.html        ॲपचं पान
css/style.css     डिझाइन (gold + brown)
js/config.js      Supabase URL / key, कॅटेगरी, दर
js/app.js         ॲपचा सगळा कोड
schema.sql        Supabase database + security + storage
logo.png          कंपनीचा लोगो (तुम्ही अपलोड करायचा)
```

---

## सेटअप (एकदाच, साधारण २०–३० मिनिटं)

### पायरी 1 — Supabase प्रोजेक्ट बनवा
1. https://supabase.com वर जा → **Start your project** → GitHub किंवा email ने sign up.
2. **New project** → Name: `office-expense-manager` → Database password (कुठेतरी लिहून ठेवा) → Region: **South Asia (Mumbai)** → **Create**.
3. २ मिनिटं थांबा, प्रोजेक्ट तयार होईल.

### पायरी 2 — Database बनवा
1. डावीकडे **SQL Editor** → **New query**.
2. नवीन (रिकाम्या) प्रोजेक्टसाठी फक्त `full-schema.sql` पुरेशी आहे (schema.sql + attendance.sql + stationery-assets.sql + salary.sql + notices.sql + employee-profile.sql + team-today.sql एकत्र). आधीच full-schema चालवलेल्या प्रोजेक्टवर नवीन भागांसाठी या क्रमाने चालवा: `stationery-assets.sql`, `salary.sql`, `notices.sql`, `employee-profile.sql`, `team-today.sql` (पुन्हा चालवल्या तरी चालतात). किंवा या repo मधली `schema.sql` फाइल उघडा, सगळा मजकूर कॉपी करून तिथे पेस्ट करा → **Run**.
3. खाली "Success. No rows returned" दिसलं की झालं.

### पायरी 2A — हजेरी (Attendance) चालू करा
SQL Editor → New query → `attendance.sql` चा सगळा मजकूर पेस्ट करा → **Run**. (schema.sql नंतर एकदाच.) Late mark ची वेळ आणि सुट्टीचा दिवस `js/config.js` → `ATTENDANCE` मध्ये बदलता येतो.

### पायरी 2B — फोटो Google Drive मध्ये (मोफत जागा जास्त)
Supabase मोफत प्लॅनमध्ये फाइल्ससाठी फक्त 1 GB आहे. म्हणून बिलं, वस्तूंचे फोटो, payment screenshot आणि हजेरीचे फोटो Google Drive मध्ये ठेवा:
`drive-photos.gs` मधल्या सूचनेप्रमाणे Drive खात्यात Apps Script Web app deploy करा, आणि मिळालेली URL `js/config.js` → `DRIVE_UPLOAD_URL` मध्ये टाका.

### पायरी 2C — रोज संध्याकाळी Google Sheet backup (2 ठिकाणी)
`daily-sheet-backup.gs` हा script rohidasgirange13@gmail.com आणि secondopnion@gmail.com या दोन्ही खात्यांत टाका. रोज रात्री 9 वाजता सगळे खर्च, payment, हजेरी, ये-जा, रजा, स्टेशनरी, कंपनी वस्तू आणि पगार यांची नोंद (कर्मचाऱ्यांची खाजगी माहिती, PAN/आधार सोडून) त्या खात्याच्या Drive मधल्या Sheet मध्ये जाते, आणि त्या दिवसाची वेगळी copy पण राहते. पायऱ्या फाइलच्या सुरुवातीला आहेत.

### पायरी 3 — Login सेटिंग्ज
1. **Authentication → Sign In / Providers** → *Email* चालू ठेवा. **Allow new users to sign up** बंद (OFF) करा — म्हणजे बाहेरचं कोणी स्वतः अकाउंट बनवू शकणार नाही.
2. **Authentication → URL Configuration** → *Site URL* मध्ये तुमच्या ॲपची लिंक टाका (पायरी 6 नंतर मिळेल):
   `https://rohidasgirange-cloud.github.io/office-expense-manager/`
   आणि तीच लिंक *Redirect URLs* मध्ये पण Add करा. (Forgot password साठी लागतं.)

### पायरी 4 — 8 युजर्स बनवा
1. **Authentication → Users → Add user → Create new user**.
2. Email, Password टाका, **Auto Confirm User** ✔ करा → Create. प्रत्येक टीम मेंबरसाठी असंच करा.
3. आता स्वतःला Admin बनवा: **SQL Editor** मध्ये (email बदलून) चालवा:
   ```sql
   update public.profiles set role = 'admin', full_name = 'Rohidas Girange'
   where email = 'tumcha-email@gmail.com';
   ```
4. बाकी मेंबर्सची नावं ॲपमध्ये **Team** पानावरून टाकता येतील.

### पायरी 5 — ॲपला Supabase जोडा
1. Supabase मध्ये **Project Settings → API** (किंवा **Data API / API Keys**).
2. **Project URL** आणि **anon public** key कॉपी करा.
3. GitHub वर repo मध्ये `js/config.js` उघडा → ✏️ (Edit) → या दोन ओळी बदला:
   ```js
   SUPABASE_URL: "https://xxxxxxxx.supabase.co",
   SUPABASE_ANON_KEY: "eyJhbGciOi...",
   ```
4. **Commit changes**.

> anon key सार्वजनिक ठेवणं सुरक्षित आहे — डेटा Row Level Security ने सुरक्षित आहे. **service_role key कधीही इथे टाकू नका.**

### पायरी 6 — लोगो टाका
repo मध्ये **Add file → Upload files** → तुमचा लोगो `logo.png` या नावाने अपलोड करा → Commit. (लोगो नसेल तर ॲप "SO" अक्षरं दाखवतं.)

### पायरी 7 — GitHub Pages वर ॲप लाईव्ह करा
1. repo → **Settings → Pages**.
2. *Source*: **Deploy from a branch** → Branch: **main**, Folder: **/ (root)** → **Save**.
3. १–२ मिनिटांनी लिंक मिळेल:
   **https://rohidasgirange-cloud.github.io/office-expense-manager/**
4. ही लिंक टीमला पाठवा. मोबाईलवर Chrome मध्ये उघडून ⋮ → **Add to Home screen** केलं की ॲपसारखं आयकॉन येईल.

---

## नेहमीची कामं

- **नवीन मेंबर:** पायरी 4 प्रमाणे Add user → ॲपमध्ये Team → नाव → Save.
- **मेंबर सोडून गेला:** Team → *Active* अनटिक → Save. (त्याच्या जुन्या नोंदी तशाच राहतात.)
- **दर बदलले (₹11,400 / ₹10,300):** `schema.sql` मधलं `income_before` function दोन आकडे बदलून SQL Editor मध्ये पुन्हा Run करा, आणि `js/config.js` मधले `DEAL_TYPES` पण बदला. जुन्या नोंदी बदलत नाहीत.
- **कॅटेगरी बदलायच्या:** `js/config.js` → `CATEGORIES`.
- **ऑडिटसाठी:** Reports → तारखा निवडा → *Expenses (Excel/CSV)* — प्रत्येक खर्चासोबत बिलाची लिंक (90 दिवस चालते) आणि कायमचा फाइल पाथ. *Audit trail* मध्ये प्रत्येक बदलाचा इतिहास.

## Free plan मर्यादा
Supabase free: 500 MB database, 1 GB फाइल storage. ॲप मोठे फोटो आपोआप लहान (compress) करतं, त्यामुळे हजारो बिलं बसतात. एक आठवडा कोणीच वापरलं नाही तर free प्रोजेक्ट *pause* होतो — Supabase dashboard मधून **Restore** केलं की डेटा परत चालू होतो.
