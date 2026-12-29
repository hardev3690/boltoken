const STRINGS = {
  gu: {
    brandSub: 'બોલો. ખાતરી કરો. ટોકન મેળવો.',
    navPatient: 'બોલીને બુક',
    navQueue: 'લાઇવ કતાર',
    navReception: 'રિસેપ્શન',
    navLab: 'સલામતી અને ટેસ્ટ',
    navPatientShort: 'બોલો',
    navQueueShort: 'કતાર',
    navReceptionShort: 'રિસેપ્શન',
    navLabShort: 'ટેસ્ટ',
    heroTitle: 'એક વાક્ય બોલો, ટોકન મેળવો.',
    heroLead: 'ટાઇપ કરવાની કે અંગ્રેજી ફોર્મ ભરવાની જરૂર નથી — ફક્ત તમારી ભાષામાં બોલો.',
    micIdle: 'બોલવા માટે માઇક દબાવો',
    micHint: 'ઉદા.: “કાલે સાંજે ડૉક્ટરને બતાવવું છે, મારું નામ રમેશ છે.”',
    micListening: 'હું સાંભળી રહ્યો છું... બોલો',
    micSpeaking: 'બોલટોકન બોલી રહ્યું છે...',
    micNoSupport: 'આ બ્રાઉઝરમાં લાઇવ માઇક સપોર્ટ નથી — નીચે લખો અથવા નમૂના વાક્ય દબાવો.',
    typePlaceholder: 'અથવા અહીં ગુજરાતી કે અંગ્રેજીમાં લખો...',
    sendBtn: 'મોકલો',
    samplesTitle: 'એક ટૅપમાં અજમાવો (ડેમો વાક્યો)',
    askStaffBtn: 'રિસેપ્શનિસ્ટ સાથે વાત કરો',
    slotName: 'નામ',
    slotDate: 'તારીખ',
    slotTime: 'સમય',
    slotReason: 'કારણ',
    notGiven: 'હજી બાકી',
    confirmTitle: 'કૃપા કરીને ખાતરી કરો',
    confirmBtn: 'હા, બરાબર છે (ટોકન બનાવો)',
    editBtn: 'સુધારો કરો',
    cancelBtn: 'ફરી બોલો',
    consentText: 'હું WhatsApp/SMS દ્વારા ટોકન અને બે ટોકન પહેલાં રિમાઇન્ડર મેળવવા સંમત છું.',
    phonePlaceholder: 'મોબાઇલ નંબર (વૈકલ્પિક · WhatsApp/SMS માટે)',
    pipeVoice: 'અવાજ',
    pipeVoiceSub: 'ગુજરાતી/મિક્સ',
    pipeSTT: 'ઓળખ',
    pipeSTTSub: 'STT',
    pipeDM: 'સમજ + ખાતરી',
    pipeDMSub: 'સ્લોટ-ફિલિંગ',
    pipeToken: 'ટોકન',
    pipeTokenSub: 'લાઇવ કતાર',
    pipeReply: 'જવાબ',
    pipeReplySub: 'અવાજ + SMS',
    chatTitle: 'વાતચીત (Dialogue)',
    newChat: 'નવી વાતચીત',
    playAloud: 'સાંભળો',
    queueEyebrow: 'લાઇવ ક્લિનિક કતાર',
    queueTitle: 'મારો વારો ક્યારે આવશે?',
    queueDesc: 'તમારો ટોકન નંબર દાખલ કરો અથવા બોલીને પૂછો — તમારા પહેલાં કેટલા દર્દીઓ છે તે તરત જાણો.',
    checkBtn: 'તપાસો',
    tokenInputPlaceholder: 'ટોકન નંબર (જેમ કે 12)',
    servingNow: 'હાલ ચાલુ ટોકન',
    waitingCount: 'રાહ જોતા દર્દીઓ',
    avgWait: 'દર્દી દીઠ અંદાજિત સમય',
    completedToday: 'આજે પૂર્ણ થયેલા',
    recEyebrow: 'ક્લિનિક રિસેપ્શન ડેશબોર્ડ',
    recTitle: 'સરળ કતાર નિયંત્રણ',
    recDesc: 'કાગળના ટોકન જેવો જ સરળ પ્રવાહ: Next, Skip અને Mark Done — અવાજની સિસ્ટમ તમારો સમય બચાવે છે.',
    nextBtn: 'આગલો ટોકન (Next)',
    skipBtn: 'છોડી દો (Skip)',
    doneBtn: 'પૂર્ણ કરો (Mark Done)',
    callAgainBtn: 'ફરી બોલાવો',
    walkinBtn: '+ વૉક-ઇન ટોકન',
    settingsBtn: 'સેટિંગ્સ',
    resetDemoBtn: 'ડેમો રીસેટ',
    handoffTitle: 'માનવ સહાય વિનંતી (Handoff)',
    followupTitle: 'ફોલો-અપ રિમાઇન્ડર્સ',
    labEyebrow: 'મૂલ્યાંકન પ્રામાણિકતા અને સલામતી',
    labTitle: 'સલામતી, પ્રાઇવસી અને ટેસ્ટ લેબ',
    labDesc: 'ગુજરાતી, કોડ-મિક્સ, સુધારા, અસ્પષ્ટ અવાજ અને તબીબી સલાહ અટકાવવાના નિયમોનું લાઇવ પરીક્ષણ.'
  },
  en: {
    brandSub: 'Speak. Confirm. Get your token.',
    navPatient: 'Voice Booking',
    navQueue: 'Live Queue',
    navReception: 'Reception',
    navLab: 'Safety & Lab',
    navPatientShort: 'Speak',
    navQueueShort: 'Queue',
    navReceptionShort: 'Desk',
    navLabShort: 'Lab',
    heroTitle: 'One spoken sentence becomes a confirmed token.',
    heroLead: 'No typing, no English forms — just speak naturally in Gujarati or mixed Gujarati-English.',
    micIdle: 'Tap mic to speak',
    micHint: 'Try: “કાલે સાંજે ડૉક્ટરને બતાવવું છે. મારું નામ રમેશ છે.”',
    micListening: 'Listening... please speak now',
    micSpeaking: 'BolToken is speaking...',
    micNoSupport: 'Live microphone is unavailable in this browser — type below or tap a sample phrase.',
    typePlaceholder: 'Or type in Gujarati, Gujlish, or English...',
    sendBtn: 'Send',
    samplesTitle: 'Try with one tap (Demo phrases)',
    askStaffBtn: 'Talk to clinic staff',
    slotName: 'Name',
    slotDate: 'Date',
    slotTime: 'Time Slot',
    slotReason: 'Reason',
    notGiven: 'Pending',
    confirmTitle: 'Please confirm before booking',
    confirmBtn: 'Yes, confirm token',
    editBtn: 'Edit details',
    cancelBtn: 'Start over',
    consentText: 'I consent to receive my token and a two-tokens-away reminder via WhatsApp/SMS.',
    phonePlaceholder: 'Mobile number (optional · for WhatsApp/SMS)',
    pipeVoice: 'Voice',
    pipeVoiceSub: 'GU / mixed',
    pipeSTT: 'Speech STT',
    pipeSTTSub: 'Recognize',
    pipeDM: 'Dialogue',
    pipeDMSub: 'Slot + confirm',
    pipeToken: 'Token',
    pipeTokenSub: 'Live queue',
    pipeReply: 'Reply',
    pipeReplySub: 'TTS + SMS',
    chatTitle: 'Conversation',
    newChat: 'New chat',
    playAloud: 'Listen',
    queueEyebrow: 'Live Clinic Queue',
    queueTitle: 'When will my turn come?',
    queueDesc: 'Enter your token number or ask by voice to see patients ahead and when to leave home.',
    checkBtn: 'Check',
    tokenInputPlaceholder: 'Token number (e.g. 12)',
    servingNow: 'Now Serving',
    waitingCount: 'Waiting',
    avgWait: 'Est. Mins / Patient',
    completedToday: 'Completed Today',
    recEyebrow: 'Clinic Reception Dashboard',
    recTitle: 'Simple Queue Control',
    recDesc: 'Mirrors paper-token flow (Next, Skip, Mark Done) while BolToken handles routine calls.',
    nextBtn: 'Next Token',
    skipBtn: 'Skip',
    doneBtn: 'Mark Done',
    callAgainBtn: 'Call Again',
    walkinBtn: '+ Walk-in Token',
    settingsBtn: 'Settings',
    resetDemoBtn: 'Reset Demo',
    handoffTitle: 'Human Handoff Inbox',
    followupTitle: 'Follow-up Reminders',
    labEyebrow: 'Evaluation Honesty & Safety',
    labTitle: 'Safety, Privacy & Test Lab',
    labDesc: 'Run live tests on Gujarati, code-mixed speech, corrections, unclear input, and no-diagnosis guardrails.'
  }
};

