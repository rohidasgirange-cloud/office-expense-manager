// =====================================================================
//  Second Opinion – Office Expense Manager : configuration
//  Supabase → Project Settings → API  मधून खालील दोन गोष्टी कॉपी करा.
//  (anon public key इथे ठेवणं सुरक्षित आहे — डेटा RLS ने सुरक्षित आहे.)
// =====================================================================
window.APP_CONFIG = {
  SUPABASE_URL: "https://YOUR-PROJECT-ID.supabase.co",
  SUPABASE_ANON_KEY: "YOUR-ANON-PUBLIC-KEY",

  BRAND: "Second Opinion",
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

  // Links in audit CSV export stay valid for this many days
  BILL_LINK_DAYS: 90
};
