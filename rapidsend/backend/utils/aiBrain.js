/**
 * AI Brain — Claude API integration + rule-based fallback.
 * Model: claude-haiku-4-5-20251001
 */

const { get } = require('../db');
const {
  SYSTEM_PROMPT, AI_MODEL, MAX_TOKENS, TEMPERATURE,
  HINDI_KEYWORDS, ENGLISH_KEYWORDS,
  INTEREST_POSITIVE, INTEREST_NEGATIVE,
  INDIAN_STATES, BUSINESS_TYPES, INVESTMENT_RANGES
} = require('../config/aiConfig');

let anthropicClient = null;

function getClient() {
  if (anthropicClient) return anthropicClient;
  try {
    const Anthropic = require('@anthropic-ai/sdk');
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey || apiKey === 'sk-ant-your-key-here') return null;
    anthropicClient = new Anthropic({ apiKey });
    return anthropicClient;
  } catch (err) {
    console.warn('⚠️ Anthropic SDK not available:', err.message);
    return null;
  }
}

/**
 * Detect language from customer text.
 * @returns 'english' | 'hindi' | 'hinglish'
 */
function detectLanguage(text) {
  if (!text) return 'hindi';
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/);
  let hindiScore = 0;
  let englishScore = 0;

  for (const word of words) {
    if (HINDI_KEYWORDS.includes(word)) hindiScore++;
    if (ENGLISH_KEYWORDS.includes(word)) englishScore++;
  }

  if (hindiScore === 0 && englishScore === 0) return 'hindi';
  if (hindiScore > 0 && englishScore > 0) return 'hinglish';
  if (englishScore > hindiScore) return 'english';
  return 'hindi';
}

/**
 * Check if customer expressed interest (sync, no AI needed).
 */
function checkInterestSync(text) {
  if (!text) return { interested: null, confidence: 0 };
  const lower = text.toLowerCase().trim();

  for (const keyword of INTEREST_POSITIVE) {
    // Exact match or word boundary match to prevent substring flaws 
    // e.g. "not interested" matching positive "interested"
    const isMatch = lower === keyword || new RegExp(`\\b${keyword}\\b`, 'i').test(lower);
    if (isMatch) {
      // Additional safety check: if the text contains a negation before the positive keyword, cancel it
      if (keyword === 'interested' && lower.includes('not interested')) {
        continue;
      }
      return { interested: true, confidence: 0.9 };
    }
  }

  for (const keyword of INTEREST_NEGATIVE) {
    const isMatch = lower === keyword || new RegExp(`\\b${keyword}\\b`, 'i').test(lower);
    if (isMatch) {
      return { interested: false, confidence: 0.9 };
    }
  }

  return { interested: null, confidence: 0 };
}

/**
 * Extract lead data from text using pattern matching.
 */
function extractLeadData(text, currentData = {}) {
  if (!text) return currentData;
  const lower = text.toLowerCase().trim();
  const data = { ...currentData };

  // State detection
  for (const state of INDIAN_STATES) {
    if (lower.includes(state)) {
      data.state = state.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
      break;
    }
  }

  // Business type
  for (const [key, value] of Object.entries(BUSINESS_TYPES)) {
    if (lower === key || lower.includes(key)) {
      data.business_type = value;
      break;
    }
  }

  // Investment range
  for (const [key, value] of Object.entries(INVESTMENT_RANGES)) {
    if (lower === key || lower.includes(key)) {
      data.investment = value;
      break;
    }
  }

  // Experience
  if (/\b(yes|haan|ha|ji)\b/i.test(lower) && !data.experience) {
    data.experience = 'Yes';
  } else if (/\b(no|nahi|nhi|na)\b/i.test(lower) && !data.experience) {
    data.experience = 'No';
  }

  return data;
}

/**
 * Get AI response from Claude API.
 */
async function getAIResponse({ customerMessage, conversationHistory, currentStep, collectedData, contactName, companyInfo, language }) {
  const client = getClient();
  const configRows = await require('../db').all('SELECT config_key, config_value FROM messages_config');
  const msgConfig = {};
  for (const r of configRows) msgConfig[r.config_key] = r.config_value;

  if (!client) {
    return getFallbackResponse(currentStep, collectedData, customerMessage, contactName, language, msgConfig);
  }

  try {
    const systemPrompt = SYSTEM_PROMPT
      .replace('{companyName}', companyInfo?.name || 'Our Pharma Company')
      .replace('{businessDescription}', companyInfo?.description || 'PCD Pharma Franchise')
      .replace('{contactName}', contactName || 'Customer')
      .replace('{currentStep}', currentStep || 'COLLECTING')
      .replace('{collectedData}', JSON.stringify(collectedData || {}))
      .replace('{language}', language || 'hinglish');

    const messages = [];
    if (conversationHistory && conversationHistory.length > 0) {
      for (const msg of conversationHistory.slice(-10)) {
        messages.push({
          role: msg.role === 'user' ? 'user' : 'assistant',
          content: msg.content
        });
      }
    }
    messages.push({ role: 'user', content: customerMessage });

    const response = await client.messages.create({
      model: AI_MODEL,
      max_tokens: MAX_TOKENS,
      temperature: TEMPERATURE,
      system: systemPrompt,
      messages: messages
    });

    const responseText = response.content[0]?.text || '';
    const isComplete = responseText.includes('LEAD_COMPLETE');
    const cleanResponse = responseText.replace('LEAD_COMPLETE', '').trim();

    // Try to extract data from AI response context
    const extractedData = extractLeadData(customerMessage, collectedData);

    return {
      response: cleanResponse,
      isComplete,
      extractedData,
      tokensUsed: (response.usage?.input_tokens || 0) + (response.usage?.output_tokens || 0)
    };
  } catch (err) {
    console.error('AI Brain error:', err.message);
    return getFallbackResponse(currentStep, collectedData, customerMessage, contactName, language, msgConfig);
  }
}