export function t(lang, key) {
  if (lang === 'bi') {
    const gu = STRINGS.gu[key] || '';
    const en = STRINGS.en[key] || '';
    if (!gu || gu === en) return en || gu;
    return gu;
  }
  return (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.gu[key] || STRINGS.en[key] || key;
}

export function tBi(lang, guText, enText) {
  if (lang === 'en') return enText;
  if (lang === 'bi') return `${guText} · ${enText}`;
  return guText;
}

export function toGuDigits(value) {
  const map = ['૦', '૧', '૨', '૩', '૪', '૫', '૬', '૭', '૮', '૯'];
  return String(value).replace(/\d/g, (d) => map[Number(d)]);
}

export function formatNum(lang, value) {
  return lang === 'gu' ? toGuDigits(value) : String(value);
}

export function statusLabel(lang, status) {
  const labels = {
    'with-doctor': ['ડૉક્ટર સાથે', 'With doctor'],
    'waiting': ['રાહમાં', 'Waiting'],
    'reminded': ['રિમાઇન્ડર મોકલાયું', 'Reminded'],
    'skipped': ['છોડી દીધું', 'Skipped'],
    'done': ['પૂર્ણ', 'Done']
  };
  const pair = labels[status] || [status, status];
  return tBi(lang, pair[0], pair[1]);
}
