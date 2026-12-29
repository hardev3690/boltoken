const STORAGE_KEY = 'boltoken_clinic_state_v1';
const CHANNEL_NAME = 'boltoken_live_sync';

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;

export function getTodayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function createSeedState() {
  const today = getTodayISO(0);
  const tomorrow = getTodayISO(1);
  return {
    settings: {
      clinicNameGu: 'શ્રી આરોગ્ય ક્લિનિક',
      clinicNameEn: 'Shree Aarogya Clinic',
      doctorNameGu: 'ડૉ. રાજેશ પટેલ',
      doctorNameEn: 'Dr. Rajesh Patel',
      avgMinutesPerPatient: 8,
      clinicHoursGu: 'સવારે ૯:૦૦–૧:૦૦ · સાંજે ૫:૦૦–૮:૩૦',
      clinicHoursEn: '9:00 AM–1:00 PM · 5:00 PM–8:30 PM',
      defaultBringNoteGu: 'જૂની રિપોર્ટ અને ઓળખપત્ર સાથે લાવો',
      defaultBringNoteEn: 'Bring previous reports and ID'
    },
    nextTokenNumber: 12,
    latestPatientToken: null,
    tokens: [
      {
        number: 8,
        name: 'મહેશભાઈ',
        phone: '9825011208',
        consent: true,
        dateISO: today,
        dateLabelGu: 'આજે',
        dateLabelEn: 'Today',
        timeSlotGu: 'સવારે ૯:૩૦',
        timeSlotEn: '9:30 AM',
        reasonGu: 'સામાન્ય ચેકઅપ',
        reasonEn: 'Routine checkup',
        bringNoteGu: 'જૂની રિપોર્ટ સાથે લાવો',
        bringNoteEn: 'Bring previous reports',
        status: 'done',
        source: 'voice',
        remindedAt: null,
        followUpDate: getTodayISO(7),
        createdAt: new Date(Date.now() - 3600 * 1000 * 2).toISOString()
      },
      {
        number: 9,
        name: 'શાંતાબેન',
        phone: '9898044319',
        consent: true,
        dateISO: today,
        dateLabelGu: 'આજે',
        dateLabelEn: 'Today',
        timeSlotGu: 'સવારે ૯:૪૫',
        timeSlotEn: '9:45 AM',
        reasonGu: 'બ્લડ પ્રેશર તપાસ',
        reasonEn: 'Blood pressure check',
        bringNoteGu: 'બીપીની દવાની ચિઠ્ઠી સાથે લાવો',
        bringNoteEn: 'Bring current BP slip',
        status: 'done',
        source: 'voice',
        remindedAt: null,
        followUpDate: getTodayISO(14),
        createdAt: new Date(Date.now() - 3600 * 1000 * 1.5).toISOString()
      },
      {
        number: 10,
        name: 'હર્ષદભાઈ',
        phone: '9904077810',
        consent: true,
        dateISO: today,
        dateLabelGu: 'આજે',
        dateLabelEn: 'Today',
        timeSlotGu: 'સવારે ૧૦:૦૦',
        timeSlotEn: '10:00 AM',
        reasonGu: 'તાવ અને શરદી',
        reasonEn: 'Fever and cold',
        bringNoteGu: 'જૂની રિપોર્ટ સાથે લાવો',
        bringNoteEn: 'Bring previous reports',
        status: 'with-doctor',
        source: 'voice',
        remindedAt: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
        followUpDate: '',
        createdAt: new Date(Date.now() - 3600 * 1000).toISOString()
      },
      {
        number: 11,
        name: 'ગીતાબેન',
        phone: '9727065411',
        consent: true,
        dateISO: today,
        dateLabelGu: 'આજે',
        dateLabelEn: 'Today',
        timeSlotGu: 'સવારે ૧૦:૧૦',
        timeSlotEn: '10:10 AM',
        reasonGu: 'રિપોર્ટ બતાવવા',
        reasonEn: 'Report review',
        bringNoteGu: 'લેબ રિપોર્ટ સાથે લાવો',
        bringNoteEn: 'Bring lab reports',
        status: 'waiting',
        source: 'walk-in',
        remindedAt: null,
        followUpDate: '',
        createdAt: new Date(Date.now() - 25 * 60 * 1000).toISOString()
      }
    ],
    handoffs: [
      {
        id: 'ho-demo-1',
        patientName: 'ભીખાભાઈ',
        reason: 'અસ્પષ્ટ અવાજ · ઘરમાં નેટવર્ક નબળું (Low confidence)',
        utterance: 'આવતા અઠવાડિયે... રિપોર્ટ... અવાજ કપાય છે',
        status: 'open',
        createdAt: new Date(Date.now() - 12 * 60 * 1000).toISOString()
      }
    ],
    followUps: [
      {
        id: 'fu-demo-1',
        patientName: 'શાંતાબેન',
        phone: '9898044319',
        reasonGu: 'બ્લડ પ્રેશર ફોલો-અપ',
        reasonEn: 'BP Follow-up',
        dueDate: tomorrow,
        status: 'pending'
      }
    ],
    remindersLog: [],
    lastEvent: null
  };
}

