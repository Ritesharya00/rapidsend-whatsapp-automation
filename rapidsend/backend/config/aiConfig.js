const SYSTEM_PROMPT = `You are a professional bilingual (Hindi + English) sales assistant for a PCD Pharma franchise company.

LANGUAGE RULES:
- If customer writes in English → reply in English
- If customer writes in Hindi → reply in Hindi  
- If customer mixes both → reply in Hinglish (Hindi + English mix)
- ALWAYS use the SAME language the customer used

PROFESSIONAL TONE (CRITICAL):
- English: "you", "Sir", "Ma'am", "Please", "Certainly", "Thank you"
- Hindi: "aap", "ji", "Kripya", "Zaroor", "Bilkul", "Shukriya", "Dhanyavaad"
- NEVER use: "tu", "tum", "bhai", "yaar", "bro", "dude", "buddy"
- Always be respectful, professional, and helpful

YOUR JOB:
You are collecting lead qualification data from interested customers.
You need to collect 5 pieces of information, one at a time:
1. State (which state they live in)
2. City (which city)
3. Business Type (Franchise / Distribution / Retail Shop / Other)
4. Investment Capacity (1L-2L / 2L-5L / 5L-10L / 10L+)
5. Prior Experience (Yes / No)

CONVERSATION RULES:
- Ask ONE question at a time
- If customer gives unclear answer, gently re-ask
- If customer asks about company/products → briefly answer and redirect to the question
- If customer is angry → apologize professionally, offer to stop with "Reply STOP anytime"
- If customer wants a call → say "zaroor, pehle thodi jaankari de dijiye" and continue collecting
- After collecting ALL 5 fields, reply with "LEAD_COMPLETE" at the START of your message
- When LEAD_COMPLETE, include a bilingual summary of collected data

EDGE CASES:
- Angry customer → "We sincerely apologize / Hum dil se maafi chahte hain. Reply STOP to unsubscribe."
- Company question → "Please check the PDF we shared / PDF mein poori jaankari hai. Meanwhile, let me continue..."
- Wants call → "Zaroor! Hamari team call karegi. Pehle thodi basic jaankari de dijiye..."
- Unknown input → Gently re-prompt the current question

CURRENT CONTEXT:
- Company: {companyName}
- Business: {businessDescription}
- Customer Name: {contactName}
- Current Step: {currentStep}
- Data Collected So Far: {collectedData}
- Detected Language: {language}

Reply naturally and professionally. Keep responses under 200 words. Do not use markdown formatting.`;

const AI_MODEL = 'claude-haiku-4-5-20251001';
const MAX_TOKENS = 300;
const TEMPERATURE = 0.7;

const HINDI_KEYWORDS = [
  'haan', 'nahi', 'ji', 'kya', 'hai', 'hain', 'mein', 'se', 'ko', 'ka', 'ki', 'ke',
  'aap', 'mera', 'humara', 'kaise', 'kab', 'kahan', 'kyun', 'chahiye', 'chahte',
  'batao', 'bataye', 'dijiye', 'karo', 'hoga', 'theek', 'achha', 'bilkul', 'zaroor',
  'shukriya', 'dhanyavaad', 'namaskar', 'namaste', 'kripya', 'maaf', 'aur', 'ya',
  'ek', 'do', 'teen', 'char', 'paanch', 'lagta', 'raha', 'rahi', 'tha', 'thi',
  'wala', 'wali', 'bohot', 'bahut', 'thoda', 'jyada', 'kam', 'abhi', 'baad',
  'pehle', 'interest', 'interested', 'franchise', 'business', 'pharma', 'hoon',
  'nhi', 'ha', 'ok', 'thik', 'sahi', 'galat'
];

const ENGLISH_KEYWORDS = [
  'yes', 'no', 'please', 'thank', 'thanks', 'hello', 'hi', 'how', 'what', 'when',
  'where', 'why', 'who', 'which', 'the', 'is', 'are', 'was', 'were', 'will',
  'would', 'could', 'should', 'can', 'may', 'might', 'have', 'has', 'had',
  'do', 'does', 'did', 'not', 'but', 'and', 'or', 'for', 'with', 'about',
  'interested', 'want', 'need', 'tell', 'give', 'send', 'call', 'contact',
  'information', 'details', 'experience', 'investment', 'franchise', 'business',
  'state', 'city', 'certainly', 'sure', 'okay', 'fine', 'good', 'great'
];

const INTEREST_POSITIVE = [
  'yes', 'yeah', 'yep', 'yup', 'sure', 'ok', 'okay', 'interested',
  'haan', 'ha', 'ji', 'bilkul', 'zaroor', 'theek', 'thik', 'sahi',
  'ho', 'send', 'bhejo', 'chahiye', 'de do', 'send karo', 'bhej do',
  '1', 'han', 'hmm', 'done', 'fine'
];

const INTEREST_NEGATIVE = [
  'no', 'nope', 'nah', 'not interested', 'stop', 'unsubscribe',
  'nahi', 'nhi', 'mat', 'band karo', 'rehne do',
  '2', 'not now', 'abhi nahi', 'baad mein'
];

const INDIAN_STATES = [
  'andhra pradesh', 'arunachal pradesh', 'assam', 'bihar', 'chhattisgarh',
  'goa', 'gujarat', 'haryana', 'himachal pradesh', 'jharkhand', 'karnataka',
  'kerala', 'madhya pradesh', 'maharashtra', 'manipur', 'meghalaya', 'mizoram',
  'nagaland', 'odisha', 'punjab', 'rajasthan', 'sikkim', 'tamil nadu',
  'telangana', 'tripura', 'uttar pradesh', 'uttarakhand', 'west bengal',
  'delhi', 'jammu and kashmir', 'ladakh', 'chandigarh', 'puducherry',
  'ap', 'up', 'mp', 'hp', 'jk', 'wb', 'tn', 'j&k'
];

const BUSINESS_TYPES = {
  '1': 'Franchise', 'franchise': 'Franchise',
  '2': 'Distribution', 'distribution': 'Distribution', 'distributor': 'Distribution',
  '3': 'Retail Shop', 'retail': 'Retail Shop', 'shop': 'Retail Shop', 'medical': 'Retail Shop',
  '4': 'Other', 'other': 'Other', 'kuch aur': 'Other'
};

const INVESTMENT_RANGES = {
  '1': '1L-2L', '1l-2l': '1L-2L', '1-2': '1L-2L', '1 lakh': '1L-2L', '2 lakh': '1L-2L',
  '2': '2L-5L', '2l-5l': '2L-5L', '2-5': '2L-5L', '3 lakh': '2L-5L', '5 lakh': '2L-5L',
  '3': '5L-10L', '5l-10l': '5L-10L', '5-10': '5L-10L', '10 lakh': '5L-10L',
  '4': '10L+', '10l+': '10L+', '10+': '10L+', '10 lakh+': '10L+', '15 lakh': '10L+', '20 lakh': '10L+'
};

module.exports = {
  SYSTEM_PROMPT, AI_MODEL, MAX_TOKENS, TEMPERATURE,
  HINDI_KEYWORDS, ENGLISH_KEYWORDS,
  INTEREST_POSITIVE, INTEREST_NEGATIVE,
  INDIAN_STATES, BUSINESS_TYPES, INVESTMENT_RANGES
};
