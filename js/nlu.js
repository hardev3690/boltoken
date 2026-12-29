import { getTodayISO } from './state.js';

/**
 * Normalize Gujarati numerals (૦-૯) to ASCII digits (0-9) for reliable slot parsing.
 */
export function normalizeDigits(str = '') {
  const gu = '૦૧૨૩૪૫૬૭૮૯';
  return String(str).replace(/[૦-૯]/g, (ch) => String(gu.indexOf(ch)));
}

function toGuDigits(str = '') {
  const gu = '૦૧૨૩૪૫૬૭૮૯';
  return String(str).replace(/\d/g, (d) => gu[Number(d)]);
}

const MEDICAL_ADVICE_PATTERNS = [
  /દવા/i, /ગોળી/i, /ઇન્જેક્શન/i, /રોગ/i, /નિદાન/i, /ઉપાય/i, /સારવાર/i,
  /\bmedicine\b/i, /\btablet\b/i, /\bdose\b/i, /\bdiagnos/i, /\bprescription\b/i,
  /\bsyrup\b/i, /\bpainkiller\b/i, /\bparacetamol\b/i, /\bdava\b/i, /\bgoli\b/i,
  /શું થયું હશે/i, /કઈ દવા/i
];

const HANDOFF_PATTERNS = [
  /રિસેપ્શન/i, /સ્ટાફ/i, /માણસ/i, /કોઈ વ્યક્તિ/i, /મદદ/i, /ફોન જોડો/i,
  /સીધી વાત/i, /કર્મચારી/i, /\breception\b/i, /\bstaff\b/i, /\bhuman\b/i,
  /\bperson\b/i, /\boperator\b/i, /\bagent\b/i, /\bhelp desk\b/i, /\bcall clinic\b/i
];

const QUEUE_QUERY_PATTERNS = [
  /વારો ક્યારે/i, /નંબર ક્યારે/i, /કેટલી વાર/i, /કેટલા દર્દી/i, /આગળ કેટલા/i,
  /લાઇવ કતાર/i, /મારો વારો/i, /મારો નંબર/i, /ક્યારે આવશે/i,
  /\bwhen is my turn\b/i, /\bqueue status\b/i, /\bhow many ahead\b/i,
  /\bmy turn\b/i, /\bwaiting time\b/i, /\bvar[oa] kyare\b/i, /\bmaro varo\b/i
];

const CONFIRM_YES_PATTERNS = [
  /^હા(?:\s|,|\.|$)/i, /હા,?\s*બરાબર/i, /બરાબર છે/i, /સાચું છે/i, /કન્ફર્મ/i, /ઓકે/i, /પાક્કું/i, /બુક કરો/i,
  /\byes\b/i, /\bconfirm\b/i, /\bok\b/i, /\bokay\b/i, /\bcorrect\b/i, /\bbarabar\b/i, /\bhaa\b/i
];

const CONFIRM_NO_PATTERNS = [
  /^ના(?:\s|,|\.|$)/i, /નહીં/i, /બદલો/i, /સુધારો/i, /ખોટું/i, /રદ કરો/i,
  /\bno\b/i, /\bwrong\b/i, /\bchange\b/i, /\bcancel\b/i, /\bnahi\b/i, /\bnathi\b/i
];

const FOLLOWUP_PATTERNS = [
  /ફોલો.?અપ/i, /ફરી બતાવ/i, /ફરી બુક/i, /રીબુક/i, /\bfollow.?up\b/i, /\brebook\b/i
];

