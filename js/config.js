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

  // Attendance / हजेरी
  ATTENDANCE: {
    LATE_AFTER: "10:15",      // check-in after this time = late mark
    WEEKLY_OFF: [0],          // 0 = Sunday (add 6 for Saturday)
    CYCLE_START_DAY: 26,      // pay cycle 26th to 25th, same as salary slips
    ASK_LOCATION: true        // save phone location with check-in / check-out
  },

  // Links in audit CSV export stay valid for this many days
  BILL_LINK_DAYS: 90
};