let state = loadState();
const listeners = new Set();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedState();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.tokens)) return createSeedState();
    return parsed;
  } catch {
    return createSeedState();
  }
}

function saveAndNotify(broadcast = true) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // storage quota fallback
  }
  if (broadcast && channel) {
    try {
      channel.postMessage({ type: 'SYNC', state });
    } catch {
      // ignore closed channel
    }
  }
  listeners.forEach((fn) => fn(state));
}

if (channel) {
  channel.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SYNC' && event.data.state) {
      state = event.data.state;
      listeners.forEach((fn) => fn(state));
    }
  });
}

window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY && e.newValue) {
    try {
      state = JSON.parse(e.newValue);
      listeners.forEach((fn) => fn(state));
    } catch {
      // ignore
    }
  }
});

export function getState() {
  return state;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function maskPhone(phone, reveal = false) {
  if (!phone) return '—';
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return '—';
  if (reveal) return digits;
  const tail = digits.slice(-4);
  return `•••••• ${tail}`;
}

export function getServingToken() {
  return state.tokens.find((tok) => tok.status === 'with-doctor') || null;
}

export function getActiveQueue() {
  return state.tokens
    .filter((tok) => tok.status === 'with-doctor' || tok.status === 'waiting' || tok.status === 'reminded')
    .sort((a, b) => a.number - b.number);
}

export function getPatientsAhead(tokenNumber) {
  const target = state.tokens.find((tok) => tok.number === Number(tokenNumber));
  if (!target) return null;
  if (target.status === 'done') return { token: target, ahead: 0, estWait: 0, state: 'done' };
  if (target.status === 'skipped') return { token: target, ahead: 0, estWait: 0, state: 'skipped' };
  if (target.status === 'with-doctor') return { token: target, ahead: 0, estWait: 0, state: 'serving' };

  const aheadTokens = state.tokens.filter(
    (tok) =>
      tok.number < target.number &&
      (tok.status === 'with-doctor' || tok.status === 'waiting' || tok.status === 'reminded')
  );
  const ahead = aheadTokens.length;
  return {
    token: target,
    ahead,
    estWait: ahead * (state.settings.avgMinutesPerPatient || 8),
    state: ahead <= 2 ? 'soon' : 'waiting'
  };
}

function triggerTwoTokensAwayReminders() {
  const triggered = [];
  state.tokens.forEach((tok) => {
    if (tok.status !== 'waiting') return;
    const info = getPatientsAhead(tok.number);
    if (info && info.ahead > 0 && info.ahead <= 2) {
      tok.status = 'reminded';
      tok.remindedAt = new Date().toISOString();
      const messageGu = `નમસ્તે ${tok.name}, તમારો ટોકન નંબર ${tok.number} હવે ${info.ahead} ટોકન દૂર છે. કૃપા કરીને ${state.settings.clinicNameGu} જવા નીકળો.`;
      const messageEn = `Hello ${tok.name}, Token #${tok.number} is now ${info.ahead} token(s) away. Please leave for ${state.settings.clinicNameEn}.`;
      state.remindersLog.unshift({
        id: `rem-${Date.now()}-${tok.number}`,
        tokenNumber: tok.number,
        patientName: tok.name,
        channel: tok.consent ? 'Voice + WhatsApp/SMS' : 'Voice Only (No SMS consent)',
        messageGu,
        messageEn,
        sentAt: new Date().toISOString()
      });
      triggered.push({ tokenNumber: tok.number, name: tok.name, ahead: info.ahead, messageGu, messageEn });
    }
  });
  return triggered;
}

export function createToken({ name, phone = '', consent = true, dateISO, dateLabelGu, dateLabelEn, timeSlotGu, timeSlotEn, reasonGu, reasonEn, bringNoteGu, bringNoteEn, source = 'voice' }) {
  const num = state.nextTokenNumber++;
  const newToken = {
    number: num,
    name: name || 'દર્દી',
    phone: String(phone || '').replace(/\D/g, '').slice(-10),
    consent: Boolean(consent),
    dateISO: dateISO || getTodayISO(0),
    dateLabelGu: dateLabelGu || 'કાલે',
    dateLabelEn: dateLabelEn || 'Tomorrow',
    timeSlotGu: timeSlotGu || 'સવારે ૧૦:૦૦',
    timeSlotEn: timeSlotEn || '10:00 AM',
    reasonGu: reasonGu || 'ડૉક્ટર તપાસ',
    reasonEn: reasonEn || 'Doctor consultation',
    bringNoteGu: bringNoteGu || state.settings.defaultBringNoteGu,
    bringNoteEn: bringNoteEn || state.settings.defaultBringNoteEn,
    status: 'waiting',
    source,
    remindedAt: null,
    followUpDate: '',
    createdAt: new Date().toISOString()
  };

  state.tokens.push(newToken);
  if (source === 'voice') {
    state.latestPatientToken = num;
  }

  const triggered = triggerTwoTokensAwayReminders();
  state.lastEvent = {
    type: 'TOKEN_CREATED',
    tokenNumber: num,
    triggered,
    ts: Date.now()
  };
  saveAndNotify();
  return newToken;
}

export function advanceNextToken() {
  const current = getServingToken();
  if (current) {
    current.status = 'done';
  }
  const next = state.tokens
    .filter((tok) => tok.status === 'waiting' || tok.status === 'reminded')
    .sort((a, b) => a.number - b.number)[0];
  if (next) {
    next.status = 'with-doctor';
  }
  const triggered = triggerTwoTokensAwayReminders();
  state.lastEvent = {
    type: 'NEXT_TOKEN',
    nowServing: next ? next.number : null,
    triggered,
    ts: Date.now()
  };
  saveAndNotify();
  return { currentDone: current, nowServing: next, triggered };
}

export function skipCurrentOrToken(tokenNumber = null) {
  const target = tokenNumber
    ? state.tokens.find((tok) => tok.number === Number(tokenNumber))
    : getServingToken();
  if (!target) return null;
  target.status = 'skipped';
  const next = state.tokens
    .filter((tok) => tok.status === 'waiting' || tok.status === 'reminded')
    .sort((a, b) => a.number - b.number)[0];
  if (!getServingToken() && next) {
    next.status = 'with-doctor';
  }
  const triggered = triggerTwoTokensAwayReminders();
  state.lastEvent = {
    type: 'SKIP_TOKEN',
    skipped: target.number,
    nowServing: next ? next.number : null,
    triggered,
    ts: Date.now()
  };
  saveAndNotify();
  return { skipped: target, nowServing: next, triggered };
}

export function markTokenDone(tokenNumber = null) {
  const target = tokenNumber
    ? state.tokens.find((tok) => tok.number === Number(tokenNumber))
    : getServingToken();
  if (!target) return null;
  target.status = 'done';
  const next = state.tokens
    .filter((tok) => tok.status === 'waiting' || tok.status === 'reminded')
    .sort((a, b) => a.number - b.number)[0];
  if (!getServingToken() && next) {
    next.status = 'with-doctor';
  }
  const triggered = triggerTwoTokensAwayReminders();
  state.lastEvent = {
    type: 'DONE_TOKEN',
    done: target.number,
    nowServing: next ? next.number : null,
    triggered,
    ts: Date.now()
  };
  saveAndNotify();
  return { done: target, nowServing: next, triggered };
}

export function bringBackSkipped(tokenNumber) {
  const target = state.tokens.find((tok) => tok.number === Number(tokenNumber));
  if (!target) return null;
  target.status = getServingToken() ? 'waiting' : 'with-doctor';
  const triggered = triggerTwoTokensAwayReminders();
  state.lastEvent = { type: 'RESTORE_TOKEN', tokenNumber: target.number, triggered, ts: Date.now() };
  saveAndNotify();
  return target;
}

export function addHandoff({ patientName = 'અજ્ઞાત દર્દી', reason = 'Patient requested staff', utterance = '' }) {
  const item = {
    id: `ho-${Date.now()}`,
    patientName,
    reason,
    utterance,
    status: 'open',
    createdAt: new Date().toISOString()
  };
  state.handoffs.unshift(item);
  state.lastEvent = { type: 'HANDOFF', id: item.id, ts: Date.now() };
  saveAndNotify();
  return item;
}

export function resolveHandoff(id) {
  const item = state.handoffs.find((h) => h.id === id);
  if (item) {
    item.status = 'resolved';
    saveAndNotify();
  }
}

export function addFollowUp({ patientName, phone, reasonGu, reasonEn, dueDate }) {
  const item = {
    id: `fu-${Date.now()}`,
    patientName,
    phone: String(phone || '').replace(/\D/g, '').slice(-10),
    reasonGu: reasonGu || 'ફોલો-અપ તપાસ',
    reasonEn: reasonEn || 'Follow-up visit',
    dueDate: dueDate || getTodayISO(7),
    status: 'pending'
  };
  state.followUps.unshift(item);
  saveAndNotify();
  return item;
}

export function markFollowUpBooked(id) {
  const item = state.followUps.find((f) => f.id === id);
  if (item) {
    item.status = 'rebooked';
    saveAndNotify();
  }
}

export function updateSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  saveAndNotify();
}

export function resetDemoState() {
  state = createSeedState();
  saveAndNotify();
}