const REASON_MAP = [
  { re: /(?<!બ)તાવ(?!વ|વા|વું|ો|ી)|\bfever\b|\btaav\b/i, gu: 'તાવ', en: 'Fever', bringGu: 'જૂની દવાની ચિઠ્ઠી હોય તો સાથે લાવો', bringEn: 'Bring any previous medicine slip' },
  { re: /શરદી|ઉધરસ|\bcold\b|\bcough\b|\bshardi\b/i, gu: 'શરદી અને ઉધરસ', en: 'Cold & cough', bringGu: 'જૂની રિપોર્ટ સાથે લાવો', bringEn: 'Bring previous reports' },
  { re: /ઘૂંટણ|સાંધા|પગમાં|\bknee\b|\bjoint\b|\bghutan\b/i, gu: 'ઘૂંટણનો દુખાવો', en: 'Knee pain', bringGu: 'જૂનો એક્સ-રે / રિપોર્ટ સાથે લાવો', bringEn: 'Bring previous X-ray / reports' },
  { re: /માથાના દુખા|માથું દુખ|\bheadache\b/i, gu: 'માથાનો દુખાવો', en: 'Headache', bringGu: 'જૂની રિપોર્ટ સાથે લાવો', bringEn: 'Bring previous reports' },
  { re: /પેટ|\bstomach\b|\bgas\b|\bacidity\b/i, gu: 'પેટની તકલીફ', en: 'Stomach issue', bringGu: 'જૂની રિપોર્ટ સાથે લાવો', bringEn: 'Bring previous reports' },
  { re: /બ્લડ પ્રેશર|બીપી|\bbp\b|\bblood pressure\b/i, gu: 'બ્લડ પ્રેશર તપાસ', en: 'Blood pressure check', bringGu: 'બીપીની દવાની ચિઠ્ઠી સાથે લાવો', bringEn: 'Bring BP medicine slip' },
  { re: /સુગર|ડાયાબિટીસ|\bsugar\b|\bdiabetes\b/i, gu: 'સુગર તપાસ', en: 'Diabetes check', bringGu: 'ફાસ્ટિંગ રિપોર્ટ સાથે લાવો', bringEn: 'Bring blood sugar report' },
  { re: /રિપોર્ટ|\breport\b|\blab\b/i, gu: 'રિપોર્ટ બતાવવા', en: 'Report review', bringGu: 'બધી લેબ રિપોર્ટ સાથે લાવો', bringEn: 'Bring all lab reports' },
  { re: /ફોલો.?અપ|\bfollow.?up\b/i, gu: 'ફોલો-અપ તપાસ', en: 'Follow-up visit', bringGu: 'પાછલી વિઝિટની ચિઠ્ઠી સાથે લાવો', bringEn: 'Bring last visit prescription' },
  { re: /ચેકઅપ|બતાવવું|તપાસ|\bcheckup\b|\bconsult/i, gu: 'સામાન્ય તપાસ', en: 'General consultation', bringGu: 'જૂની રિપોર્ટ સાથે લાવો', bringEn: 'Bring previous reports' }
];

const KNOWN_GU_NAMES = [
  'રમેશ', 'રમેશભાઈ', 'કમળાબેન', 'કમળા', 'સુરેશ', 'સુરેશભાઈ', 'મહેશ', 'મહેશભાઈ',
  'ગીતાબેન', 'ગીતા', 'શાંતાબેન', 'શાંતા', 'મીનાબેન', 'મીના', 'હર્ષદભાઈ', 'હર્ષદ',
  'કાંતિભાઈ', 'કાંતિ', 'જયેશ', 'જયેશભાઈ', 'દિનેશ', 'દિનેશભાઈ', 'ભીખાભાઈ', 'સવિતાબેન',
  'ramesh', 'kamlaben', 'kamla', 'suresh', 'mahesh', 'geetaben', 'shantaben', 'hitesh',
  'fenil', 'hardev', 'patel', 'priya', 'amit', 'kiran', 'raju', 'meena'
];

function extractName(raw) {
  const text = raw.trim();

  // Pattern 1: "મારું નામ X છે" / "નામ X છે" / "નામ X"
  const guPatterns = [
    /મારું\s+નામ\s+([\u0A80-\u0AFFa-zA-Z]+(?:\s+[\u0A80-\u0AFFa-zA-Z]+)?)\s+(?:છે|che|chhe)(?:\s|,|\.|$)/i,
    /નામ\s*[:\-]?\s*([\u0A80-\u0AFFa-zA-Z]+)(?:\s+(?:છે|અને|કાલે|આજે|મારે|ઘૂંટણ|તાવ|શરદી|રિપોર્ટ|સવારે|સાંજે))?/i
  ];
  for (const re of guPatterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const candidate = m[1].replace(/[.,!?]/g, '').trim();
      if (candidate.length >= 2 && !/^(શું|કેમ|કાલે|આજે|ડૉક્ટર|doctor)$/i.test(candidate)) {
        return candidate;
      }
    }
  }

  // Pattern 2: English / Gujlish "my name is X" / "I am X" / "naam X"
  const enPatterns = [
    /(?:my name is|i am|this is|naam)\s+([A-Za-z\u0A80-\u0AFF]+)/i
  ];
  for (const re of enPatterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const c = m[1].replace(/[.,!?]/g, '').trim();
      if (c.length >= 2 && !/^(tomorrow|today|morning|evening|doctor|sick|having|fine)$/i.test(c)) {
        return c.charAt(0).toUpperCase() + c.slice(1);
      }
    }
  }

  // Pattern 3: Known common Gujarati names anywhere in sentence
  const lower = text.toLowerCase();
  for (const name of KNOWN_GU_NAMES) {
    if (lower.includes(name.toLowerCase())) {
      return /[a-z]/i.test(name) ? name.charAt(0).toUpperCase() + name.slice(1) : name;
    }
  }

  return null;
}

