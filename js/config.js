// =====================================================================
//  Second Opnion – Office Expense Manager : configuration
//  Supabase → Project Settings → API  मधून खालील दोन गोष्टी कॉपी करा.
//  (anon public key इथे ठेवणं सुरक्षित आहे — डेटा RLS ने सुरक्षित आहे.)
// =====================================================================
window.APP_CONFIG = {
  SUPABASE_URL: "https://pxeyrsaymmvsxyxphydx.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_SCJfAFuWDA2ZeaqfuBmEZg_fo3MmOl8",

  BRAND: "Second Opnion",
  APP_NAME: "SO Team Management",
  APP_SUB: "खर्च · हजेरी · स्टेशनरी · कंपनी वस्तू",
  TAGLINE: "One Stop for Property Solution",

  // Office share per deal type (must match schema.sql → income_before)
  DEAL_TYPES: {
    agreement_to_sale:  { label: "Agreement to Sale",  office: 11400 },
    supplementary_deed: { label: "Supplementary Deed", office: 10300 },
    other:              { label: "Other",              office: null }
  },

  // Expense categories — add / remove freely
  CATEGORIES: [
    "Travel / Petrol",
    "Auto / Cab",
    "Courier",
    "Printing & Xerox",
    "Stationery",
    "Tea & Refreshments",
    "Office Supplies",
    "Electricity / Internet / Mobile",
    "Registration Office Charges",
    "Repairs & Maintenance",
    "Rent",
    "Other"
  ],

  // Photos & bills on Google Drive: paste the Apps Script Web app URL here
  // (see drive-photos.gs). Empty = keep using Supabase storage.
  DRIVE_UPLOAD_URL: "https://script.google.com/macros/s/AKfycbylUr6gROFVu2Ncg1EL48StRTed7v44WoqfT4IrPNrPJxlamaRlmV4pbxoa9oQ35Spr/exec",

  // Attendance / हजेरी
  ATTENDANCE: {
    OFFICE_START: "10:00",    // office timing 10 AM to 7 PM
    OFFICE_END: "19:00",      // check-out before this = "Early"
    LATE_FROM: "10:15:00",    // 15 min grace: 10:14:59 ok, from 10:15:00 late mark
    WEEKLY_OFF: [0],          // 0 = Sunday (add 6 for Saturday)
    CYCLE_START_DAY: 26,      // pay cycle 26th to 25th, same as salary slips
    ASK_LOCATION: true        // save phone location with check-in / check-out
  },

  // Our own offices: picked under "Office" at check-in
  OFFICES: ["Karvenagar office / कर्वेनगर", "Bhugaon office / भुगाव"],

  // Registration offices for the attendance drop-down (from IGR Maharashtra's
  // Pune office list). Add Mulshi, Maval etc. here if the team goes there.
  REG_OFFICES: [
    "Haveli 1 – Shukrawar Peth",
    "Haveli 2 – Bibwewadi",
    "Haveli 3 – Magarpatta, Hadapsar",
    "Haveli 4 – Paud Road",
    "Haveli 5 – Chinchwad",
    "Haveli 6 – Hadapsar",
    "Haveli 7 – Chandan Nagar",
    "Haveli 8 – Dhanori, Vishrantwadi",
    "Haveli 9 – Dhankawadi",
    "Haveli 10 – Finance Road",
    "Haveli 11 – Finance Road",
    "Haveli 12 – Kondhwa",
    "Haveli 13 – Hingne Kh., Karve Nagar",
    "Haveli 14 – Bhosari",
    "Haveli 15 – Pashan",
    "Haveli 16 – Vadgaon Bk., Sinhagad Road",
    "Haveli 17 – Kasarwadi",
    "Haveli 18 – Pimpri",
    "Haveli 19 – Bopodi",
    "Haveli 20 – Ambegaon Bk.",
    "Haveli 21 – Erandwane",
    "Haveli 22 – Erandwane",
    "Haveli 23 – Finance Road",
    "Haveli 24 – Akurdi",
    "Haveli 25 – Kasarwadi",
    "Haveli 26 – Pimpri",
    "Haveli 27 – Wagholi",
    "Other / इतर"
  ],

  // Suggestions in the stationery request form (anyone can type others)
  STATIONERY_ITEMS: ["A4 paper ream", "Pen (blue)", "Pen (black)", "File / folder", "Stapler pins", "Printer toner", "Envelope", "Register / notebook", "Highlighter", "Glue stick"],

  // Types in the company assets form
  // same list as the Company Asset Details Jotform
  ASSET_CATEGORIES: ["Mobile, Charger & SIM", "SIM Card", "Laptop & Charger", "Laptop, Charger & Mouse", "Laptop, Charger & SIM", "Scanner", "Printer", "Extension Board", "Other"],

  // Maharashtra government holidays 2027 (gazette, 21 Dec 2026). Shown on the team calendar.
  HOLIDAYS: {
    "2027-01-26": "Republic Day / प्रजासत्ताक दिन", "2027-02-19": "Shivaji Maharaj Jayanti / शिवजयंती", "2027-03-06": "Mahashivratri / महाशिवरात्री",
    "2027-03-10": "Ramzan Eid / रमझान ईद", "2027-03-22": "Holi / होळी", "2027-03-26": "Good Friday / गुड फ्रायडे", "2027-04-07": "Gudi Padwa / गुढीपाडवा",
    "2027-04-14": "Ambedkar Jayanti / आंबेडकर जयंती", "2027-04-15": "Ram Navami / रामनवमी", "2027-04-19": "Mahavir Jayanti / महावीर जयंती",
    "2027-05-01": "Maharashtra Day / महाराष्ट्र दिन", "2027-05-17": "Bakri Eid / बकरी ईद", "2027-05-20": "Buddha Pournima / बुद्ध पौर्णिमा",
    "2027-06-16": "Moharram / मोहरम", "2027-08-15": "Independence Day, Parsi New Year, Eid-e-Milad", "2027-09-04": "Ganesh Chaturthi / गणेश चतुर्थी",
    "2027-10-02": "Gandhi Jayanti / गांधी जयंती", "2027-10-09": "Dasara / दसरा", "2027-10-29": "Laxmi Pujan / लक्ष्मीपूजन",
    "2027-10-30": "Diwali Balipratipada / बलिप्रतिपदा", "2027-11-14": "Guru Nanak Jayanti / गुरुनानक जयंती", "2027-12-25": "Christmas / ख्रिसमस"
  },

  // Links in audit CSV export stay valid for this many days
  BILL_LINK_DAYS: 90
};
