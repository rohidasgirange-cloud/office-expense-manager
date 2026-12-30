// =====================================================================
//  Second Opnion – Office Expense Manager : configuration
//  Supabase → Project Settings → API  मधून खालील दोन गोष्टी कॉपी करा.
//  (anon public key इथे ठेवणं सुरक्षित आहे — डेटा RLS ने सुरक्षित आहे.)
// =====================================================================
window.APP_CONFIG = {
  SUPABASE_URL: "https://eixrjldriwjxngitscem.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVpeHJqbGRyaXdqeG5naXRzY2VtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4MzY4NzksImV4cCI6MjExMjQxMjg3OX0.ExKlcfHDsVUNe4T5136CigCO8bEE7xm2_yiXS7Kbr1g",

  BRAND: "Second Opnion",
  APP_NAME: "Office Expense Manager",
  APP_SUB: "ऑफिस खर्च व्यवस्थापन",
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
  DRIVE_UPLOAD_URL: "",

  // Attendance / हजेरी
  ATTENDANCE: {
    OFFICE_START: "10:00",    // office timing 10 AM to 7 PM
    OFFICE_END: "19:00",      // check-out before this = "Early"
    LATE_FROM: "10:15:00",    // 15 min grace: 10:14:59 ok, from 10:15:00 late mark
    WEEKLY_OFF: [0],          // 0 = Sunday (add 6 for Saturday)
    CYCLE_START_DAY: 26,      // pay cycle 26th to 25th, same as salary slips
    ASK_LOCATION: true        // save phone location with check-in / check-out
  },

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

  // Links in audit CSV export stay valid for this many days
  BILL_LINK_DAYS: 90
};