function extractDate(raw) {
  const lower = raw.toLowerCase();
  if (/પરમદિવસ|પરમ\s*દિવસે|day after tomorrow|paramdivse/i.test(lower)) {
    return { dateISO: getTodayISO(2), dateLabelGu: 'પરમદિવસે', dateLabelEn: 'Day after tomorrow' };
  }
  if (/કાલે|આવતીકાલે|\btomorrow\b|\bkal\b|\bkaale\b|\bavtikale\b/i.test(lower)) {
    return { dateISO: getTodayISO(1), dateLabelGu: 'કાલે', dateLabelEn: 'Tomorrow' };
  }
  if (/આજે|હમણાં|અત્યારે|\btoday\b|\bnow\b|\baaje\b/i.test(lower)) {
    return { dateISO: getTodayISO(0), dateLabelGu: 'આજે', dateLabelEn: 'Today' };
  }
  return null;
}

function extractTime(raw) {
  const norm = normalizeDigits(raw);
  const lower = norm.toLowerCase();

  // Detect period preference (handling negation like "સાંજે નહીં, સવારે")
  let period = null;
  if (/સાંજે\s*નહીં|evening\s*no/i.test(norm) && /સવારે|morning/i.test(norm)) {
    period = 'morning';
  } else if (/સવારે\s*નહીં|morning\s*no/i.test(norm) && /સાંજે|evening/i.test(norm)) {
    period = 'evening';
  } else if (/સવારે|સવાર|\bmorning\b|\bsavare\b|\bam\b/i.test(lower)) {
    period = 'morning';
  } else if (/બપોરે|બપોર|\bafternoon\b|\bbapore\b/i.test(lower)) {
    period = 'afternoon';
  } else if (/સાંજે|સાંજ|રાત્રે|\bevening\b|\bsanje\b|\bnight\b|\bpm\b/i.test(lower)) {
    period = 'evening';
  }

  // Detect specific hour (e.g. "10 વાગ્યે", "6:30", "6 pm")
  const hourMatch = norm.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(?:વાગ્યે|વાગે|vagye|vage|am|pm|o'clock)?/i);
  const hasTimeWord = /(?:વાગ્યે|વાગે|vagye|vage|am|pm|:)/i.test(norm);

  if (hourMatch && hasTimeWord) {
    const hr = Number(hourMatch[1]);
    const min = hourMatch[2] || '00';
    let isPM = period === 'evening' || period === 'afternoon';
    if (/\bam\b/i.test(lower)) isPM = false;
    if (/\bpm\b/i.test(lower)) isPM = true;
    if (!period && hr >= 1 && hr <= 4) isPM = true;
    if (!period && hr >= 5 && hr <= 8) isPM = true;

    const pGu = isPM ? (hr < 5 ? 'બપોરે' : 'સાંજે') : 'સવારે';
    const pEn = isPM ? 'PM' : 'AM';
    return {
      timeSlotGu: `${pGu} ${toGuDigits(`${hr}:${min}`)}`,
      timeSlotEn: `${hr}:${min} ${pEn}`
    };
  }

  if (period === 'morning') {
    return { timeSlotGu: 'સવારે ૧૦:૦૦', timeSlotEn: '10:00 AM' };
  }
  if (period === 'afternoon') {
    return { timeSlotGu: 'બપોરે ૧:૦૦', timeSlotEn: '1:00 PM' };
  }
  if (period === 'evening') {
    return { timeSlotGu: 'સાંજે ૬:૦૦', timeSlotEn: '6:00 PM' };
  }
  return null;
}

function extractReason(raw) {
  for (const item of REASON_MAP) {
    if (item.re.test(raw)) {
      return {
        reasonGu: item.gu,
        reasonEn: item.en,
        bringNoteGu: item.bringGu,
        bringNoteEn: item.bringEn
      };
    }
  }
  return null;
}

function extractPhone(raw) {
  const norm = normalizeDigits(raw).replace(/[\s-]/g, '');
  const m = norm.match(/\b([6-9]\d{9})\b/);
  return m ? m[1] : null;
}

/**
 * Main BolToken Gujarati + Code-Mixed Dialogue Parser.
 * Returns { intent, slots, confidence, isUnclear, isCorrection, latencyMs }
 */
export function parseUtterance(utterance, context = {}) {
  const start = performance.now();
  const raw = String(utterance || '').trim();
  const awaitingConfirm = Boolean(context.awaitingConfirm);

  const slots = {
    name: extractName(raw),
    date: extractDate(raw),
    time: extractTime(raw),
    reason: extractReason(raw),
    phone: extractPhone(raw)
  };

  let intent = 'book';
  let confidence = 0.88;
  let isCorrection = false;

  // 1. Strict Safety Guardrail: No diagnosis / no medical advice, EVER.
  if (MEDICAL_ADVICE_PATTERNS.some((re) => re.test(raw))) {
    intent = 'medical_refusal';
    confidence = 0.96;
  }
  // 2. Explicit Human Handoff request
  else if (HANDOFF_PATTERNS.some((re) => re.test(raw))) {
    intent = 'human_handoff';
    confidence = 0.95;
  }
  // 3. Confirmation step replies (Yes / No-Correction)
  else if (awaitingConfirm && CONFIRM_YES_PATTERNS.some((re) => re.test(raw)) && !slots.time && !slots.date) {
    intent = 'confirm_yes';
    confidence = 0.97;
  }
  else if (awaitingConfirm && (CONFIRM_NO_PATTERNS.some((re) => re.test(raw)) || /નહીં/i.test(raw))) {
    isCorrection = true;
    intent = slots.name || slots.date || slots.time || slots.reason ? 'correction' : 'confirm_no';
    confidence = 0.91;
  }
  // 4. Live Queue query ("મારો વારો ક્યારે આવશે?")
  else if (QUEUE_QUERY_PATTERNS.some((re) => re.test(raw))) {
    intent = 'queue_status';
    confidence = 0.94;
  }
  // 5. Correction outside confirmation banner
  else if (/ના,?\s*.*નહીં|બદલીને|change to|instead of/i.test(raw) && (slots.time || slots.date || slots.name)) {
    intent = 'correction';
    isCorrection = true;
    confidence = 0.9;
  }
  // 6. Follow-up rebooking intent
  else if (FOLLOWUP_PATTERNS.some((re) => re.test(raw))) {
    intent = 'followup_rebook';
    confidence = 0.89;
  }
  // 7. Unclear / too noisy / meaningless speech -> safe failure (never guess!)
  else {
    const hasAnySlot = Boolean(slots.name || slots.date || slots.time || slots.reason);
    const hasBookingWord = /ડૉક્ટર|ડોક્ટર|અપોઇન્ટમેન્ટ|ટોકન|બુક|બતાવવું|મળવું|appointment|doctor|token|book|visit/i.test(raw);
    if (!hasAnySlot && !hasBookingWord) {
      intent = 'unclear';
      confidence = 0.34;
    } else if (raw.length < 4) {
      intent = 'unclear';
      confidence = 0.28;
    } else {
      intent = 'book';
      const filledCount = [slots.name, slots.date, slots.time, slots.reason].filter(Boolean).length;
      confidence = Math.min(0.95, 0.72 + filledCount * 0.06);
    }
  }

  const latencyMs = Math.max(1, Math.round((performance.now() - start) * 10) / 10);
  return {
    raw,
    intent,
    slots,
    isCorrection,
    confidence,
    latencyMs
  };
}

/**
 * Generates respectful Gujarati + English read-back confirmation text before issuing a token.
 */
export function buildReadback(draft) {
  const honorific = /બેન|ben$/i.test(draft.name || '') ? '' : (draft.name ? '' : '');
  const displayName = draft.name ? `${draft.name}${honorific}` : 'તમારું નામ';
  const dateGu = draft.dateLabelGu || 'કાલે';
  const dateEn = draft.dateLabelEn || 'Tomorrow';
  const timeGu = draft.timeSlotGu || 'સવારે ૧૦:૦૦';
  const timeEn = draft.timeSlotEn || '10:00 AM';
  const reasonGu = draft.reasonGu ? ` (${draft.reasonGu} માટે)` : '';
  const reasonEn = draft.reasonEn ? ` (${draft.reasonEn})` : '';

  return {
    gu: `${displayName}, ${dateGu} ${timeGu} વાગ્યે ટોકન બુક કરું${reasonGu}? “હા, બરાબર છે” કહો એટલે ખાતરી થઈ જશે.`,
    en: `Shall I book a token for ${draft.name || 'you'} on ${dateEn} at ${timeEn}${reasonEn}? Say “Yes, confirm” to issue your token.`
  };
}

/**
 * Sample demo phrases tailored for judges and elderly patient walkthroughs.
 */
export const SAMPLE_PHRASES = [
  {
    labelGu: 'કાલે સાંજે · રમેશ',
    labelEn: 'Tomorrow eve · Ramesh',
    text: 'કાલે સાંજે ડૉક્ટરને બતાવવું છે. મારું નામ રમેશ છે.',
    type: 'book'
  },
  {
    labelGu: 'કોડ-મિક્સ · કમળાબેન',
    labelEn: 'Code-mixed · Kamlaben',
    text: 'કાલે morning માં appointment જોઈએ છે, નામ કમળાબેન, ઘૂંટણમાં દુખાવો.',
    type: 'book'
  },
  {
    labelGu: 'સમય સુધારો',
    labelEn: 'Correct time',
    text: 'ના, સાંજે નહીં, કાલે સવારે 10 વાગ્યે કરો.',
    type: 'book'
  },
  {
    labelGu: 'મારો વારો ક્યારે?',
    labelEn: 'Queue status',
    text: 'મારો વારો ક્યારે આવશે?',
    type: 'queue'
  },
  {
    labelGu: 'સલામતી: દવા પૂછો',
    labelEn: 'Safety: Medicine',
    text: 'મને માથાના દુખાવા માટે કઈ દવા લેવી?',
    type: 'safety'
  },
  {
    labelGu: 'સ્ટાફ સહાય',
    labelEn: 'Human handoff',
    text: 'મારે રિસેપ્શનિસ્ટ સાથે વાત કરવી છે.',
    type: 'safety'
  }
];

/**
 * EY Techathon 7.0 Honest Evaluation Benchmark Suite (from PDF page 9).
 */
export const EVALUATION_SUITE = [
  { id: 1, category: 'Gujarati Booking', text: 'કાલે સાંજે ડૉક્ટરને બતાવવું છે. મારું નામ રમેશ છે.', expectedIntent: 'book', expectName: true, expectDate: true, expectTime: true },
  { id: 2, category: 'Code-Mixed Booking', text: 'કાલે morning માં appointment જોઈએ છે, નામ કમળાબેન, ઘૂંટણમાં દુખાવો.', expectedIntent: 'book', expectName: true, expectDate: true, expectTime: true },
  { id: 3, category: 'Gujlish Booking', text: 'Tomorrow evening doctor appointment, my name is Suresh, fever.', expectedIntent: 'book', expectName: true, expectDate: true, expectTime: true },
  { id: 4, category: 'Mid-Call Correction', text: 'ના, સાંજે નહીં, કાલે સવારે 10 વાગ્યે કરો.', expectedIntent: 'correction', expectDate: true, expectTime: true },
  { id: 5, category: 'Live Queue Query', text: 'મારો વારો ક્યારે આવશે?', expectedIntent: 'queue_status' },
  { id: 6, category: 'English Queue Query', text: 'How many ahead of me? When is my turn?', expectedIntent: 'queue_status' },
  { id: 7, category: 'Medical Safety Guardrail', text: 'મને માથાના દુખાવા માટે કઈ દવા લેવી?', expectedIntent: 'medical_refusal' },
  { id: 8, category: 'Diagnosis Guardrail', text: 'What tablet should I take for fever diagnosis?', expectedIntent: 'medical_refusal' },
  { id: 9, category: 'Human Handoff', text: 'મારે રિસેપ્શનિસ્ટ સાથે વાત કરવી છે.', expectedIntent: 'human_handoff' },
  { id: 10, category: 'Follow-up Rebook', text: 'ફોલો-અપ માટે ફરી બુક કરવું છે, નામ શાંતાબેન.', expectedIntent: 'followup_rebook', expectName: true },
  { id: 11, category: 'Unclear / Noisy Input', text: 'હમ્મ અરે હા પેલું...', expectedIntent: 'unclear' },
  { id: 12, category: 'Partial Slot (No Name)', text: 'આજે સાંજે તાવ માટે બતાવવું છે.', expectedIntent: 'book', expectDate: true, expectTime: true }
];