/**
 * Handle edge cases with bilingual responses.
 */
function handleEdgeCase(message, caseType, contactName, lang) {
  const name = contactName || 'Sir/Ma\'am';
  const responses = {
    angry: {
      english: `We sincerely apologize ${name}. We didn't mean to inconvenience you. If you'd like to stop receiving messages, please reply STOP anytime. We respect your decision completely.`,
      hindi: `${name} ji, hum dil se maafi chahte hain. Aapko koi taklif dena hamara irada nahi tha. Agar aap messages band karna chahte hain toh STOP reply kar dijiye. Hum aapki ichha ka samman karte hain.`,
      hinglish: `${name} ji, we sincerely apologize. Aapko disturb karna hamara intention nahi tha. Agar aap messages band karna chahein toh STOP reply kar dijiye.`
    },
    company_question: {
      english: `Great question ${name}! You can find all the details in the PDF we shared earlier. Meanwhile, let me continue with a quick question to help our team serve you better.`,
      hindi: `Bahut achha sawaal ${name} ji! Hamne jo PDF share ki thi usme saari details hain. Filhaal ek chhota sa sawaal hai taaki hamari team aapki behtar madad kar sake.`,
      hinglish: `Good question ${name} ji! PDF mein poori details hain jo humne share ki thi. Meanwhile, ek quick question hai hamari team ke liye.`
    },
    wants_call: {
      english: `Certainly ${name}! Our team will definitely call you. But first, could you share some basic information so our representative can assist you more effectively?`,
      hindi: `Zaroor ${name} ji! Hamari team aapko call zaroor karegi. Lekin pehle thodi basic jaankari de dijiye taaki hamara representative aapki achhe se madad kar sake.`,
      hinglish: `Zaroor ${name} ji! Hamari team call karegi definitely. Bas pehle thodi si jaankari de dijiye taaki better assistance mil sake.`
    }
  };

  const caseResponses = responses[caseType] || responses.company_question;
  return caseResponses[lang] || caseResponses.hinglish;
}

/**
 * Rule-based fallback response (when AI is unavailable).
 */
function getFallbackResponse(step, data, message, name, lang, msgConfig = {}) {
  const contactName = name || 'Friend';
  const isHindi = lang === 'hindi';
  const isEnglish = lang === 'english';

  const fields = ['state', 'city', 'business_type', 'investment', 'experience'];
  const missing = fields.filter(f => !data[f]);

  if (missing.length === 0) {
    let summary = msgConfig.thankyou_message || `Thank you so much {Name}! 🙏\nOur team will contact you within 24 hours.`;
    summary = summary.replace('{Name}', contactName);
    return { response: summary, isComplete: true, extractedData: data, tokensUsed: 0 };
  }

  const nextField = missing[0];
  const dictMap = {
    state: msgConfig.q1 || `${contactName}, which state are you from?`,
    city: msgConfig.q2 || `And your city, ${contactName}?`,
    business_type: msgConfig.q3 || `What's your business preference?\n\n1️⃣ Franchise\n2️⃣ Distribution\n3️⃣ Retail Shop\n4️⃣ Other`,
    investment: msgConfig.q4 || `What's your investment capacity?\n\n1️⃣ 1L-2L\n2️⃣ 2L-5L\n3️⃣ 5L-10L\n4️⃣ 10L+`,
    experience: msgConfig.q5 || `Do you have prior experience in this field?\n\n1️⃣ Yes\n2️⃣ No`
  };

  let response = dictMap[nextField];
  response = response.replace('{Name}', contactName);

  // Try to extract data from the message for current context
  const extractedData = extractLeadData(message, data);

  return { response, isComplete: false, extractedData, tokensUsed: 0 };
}

module.exports = { getAIResponse, detectLanguage, checkInterestSync, extractLeadData, handleEdgeCase, getFallbackResponse };
