import { t, tBi, formatNum, statusLabel } from './i18n.js';
import {
  getState,
  subscribe,
  maskPhone,
  getServingToken,
  getActiveQueue,
  getPatientsAhead,
  createToken,
  advanceNextToken,
  skipCurrentOrToken,
  markTokenDone,
  bringBackSkipped,
  addHandoff,
  resolveHandoff,
  addFollowUp,
  markFollowUpBooked,
  updateSettings,
  resetDemoState,
  getTodayISO
} from './state.js';
import {
  parseUtterance,
  buildReadback,
  SAMPLE_PHRASES,
  EVALUATION_SUITE
} from './nlu.js';
import {
  isSTTSupported,
  startListening,
  stopListening,
  speakText,
  stopSpeaking,
  playChime
} from './voice.js';

/* ---------- Local UI State ---------- */
const ui = {
  view: 'patient', // patient | queue | reception | lab
  lang: 'gu',      // gu | bi | en
  ttsEnabled: true,
  micState: 'idle', // idle | listening | speaking
  interimText: '',
  pipelineStage: 0, // 0=voice, 1=stt, 2=dm/confirm, 3=token, 4=reply
  revealPhones: false,
  trackedTokenNumber: null,
  lastSeenEventTs: 0,
  alertBanner: null,
  evalResults: null,
  dialogue: {
    draft: {
      name: '',
      dateISO: '',
      dateLabelGu: '',
      dateLabelEn: '',
      timeSlotGu: '',
      timeSlotEn: '',
      reasonGu: '',
      reasonEn: '',
      bringNoteGu: '',
      bringNoteEn: '',
      phone: '',
      consent: true
    },
    awaitingConfirm: false,
    confirmedToken: null,
    messages: [
      {
        role: 'bot',
        type: 'normal',
        textGu: 'નમસ્તે! હું બોલટોકન છું. બોલો, ક્યારે ડૉક્ટરને બતાવવું છે અને તમારું નામ શું છે?',
        textEn: 'Hello! I am BolToken. Speak when you would like to visit the doctor and your name.'
      }
    ]
  }
};

/* ---------- Utilities ---------- */
function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, variant = 'teal') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${variant === 'amber' ? 'toast-amber' : variant === 'red' ? 'toast-red' : ''}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    el.style.transition = '0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 3800);
}

function speakIfEnabled(guText, enText) {
  if (!ui.ttsEnabled) return;
  const text = ui.lang === 'en' ? enText : guText;
  const langCode = ui.lang === 'en' ? 'en-IN' : 'gu-IN';
  ui.micState = 'speaking';
  updateMicDOM();
  speakText(text, {
    lang: langCode,
    enabled: ui.ttsEnabled,
    onEnd: () => {
      if (ui.micState === 'speaking') {
        ui.micState = 'idle';
        updateMicDOM();
      }
    }
  });
}

function getDraftText(msg) {
  return tBi(ui.lang, msg.textGu, msg.textEn);
}

function hasAllRequiredSlots(draft) {
  return Boolean(draft.name && draft.dateISO && draft.timeSlotEn);
}

/* ---------- Modal Helpers ---------- */
function openModal(html) {
  const root = document.getElementById('modal-root');
  const card = document.getElementById('modal-card');
  card.innerHTML = html;
  root.classList.remove('hidden');
}

function closeModal() {
  const root = document.getElementById('modal-root');
  root.classList.add('hidden');
  document.getElementById('modal-card').innerHTML = '';
}

/* ---------- Dialogue / NLU Engine Integration ---------- */
function resetDialogue() {
  stopListening();
  stopSpeaking();
  ui.micState = 'idle';
  ui.interimText = '';
  ui.pipelineStage = 0;
  ui.dialogue = {
    draft: {
      name: '',
      dateISO: '',
      dateLabelGu: '',
      dateLabelEn: '',
      timeSlotGu: '',
      timeSlotEn: '',
      reasonGu: '',
      reasonEn: '',
      bringNoteGu: '',
      bringNoteEn: '',
      phone: '',
      consent: true
    },
    awaitingConfirm: false,
    confirmedToken: null,
    messages: [
      {
        role: 'bot',
        type: 'normal',
        textGu: 'નમસ્તે! ફરી શરૂ કરીએ. બોલો — તમારું નામ અને ક્યારે ડૉક્ટરને મળવું છે?',
        textEn: 'Hello! Let us start fresh. Please tell me your name and when you want to see the doctor.'
      }
    ]
  };
  render();
}

function pushBotMessage(textGu, textEn, type = 'normal') {
  ui.dialogue.messages.push({ role: 'bot', type, textGu, textEn });
  speakIfEnabled(textGu, textEn);
}

function finalizeTokenFromDraft() {
  const d = ui.dialogue.draft;
  const tok = createToken({
    name: d.name,
    phone: d.phone,
    consent: d.consent,
    dateISO: d.dateISO || getTodayISO(1),
    dateLabelGu: d.dateLabelGu || 'કાલે',
    dateLabelEn: d.dateLabelEn || 'Tomorrow',
    timeSlotGu: d.timeSlotGu || 'સવારે ૧૦:૦૦',
    timeSlotEn: d.timeSlotEn || '10:00 AM',
    reasonGu: d.reasonGu || 'સામાન્ય તપાસ',
    reasonEn: d.reasonEn || 'General consultation',
    bringNoteGu: d.bringNoteGu || getState().settings.defaultBringNoteGu,
    bringNoteEn: d.bringNoteEn || getState().settings.defaultBringNoteEn,
    source: 'voice'
  });

  ui.dialogue.awaitingConfirm = false;
  ui.dialogue.confirmedToken = tok;
  ui.trackedTokenNumber = tok.number;
  ui.pipelineStage = 4;
  playChime('confirm');

  const msgGu = `તમારો ટોકન નંબર ${tok.number} પાક્કો થઈ ગયો છે. ${tok.bringNoteGu}. તમારો વારો નજીક આવશે ત્યારે હું યાદ કરાવીશ.`;
  const msgEn = `Your Token #${tok.number} is confirmed. ${tok.bringNoteEn}. I will remind you when your turn is two tokens away.`;
  pushBotMessage(msgGu, msgEn, 'normal');

  showToast(tBi(ui.lang, `ટોકન #${tok.number} બુક થયું!`, `Token #${tok.number} confirmed!`));
  render();
}

function handleUserUtterance(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return;

  ui.interimText = '';
  ui.pipelineStage = 1;
  ui.dialogue.messages.push({ role: 'patient', type: 'normal', textGu: text, textEn: text });

  const parsed = parseUtterance(text, { awaitingConfirm: ui.dialogue.awaitingConfirm });
  ui.pipelineStage = 2;

  // Apply any newly extracted slots (including partial corrections!)
  const d = ui.dialogue.draft;
  if (parsed.slots.name) d.name = parsed.slots.name;
  if (parsed.slots.date) {
    d.dateISO = parsed.slots.date.dateISO;
    d.dateLabelGu = parsed.slots.date.dateLabelGu;
    d.dateLabelEn = parsed.slots.date.dateLabelEn;
  }
  if (parsed.slots.time) {
    d.timeSlotGu = parsed.slots.time.timeSlotGu;
    d.timeSlotEn = parsed.slots.time.timeSlotEn;
  }
  if (parsed.slots.reason) {
    d.reasonGu = parsed.slots.reason.reasonGu;
    d.reasonEn = parsed.slots.reason.reasonEn;
    d.bringNoteGu = parsed.slots.reason.bringNoteGu;
    d.bringNoteEn = parsed.slots.reason.bringNoteEn;
  }
  if (parsed.slots.phone) d.phone = parsed.slots.phone;

  // Route by intent
  if (parsed.intent === 'medical_refusal') {
    ui.dialogue.awaitingConfirm = false;
    pushBotMessage(
      'હું દવા કે તબીબી નિદાન વિશે સલાહ આપી શકતો નથી. હું તમને ડૉક્ટરને બતાવવા માટે ટોકન બુક કરવામાં મદદ કરી શકું છું. શું ટોકન બુક કરવું છે?',
      'I cannot give medical advice or diagnose conditions. I can help you book a confirmed clinic token to see the doctor. Would you like to book one?',
      'safety'
    );
  } else if (parsed.intent === 'human_handoff') {
    ui.dialogue.awaitingConfirm = false;
    addHandoff({
      patientName: d.name || 'અજ્ઞાત દર્દી',
      reason: tBi(ui.lang, 'દર્દીએ સ્ટાફ સાથે વાત કરવાની વિનંતી કરી', 'Patient requested clinic staff'),
      utterance: text
    });
    playChime('alert');
    pushBotMessage(
      'બરાબર, મેં તમારી વિનંતી ક્લિનિકના રિસેપ્શન સ્ટાફને મોકલી છે. થોડી જ વારમાં તેઓ તમને મદદ કરશે.',
      'Certainly. I have alerted our reception staff in the Reception Dashboard — a team member will assist you shortly.',
      'safety'
    );
    showToast(tBi(ui.lang, 'રિસેપ્શન સ્ટાફને જાણ કરાઈ છે.', 'Clinic staff notified for handoff.'), 'amber');
  } else if (parsed.intent === 'confirm_yes') {
    if (hasAllRequiredSlots(d)) {
      finalizeTokenFromDraft();
      return;
    }
    pushBotMessage(
      'હજી થોડી વિગત બાકી છે. કૃપા કરીને તમારું નામ, દિવસ અને સમય જણાવો.',
      'A few details are still missing. Please share your name, preferred day, and time.'
    );
  } else if (parsed.intent === 'confirm_no') {
    ui.dialogue.awaitingConfirm = false;
    pushBotMessage(
      'ચોક્કસ! શું બદલવું છે? નામ, તારીખ કે સમય — તમે બોલીને સુધારી શકો છો.',
      'No problem! Which detail would you like to change — name, date, or time?'
    );
  } else if (parsed.intent === 'queue_status') {
    const state = getState();
    const serving = getServingToken();
    const targetNum = ui.dialogue.confirmedToken?.number || state.latestPatientToken || state.tokens.find((tok) => tok.status === 'waiting' || tok.status === 'reminded')?.number;
    const info = targetNum ? getPatientsAhead(targetNum) : null;
    ui.pipelineStage = 3;

    if (info && info.token) {
      if (info.state === 'serving') {
        pushBotMessage(
          `ટોકન નંબર ${info.token.number}: હાલ તમારો જ વારો ચાલુ છે! કૃપા કરીને ડૉક્ટરના રૂમમાં જાઓ.`,
          `Token #${info.token.number}: It is your turn right now! Please head in to see the doctor.`
        );
      } else {
        const leaveNoteGu = info.ahead <= 2 ? ' હવે ઘરેથી નીકળવાનો સમય થઈ ગયો છે.' : ' હજી ઘરે આરામથી રહો, બે ટોકન બાકી હશે ત્યારે હું યાદ કરાવીશ.';
        const leaveNoteEn = info.ahead <= 2 ? ' It is time to leave home now.' : ' You can wait comfortably at home — I will remind you when 2 tokens away.';
        pushBotMessage(
          `હાલ ટોકન ${serving ? serving.number : '—'} ચાલુ છે. તમારા ટોકન ${info.token.number} પહેલાં ${info.ahead} દર્દીઓ છે (અંદાજે ${info.estWait} મિનિટ).${leaveNoteGu}`,
          `Currently serving Token #${serving ? serving.number : '—'}. Your Token #${info.token.number} has ${info.ahead} patient(s) ahead (~${info.estWait} mins wait).${leaveNoteEn}`
        );
      }
    } else {
      const waiting = getActiveQueue().length;
      pushBotMessage(
        `હાલ ટોકન ${serving ? serving.number : '—'} ચાલુ છે અને કતારમાં કુલ ${waiting} દર્દીઓ છે. તમારો ટોકન નંબર જોવા “લાઇવ કતાર” ખોલો.`,
        `Currently serving Token #${serving ? serving.number : '—'} with ${waiting} active patient(s). Open Live Queue to check any token number.`
      );
    }
  } else if (parsed.intent === 'unclear') {
    pushBotMessage(
      'માફ કરશો, મને સ્પષ્ટ સંભળાયું નહીં — હું અંદાજ લગાવીને ટોકન બુક નહીં કરું. કૃપા કરીને ફરી બોલો અથવા “રિસેપ્શનિસ્ટ સાથે વાત કરો” દબાવો.',
      'Sorry, I did not catch that clearly — I never book on a guess. Please speak again, or tap “Talk to clinic staff”.',
      'safety'
    );
  } else {
    // Booking or Correction flow with strict slot-filling
    ui.dialogue.confirmedToken = null;

    if (!d.name && !d.dateISO && !d.timeSlotEn) {
      pushBotMessage(
        'ચોક્કસ. કૃપા કરીને તમારું નામ અને ક્યારે (આજે/કાલે, સવારે/સાંજે) બતાવવું છે તે બોલો.',
        'Sure! Please tell me your name and when you would like to visit (today/tomorrow, morning/evening).'
      );
    } else if (!d.name) {
      pushBotMessage(
        'તમારું શુભ નામ શું છે?',
        'May I know the patient’s name, please?'
      );
    } else if (!d.dateISO) {
      pushBotMessage(
        `${d.name}, આજે કે કાલે બતાવવું છે?`,
        `${d.name}, would you like to come today or tomorrow?`
      );
    } else if (!d.timeSlotEn) {
      pushBotMessage(
        `${d.name}, ${d.dateLabelGu} સવારે, બપોરે કે સાંજે — કયો સમય અનુકૂળ રહેશે?`,
        `${d.name}, for ${d.dateLabelEn}, do you prefer morning, afternoon, or evening?`
      );
    } else {
      // ALL required slots filled -> MANDATORY read-back confirmation!
      ui.dialogue.awaitingConfirm = true;
      const rb = buildReadback(d);
      const prefixGu = parsed.isCorrection ? 'બરાબર, સુધારી લીધું! ' : '';
      const prefixEn = parsed.isCorrection ? 'Updated! ' : '';
      pushBotMessage(prefixGu + rb.gu, prefixEn + rb.en);
    }
  }

  render();
  const log = document.getElementById('chat-log');
  if (log) log.scrollTop = log.scrollHeight;
}

/* ---------- Voice Controls ---------- */
function toggleMic() {
  if (ui.micState === 'listening') {
    stopListening();
    ui.micState = 'idle';
    updateMicDOM();
    return;
  }
  stopSpeaking();
  if (!isSTTSupported()) {
    showToast(t(ui.lang, 'micNoSupport'), 'amber');
    return;
  }

  ui.micState = 'listening';
  ui.interimText = '';
  ui.pipelineStage = 0;
  playChime('soft');
  updateMicDOM();

  startListening({
    lang: ui.lang === 'en' ? 'en-IN' : 'gu-IN',
    onInterim: (interim) => {
      ui.interimText = interim;
      updateMicDOM();
    },
    onResult: (finalText) => {
      ui.micState = 'idle';
      ui.interimText = '';
      handleUserUtterance(finalText);
    },
    onError: (err) => {
      ui.micState = 'idle';
      ui.interimText = '';
      updateMicDOM();
      if (err === 'not-allowed') {
        showToast(tBi(ui.lang, 'માઇકની પરવાનગી નથી — નીચે લખો અથવા નમૂના વાક્ય દબાવો.', 'Microphone permission denied — type below or tap a sample phrase.'), 'amber');
      } else if (err !== 'no-speech' && err !== 'aborted') {
        showToast(tBi(ui.lang, 'અવાજ ઓળખી શકાયો નહીં, ફરી પ્રયત્ન કરો.', 'Could not recognize speech — please try again.'), 'amber');
      }
    },
    onEnd: () => {
      if (ui.micState === 'listening') {
        ui.micState = 'idle';
        updateMicDOM();
      }
    }
  });
}

function updateMicDOM() {
  const stage = document.getElementById('mic-stage');
  const statusEl = document.getElementById('mic-status');
  const hintEl = document.getElementById('mic-hint');
  if (!stage || !statusEl) return;

  stage.classList.toggle('listening', ui.micState === 'listening');
  stage.classList.toggle('speaking', ui.micState === 'speaking');

  if (ui.micState === 'listening') {
    statusEl.textContent = t(ui.lang, 'micListening');
    if (hintEl) hintEl.textContent = ui.interimText || '...';
  } else if (ui.micState === 'speaking') {
    statusEl.textContent = t(ui.lang, 'micSpeaking');
  } else {
    statusEl.textContent = t(ui.lang, 'micIdle');
    if (hintEl) hintEl.textContent = isSTTSupported() ? t(ui.lang, 'micHint') : t(ui.lang, 'micNoSupport');
  }
}

/* ---------- Header / Banner Sync ---------- */
function syncChrome() {
  const state = getState();
  const serving = getServingToken();
  const openHandoffs = state.handoffs.filter((h) => h.status === 'open').length;

  document.documentElement.lang = ui.lang === 'en' ? 'en' : 'gu';

  const brandSub = document.getElementById('brand-sub');
  if (brandSub) brandSub.textContent = t(ui.lang, 'brandSub');

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    el.textContent = t(ui.lang, key);
  });

  document.querySelectorAll('.nav-tab, .mobile-nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-view') === ui.view);
  });

  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-lang') === ui.lang);
  });

  const pill = document.getElementById('nav-serving-pill');
  if (pill) pill.textContent = serving ? `#${formatNum(ui.lang, serving.number)}` : '—';

  const badge = document.getElementById('nav-handoff-badge');
  if (badge) {
    badge.textContent = String(openHandoffs);
    badge.classList.toggle('hidden', openHandoffs === 0);
  }

  const ttsBtn = document.getElementById('tts-toggle');
  if (ttsBtn) ttsBtn.setAttribute('aria-pressed', String(ui.ttsEnabled));
  document.getElementById('tts-icon-on')?.classList.toggle('hidden', !ui.ttsEnabled);
  document.getElementById('tts-icon-off')?.classList.toggle('hidden', ui.ttsEnabled);

  const banner = document.getElementById('live-alert-banner');
  const alertText = document.getElementById('live-alert-text');
  if (banner && alertText) {
    if (ui.alertBanner) {
      alertText.textContent = ui.alertBanner;
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  }
}

/* ---------- View Renderers ---------- */
function renderPipeline() {
  const steps = [
    [t(ui.lang, 'pipeVoice'), t(ui.lang, 'pipeVoiceSub')],
    [t(ui.lang, 'pipeSTT'), t(ui.lang, 'pipeSTTSub')],
    [t(ui.lang, 'pipeDM'), t(ui.lang, 'pipeDMSub')],
    [t(ui.lang, 'pipeToken'), t(ui.lang, 'pipeTokenSub')],
    [t(ui.lang, 'pipeReply'), t(ui.lang, 'pipeReplySub')]
  ];
  return `
    <div class="pipeline" aria-label="BolToken voice pipeline">
      ${steps
        .map((s, idx) => {
          const cls = idx === ui.pipelineStage ? 'active' : idx < ui.pipelineStage ? 'done' : '';
          return `
            <div class="pipe-step ${cls}">
              <strong>${esc(s[0])}</strong>
              <span>${esc(s[1])}</span>
            </div>
            ${idx < steps.length - 1 ? '<span class="pipe-arrow" aria-hidden="true">→</span>' : ''}
          `;
        })
        .join('')}
    </div>
  `;
}

function renderPatientView() {
  const state = getState();
  const s = state.settings;
  const d = ui.dialogue.draft;
  const serving = getServingToken();
  const clinicName = tBi(ui.lang, s.clinicNameGu, s.clinicNameEn);
  const doctorName = tBi(ui.lang, s.doctorNameGu, s.doctorNameEn);

  const confirmedToken = ui.dialogue.confirmedToken;
  const liveInfo = confirmedToken ? getPatientsAhead(confirmedToken.number) : null;

  return `
    ${renderPipeline()}
    <div class="patient-grid">
      <!-- Left: Voice-first Hero -->
      <section class="voice-hero">
        <div class="hero-top-row">
          <span class="clinic-pill">
            <span class="live-dot" aria-hidden="true"></span>
            ${esc(clinicName)} · ${esc(doctorName)}
          </span>
          <span class="chip chip-dark">${esc(tBi(ui.lang, 'ચાલુ ટોકન', 'Serving'))} ${serving ? `#${formatNum(ui.lang, serving.number)}` : '—'}</span>
        </div>

        <h1>${esc(t(ui.lang, 'heroTitle'))}</h1>
        <p class="hero-lead">${esc(t(ui.lang, 'heroLead'))}</p>

        <div class="mic-stage ${ui.micState === 'listening' ? 'listening' : ui.micState === 'speaking' ? 'speaking' : ''}" id="mic-stage">
          <div class="mic-ring-wrap">
            <div class="mic-ring" aria-hidden="true"></div>
            <div class="mic-ring mic-ring-2" aria-hidden="true"></div>
            <button type="button" class="mic-button" id="mic-btn" aria-label="${esc(t(ui.lang, 'micIdle'))}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>
            </button>
          </div>
          <div class="mic-status" id="mic-status">${esc(t(ui.lang, 'micIdle'))}</div>
          <div class="mic-hint" id="mic-hint">${esc(isSTTSupported() ? t(ui.lang, 'micHint') : t(ui.lang, 'micNoSupport'))}</div>
          <div class="waveform" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
        </div>

        <form id="text-utterance-form" class="voice-input-row">
          <input
            type="text"
            id="text-utterance-input"
            class="voice-text-input"
            placeholder="${esc(t(ui.lang, 'typePlaceholder'))}"
            autocomplete="off"
          />
          <button type="submit" class="btn btn-primary">${esc(t(ui.lang, 'sendBtn'))}</button>
        </form>

        <div class="samples-label">${esc(t(ui.lang, 'samplesTitle'))}</div>
        <div class="sample-chips">
          ${SAMPLE_PHRASES.map(
            (p) => `
              <button type="button" class="sample-chip ${p.type === 'safety' ? 'chip-safety-test' : ''}" data-sample="${esc(p.text)}">
                ${esc(tBi(ui.lang, p.labelGu, p.labelEn))}
              </button>
            `
          ).join('')}
        </div>

        <div class="hero-footer-actions">
          <span style="font-size:0.78rem;color:rgba(255,255,255,0.68);">
            ${esc(tBi(ui.lang, s.clinicHoursGu, s.clinicHoursEn))}
          </span>
          <button type="button" class="handoff-link-btn" id="btn-direct-handoff">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92Z"/></svg>
            ${esc(t(ui.lang, 'askStaffBtn'))}
          </button>
        </div>
      </section>

      <!-- Right: Live Dialogue, Slots, Mandatory Confirm & Token -->
      <section class="patient-right">
        ${
          confirmedToken
            ? renderConfirmedTokenCard(confirmedToken, liveInfo)
            : ui.dialogue.awaitingConfirm
              ? renderConfirmationCard(d)
              : ''
        }

        <div class="card">
          <div class="chat-head">
            <div>
              <strong style="font-size:1rem;color:var(--navy-900);">${esc(t(ui.lang, 'chatTitle'))}</strong>
              <span class="chip" style="margin-left:6px;">${esc(tBi(ui.lang, 'ખાતરી પછી જ ટોકન', 'Confirm-first'))}</span>
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="btn-reset-chat">${esc(t(ui.lang, 'newChat'))}</button>
          </div>

          <div class="chat-log" id="chat-log">
            ${ui.dialogue.messages
              .map((m) => {
                const body = m.role === 'patient' ? m.textGu : getDraftText(m);
                const cls =
                  m.role === 'patient'
                    ? 'bubble bubble-patient'
                    : m.type === 'safety'
                      ? 'bubble bubble-safety'
                      : 'bubble bubble-bot';
                return `
                  <div class="${cls}">
                    <div class="bubble-meta">
                      <span>${m.role === 'patient' ? esc(tBi(ui.lang, 'દર્દી', 'Patient')) : 'BolToken'}</span>
                      ${
                        m.role === 'bot'
                          ? `<button type="button" class="bubble-replay" data-speak-gu="${esc(m.textGu)}" data-speak-en="${esc(m.textEn)}">🔊 ${esc(t(ui.lang, 'playAloud'))}</button>`
                          : ''
                      }
                    </div>
                    <div>${esc(body)}</div>
                  </div>
                `;
              })
              .join('')}
          </div>

          <div class="slots-grid" aria-label="Extracted appointment details">
            <div class="slot-box ${d.name ? 'filled' : ''}">
              <div class="slot-label">${esc(t(ui.lang, 'slotName'))}</div>
              <div class="slot-value">${esc(d.name || t(ui.lang, 'notGiven'))}</div>
            </div>
            <div class="slot-box ${d.dateISO ? 'filled' : ''}">
              <div class="slot-label">${esc(t(ui.lang, 'slotDate'))}</div>
              <div class="slot-value">${esc(d.dateISO ? tBi(ui.lang, d.dateLabelGu, d.dateLabelEn) : t(ui.lang, 'notGiven'))}</div>
            </div>
            <div class="slot-box ${d.timeSlotEn ? 'filled' : ''}">
              <div class="slot-label">${esc(t(ui.lang, 'slotTime'))}</div>
              <div class="slot-value">${esc(d.timeSlotEn ? tBi(ui.lang, d.timeSlotGu, d.timeSlotEn) : t(ui.lang, 'notGiven'))}</div>
            </div>
            <div class="slot-box ${d.reasonEn ? 'filled' : ''}">
              <div class="slot-label">${esc(t(ui.lang, 'slotReason'))}</div>
              <div class="slot-value">${esc(d.reasonEn ? tBi(ui.lang, d.reasonGu, d.reasonEn) : t(ui.lang, 'notGiven'))}</div>
            </div>
          </div>
        </div>
      </section>
    </div>
  `;
}

function renderConfirmationCard(d) {
  const rb = buildReadback(d);
  return `
    <div class="confirm-card" id="confirm-card">
      <div class="section-eyebrow">${esc(tBi(ui.lang, 'પગલું ૨ · ફરજિયાત ખાતરી', 'Step 2 · Mandatory Read-back'))}</div>
      <h2 class="confirm-title">${esc(t(ui.lang, 'confirmTitle'))}</h2>
      <p class="confirm-readback">“${esc(tBi(ui.lang, rb.gu, rb.en))}”</p>

      <input
        type="tel"
        inputmode="numeric"
        maxlength="10"
        id="confirm-phone-input"
        class="phone-inline-input"
        value="${esc(d.phone || '')}"
        placeholder="${esc(t(ui.lang, 'phonePlaceholder'))}"
      />

      <label class="consent-row">
        <input type="checkbox" id="confirm-consent-cb" ${d.consent ? 'checked' : ''} />
        <span>${esc(t(ui.lang, 'consentText'))}</span>
      </label>

      <div class="confirm-actions">
        <button type="button" class="btn btn-primary btn-lg" id="btn-confirm-token">✓ ${esc(t(ui.lang, 'confirmBtn'))}</button>
        <button type="button" class="btn btn-outline" id="btn-edit-slots">${esc(t(ui.lang, 'editBtn'))}</button>
        <button type="button" class="btn btn-danger-soft" id="btn-cancel-confirm">${esc(t(ui.lang, 'cancelBtn'))}</button>
      </div>
    </div>
  `;
}

function renderConfirmedTokenCard(tok, liveInfo) {
  const ahead = liveInfo ? liveInfo.ahead : 0;
  const estWait = liveInfo ? liveInfo.estWait : 0;
  const stateTxt =
    liveInfo?.state === 'serving'
      ? tBi(ui.lang, 'હાલ તમારો વારો છે!', 'Your turn now!')
      : liveInfo?.state === 'done'
        ? tBi(ui.lang, 'પૂર્ણ થયું', 'Completed')
        : statusLabel(ui.lang, tok.status);

  return `
    <div class="token-card" id="confirmed-token-card">
      <div class="token-eyebrow">BOLTOKEN · ${esc(tBi(ui.lang, 'પાક્કું ટોકન', 'CONFIRMED'))}</div>
      <div class="token-big-number">Token ${formatNum(ui.lang, tok.number)}</div>
      <p class="token-meta">${esc(tok.name)} · ${esc(tBi(ui.lang, tok.dateLabelGu, tok.dateLabelEn))} · ${esc(tBi(ui.lang, tok.timeSlotGu, tok.timeSlotEn))}</p>
      <p class="token-note">${esc(tBi(ui.lang, tok.bringNoteGu, tok.bringNoteEn))}</p>

      <div class="token-stats-row">
        <div class="token-stat">
          <strong>${formatNum(ui.lang, ahead)}</strong>
          <span>${esc(tBi(ui.lang, 'આગળ દર્દીઓ', 'Ahead of you'))}</span>
        </div>
        <div class="token-stat">
          <strong>~${formatNum(ui.lang, estWait)}m</strong>
          <span>${esc(tBi(ui.lang, 'અંદાજિત રાહ', 'Est. wait'))}</span>
        </div>
        <div class="token-stat">
          <strong style="font-size:0.92rem;color:var(--teal-400);">${esc(stateTxt)}</strong>
          <span>${esc(tBi(ui.lang, 'સ્થિતિ', 'Status'))}</span>
        </div>
      </div>

      <div class="token-actions">
        <button type="button" class="btn btn-primary btn-sm" id="btn-play-token">🔊 ${esc(tBi(ui.lang, 'ટોકન સાંભળો', 'Read Token Aloud'))}</button>
        <button type="button" class="btn btn-outline btn-sm" id="btn-wa-preview">WhatsApp / SMS</button>
        <button type="button" class="btn btn-outline btn-sm" id="btn-track-live">${esc(tBi(ui.lang, 'લાઇવ કતાર', 'Live Queue'))}</button>
        <button type="button" class="btn btn-outline btn-sm" id="btn-print-token">${esc(tBi(ui.lang, 'પ્રિન્ટ', 'Print'))}</button>
      </div>

      <div class="token-delivery">
        ${esc(tok.consent ? tBi(ui.lang, 'અવાજ + WhatsApp/SMS રિમાઇન્ડર સક્રિય', 'Delivered by voice + WhatsApp/SMS (simulated)') : tBi(ui.lang, 'માત્ર અવાજ (SMS સંમતિ વગર)', 'Voice only (no SMS consent given)'))}
      </div>
    </div>
  `;
}

function renderQueueView() {
  const state = getState();
  const serving = getServingToken();
  const active = getActiveQueue();
  const waitingCount = state.tokens.filter((x) => x.status === 'waiting' || x.status === 'reminded').length;
  const completedCount = state.tokens.filter((x) => x.status === 'done').length;

  const defaultTrack = ui.trackedTokenNumber || state.latestPatientToken || active[active.length - 1]?.number || '';
  const info = defaultTrack ? getPatientsAhead(defaultTrack) : null;

  let adviceClass = 'advice-box';
  let adviceHeadline = tBi(ui.lang, 'ટોકન નંબર દાખલ કરો', 'Enter a token number to check live position');
  let adviceDetail = tBi(ui.lang, 'તમારા પહેલાં કેટલા દર્દીઓ છે તે અહીં દેખાશે.', 'You will see how many patients are ahead and whether to leave home.');

  if (info) {
    if (info.state === 'serving') {
      adviceClass = 'advice-box advice-now';
      adviceHeadline = tBi(ui.lang, `ટોકન #${info.token.number}: હાલ તમારો જ વારો છે!`, `Token #${info.token.number}: It is your turn right now!`);
      adviceDetail = tBi(ui.lang, 'કૃપા કરીને સીધા ડૉક્ટરના રૂમમાં જાઓ.', 'Please proceed directly to the doctor’s room.');
    } else if (info.state === 'soon') {
      adviceClass = 'advice-box advice-leave';
      adviceHeadline = tBi(ui.lang, `હવે ઘરેથી નીકળો! (${info.ahead} ટોકન દૂર)`, `Time to leave home! (${info.ahead} token(s) away)`);
      adviceDetail = tBi(ui.lang, `અંદાજે ${info.estWait} મિનિટમાં વારો આવશે. ${info.token.bringNoteGu}.`, `Estimated wait: ~${info.estWait} min. ${info.token.bringNoteEn}.`);
    } else if (info.state === 'done') {
      adviceHeadline = tBi(ui.lang, `ટોકન #${info.token.number} પૂર્ણ થઈ ગયું છે`, `Token #${info.token.number} is completed`);
      adviceDetail = tBi(ui.lang, 'ફોલો-અપ માટે બોલીને નવું ટોકન બુક કરી શકો છો.', 'Need a follow-up visit? Book again by voice in one tap.');
    } else if (info.state === 'skipped') {
      adviceHeadline = tBi(ui.lang, `ટોકન #${info.token.number} છોડી દેવાયું છે`, `Token #${info.token.number} was skipped`);
      adviceDetail = tBi(ui.lang, 'કૃપા કરીને રિસેપ્શન ડેસ્ક પર વાત કરો.', 'Please check with reception to be placed back in the queue.');
    } else {
      adviceHeadline = tBi(ui.lang, `તમારા પહેલાં ${info.ahead} દર્દીઓ છે`, `${info.ahead} patient(s) ahead of you`);
      adviceDetail = tBi(ui.lang, `અંદાજે ${info.estWait} મિનિટ લાગશે — ઘરે આરામથી રહો, બે ટોકન પહેલાં હું યાદ કરાવીશ.`, `Estimated wait: ~${info.estWait} min — stay comfortable at home, we will remind you at 2 tokens away.`);
    }
  }

  return `
    <div style="margin-bottom:18px;">
      <div class="section-eyebrow">${esc(t(ui.lang, 'queueEyebrow'))}</div>
      <h1 class="section-title">${esc(t(ui.lang, 'queueTitle'))}</h1>
      <p class="section-desc">${esc(t(ui.lang, 'queueDesc'))}</p>
    </div>

    <div class="queue-hero-grid">
      <div class="kpi-card kpi-dark">
        <div class="kpi-label">${esc(t(ui.lang, 'servingNow'))}</div>
        <div class="kpi-value">${serving ? `#${formatNum(ui.lang, serving.number)}` : '—'}</div>
        <div class="kpi-sub">${serving ? esc(serving.name) : esc(tBi(ui.lang, 'કોઈ ચાલુ નથી', 'Idle'))}</div>
      </div>
      <div class="kpi-card kpi-teal">
        <div class="kpi-label">${esc(t(ui.lang, 'waitingCount'))}</div>
        <div class="kpi-value">${formatNum(ui.lang, waitingCount)}</div>
        <div class="kpi-sub">${esc(tBi(ui.lang, 'લાઇવ કતારમાં', 'Active in queue'))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${esc(t(ui.lang, 'avgWait'))}</div>
        <div class="kpi-value">${formatNum(ui.lang, state.settings.avgMinutesPerPatient)}m</div>
        <div class="kpi-sub">${esc(tBi(ui.lang, 'અંદાજિત સમય', 'Per consultation'))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${esc(t(ui.lang, 'completedToday'))}</div>
        <div class="kpi-value">${formatNum(ui.lang, completedCount)}</div>
        <div class="kpi-sub">${esc(tBi(ui.lang, 'આજના દર્દીઓ', 'Seen today'))}</div>
      </div>
    </div>

    <div class="queue-tracker-grid">
      <div class="card">
        <strong style="font-size:1.05rem;color:var(--navy-900);">${esc(tBi(ui.lang, 'તમારું ટોકન તપાસો', 'Check your token position'))}</strong>
        <form class="tracker-search" id="queue-check-form">
          <input type="number" id="queue-token-input" class="input-field" value="${esc(defaultTrack)}" placeholder="${esc(t(ui.lang, 'tokenInputPlaceholder'))}" min="1" />
          <button type="submit" class="btn btn-primary">${esc(t(ui.lang, 'checkBtn'))}</button>
        </form>

        <div class="${adviceClass}">
          <div style="font-size:1.12rem;font-weight:800;color:var(--navy-900);margin-bottom:6px;">${esc(adviceHeadline)}</div>
          <div style="color:var(--text-muted);font-size:0.93rem;margin-bottom:14px;">${esc(adviceDetail)}</div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" class="btn btn-navy btn-sm" id="btn-speak-queue">🔊 ${esc(tBi(ui.lang, 'જવાબ સાંભળો', 'Hear status aloud'))}</button>
            <button type="button" class="btn btn-outline btn-sm" data-goto="patient">${esc(tBi(ui.lang, 'નવું ટોકન બુક કરો', 'Book new token'))}</button>
          </div>
        </div>

        ${
          state.remindersLog.length > 0
            ? `
              <div style="margin-top:18px;">
                <div class="section-eyebrow">${esc(tBi(ui.lang, 'તાજેતરનાં રિમાઇન્ડર્સ', 'Recent Automated Reminders'))}</div>
                ${state.remindersLog
                  .slice(0, 3)
                  .map(
                    (rem) => `
                      <div class="followup-item">
                        <div style="display:flex;justify-content:space-between;gap:8px;font-size:0.76rem;font-weight:700;color:var(--teal-700);">
                          <span>Token #${formatNum(ui.lang, rem.tokenNumber)} · ${esc(rem.patientName)}</span>
                          <span>${esc(rem.channel)}</span>
                        </div>
                        <div style="font-size:0.84rem;margin-top:4px;color:var(--text);">${esc(tBi(ui.lang, rem.messageGu, rem.messageEn))}</div>
                      </div>
                    `
                  )
                  .join('')}
              </div>
            `
            : ''
        }
      </div>

      <div class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <strong style="font-size:1.05rem;color:var(--navy-900);">${esc(tBi(ui.lang, 'ચાલુ કતાર બોર્ડ', 'Waiting Room Board'))}</strong>
          <span class="chip">${esc(tBi(ui.lang, 'લાઇવ સિંક', 'Live Multi-Tab Sync'))}</span>
        </div>

        <div class="queue-board-list">
          ${
            active.length === 0
              ? `<div class="empty-state">${esc(tBi(ui.lang, 'હાલ કતારમાં કોઈ દર્દી નથી.', 'No active patients in the queue.'))}</div>`
              : active
                  .map((tok) => {
                    const cls = tok.status === 'with-doctor' ? 'is-serving' : tok.status === 'reminded' ? 'is-reminded' : '';
                    const chipCls = tok.status === 'with-doctor' ? 'chip-dark' : tok.status === 'reminded' ? 'chip-amber' : 'chip-navy';
                    return `
                      <div class="queue-row ${cls}">
                        <div class="queue-row-left">
                          <span class="token-badge">#${formatNum(ui.lang, tok.number)}</span>
                          <div>
                            <div style="font-weight:700;">${esc(tok.name)}</div>
                            <div style="font-size:0.78rem;opacity:0.76;">${esc(tBi(ui.lang, tok.timeSlotGu, tok.timeSlotEn))} · ${esc(tBi(ui.lang, tok.reasonGu, tok.reasonEn))}</div>
                          </div>
                        </div>
                        <span class="chip ${chipCls}">${esc(statusLabel(ui.lang, tok.status))}</span>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      </div>
    </div>
  `;
}

function renderReceptionView() {
  const state = getState();
  const serving = getServingToken();
  const waitingCount = state.tokens.filter((x) => x.status === 'waiting' || x.status === 'reminded').length;
  const sortedTokens = [...state.tokens].sort((a, b) => a.number - b.number);
  const openHandoffs = state.handoffs.filter((h) => h.status === 'open');

  return `
    <div style="display:flex;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:18px;">
      <div>
        <div class="section-eyebrow">${esc(t(ui.lang, 'recEyebrow'))}</div>
        <h1 class="section-title">${esc(t(ui.lang, 'recTitle'))}</h1>
        <p class="section-desc">${esc(t(ui.lang, 'recDesc'))}</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;">
        <button type="button" class="btn btn-outline btn-sm" id="btn-toggle-phones">
          ${ui.revealPhones ? esc(tBi(ui.lang, 'નંબર છુપાવો', 'Mask Phones')) : esc(tBi(ui.lang, 'નંબર જુઓ', 'Reveal Phones'))}
        </button>
        <button type="button" class="btn btn-outline btn-sm" id="btn-open-settings">${esc(t(ui.lang, 'settingsBtn'))}</button>
        <button type="button" class="btn btn-danger-soft btn-sm" id="btn-reset-demo">${esc(t(ui.lang, 'resetDemoBtn'))}</button>
      </div>
    </div>

    <div class="reception-controls">
      <div>
        <div style="font-size:0.74rem;text-transform:uppercase;letter-spacing:0.06em;color:var(--teal-400);font-weight:700;">
          ${esc(t(ui.lang, 'servingNow'))} · ${waitingCount} ${esc(tBi(ui.lang, 'બાકી', 'waiting'))}
        </div>
        <div style="font-size:1.55rem;font-weight:800;">
          ${serving ? `Token #${formatNum(ui.lang, serving.number)} — ${esc(serving.name)}` : esc(tBi(ui.lang, 'કોઈ ટોકન ચાલુ નથી', 'No active token'))}
        </div>
      </div>

      <div class="control-group">
        <button type="button" class="btn btn-primary" id="btn-rec-next">${esc(t(ui.lang, 'nextBtn'))}</button>
        <button type="button" class="btn btn-amber" id="btn-rec-skip" ${serving ? '' : 'disabled'}>${esc(t(ui.lang, 'skipBtn'))}</button>
        <button type="button" class="btn btn-soft" id="btn-rec-done" ${serving ? '' : 'disabled'}>${esc(t(ui.lang, 'doneBtn'))}</button>
        <button type="button" class="btn btn-outline" id="btn-rec-call" ${serving ? '' : 'disabled'}>🔊 ${esc(t(ui.lang, 'callAgainBtn'))}</button>
        <button type="button" class="btn btn-outline" id="btn-open-walkin">${esc(t(ui.lang, 'walkinBtn'))}</button>
      </div>
    </div>

    <div class="reception-grid">
      <div class="card" style="padding:0;overflow:hidden;">
        <div style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <strong>${esc(tBi(ui.lang, 'આજની કતાર', 'Today’s Queue'))}</strong>
          <span class="chip chip-navy">${esc(tBi(ui.lang, 'ફોન નંબર સુરક્ષિત રીતે છુપાવેલ', 'Phones masked by default'))}</span>
        </div>
        <div class="table-wrap">
          <table class="queue-table">
            <thead>
              <tr>
                <th>Token</th>
                <th>${esc(tBi(ui.lang, 'દર્દી', 'Patient'))}</th>
                <th>${esc(tBi(ui.lang, 'ફોન', 'Phone'))}</th>
                <th>${esc(tBi(ui.lang, 'સમય / કારણ', 'Slot / Reason'))}</th>
                <th>${esc(tBi(ui.lang, 'સ્થિતિ', 'Status'))}</th>
                <th>${esc(tBi(ui.lang, 'ક્રિયા', 'Action'))}</th>
              </tr>
            </thead>
            <tbody>
              ${sortedTokens
                .map((tok) => {
                  const rowCls = tok.status === 'with-doctor' ? 'row-serving' : tok.status === 'done' ? 'row-done' : '';
                  const chipCls =
                    tok.status === 'with-doctor'
                      ? 'chip'
                      : tok.status === 'reminded'
                        ? 'chip-amber'
                        : tok.status === 'skipped'
                          ? 'chip-red'
                          : tok.status === 'done'
                            ? 'chip-navy'
                            : 'chip-blue';
                  return `
                    <tr class="${rowCls}">
                      <td><strong>#${formatNum(ui.lang, tok.number)}</strong></td>
                      <td>
                        <div style="font-weight:700;">${esc(tok.name)}</div>
                        <div style="font-size:0.72rem;color:var(--text-soft);">${tok.source === 'voice' ? '🎙 Voice' : '🚶 Walk-in'} ${tok.consent ? '· SMS ✓' : ''}</div>
                      </td>
                      <td style="font-variant-numeric:tabular-nums;font-size:0.84rem;">${esc(maskPhone(tok.phone, ui.revealPhones))}</td>
                      <td>
                        <div style="font-size:0.84rem;font-weight:600;">${esc(tBi(ui.lang, tok.timeSlotGu, tok.timeSlotEn))}</div>
                        <div style="font-size:0.76rem;color:var(--text-soft);">${esc(tBi(ui.lang, tok.reasonGu, tok.reasonEn))}</div>
                      </td>
                      <td><span class="chip ${chipCls}">${esc(statusLabel(ui.lang, tok.status))}</span></td>
                      <td>
                        <div style="display:flex;gap:5px;flex-wrap:wrap;">
                          ${
                            tok.status === 'skipped'
                              ? `<button type="button" class="btn btn-soft btn-sm" data-restore="${tok.number}">${esc(tBi(ui.lang, 'પાછા લાવો', 'Restore'))}</button>`
                              : tok.status === 'done'
                                ? `<button type="button" class="btn btn-outline btn-sm" data-schedule-fu="${tok.number}">+${esc(tBi(ui.lang, 'ફોલો-અપ', 'Follow-up'))}</button>`
                                : `
                                  <button type="button" class="btn btn-outline btn-sm" data-done-row="${tok.number}">✓</button>
                                  <button type="button" class="btn btn-outline btn-sm" data-skip-row="${tok.number}">↷</button>
                                `
                          }
                        </div>
                      </td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="side-stack">
        <!-- Human Handoff Inbox -->
        <div class="card">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <strong>${esc(t(ui.lang, 'handoffTitle'))}</strong>
            <span class="chip ${openHandoffs.length ? 'chip-amber' : 'chip-navy'}">${openHandoffs.length}</span>
          </div>
          ${
            openHandoffs.length === 0
              ? `<div class="empty-state">${esc(tBi(ui.lang, 'હાલ કોઈ પેન્ડિંગ સહાય વિનંતી નથી.', 'All clear — no open handoff requests.'))}</div>`
              : openHandoffs
                  .map(
                    (h) => `
                      <div class="handoff-item">
                        <div style="font-weight:700;font-size:0.9rem;">${esc(h.patientName)}</div>
                        <div style="font-size:0.8rem;color:var(--text-muted);margin-top:2px;">${esc(h.reason)}</div>
                        ${h.utterance ? `<div style="font-size:0.78rem;background:#fff;padding:6px 8px;border-radius:7px;margin-top:6px;border:1px solid var(--border);">“${esc(h.utterance)}”</div>` : ''}
                        <button type="button" class="btn btn-primary btn-sm" style="margin-top:8px;" data-resolve-ho="${esc(h.id)}">${esc(tBi(ui.lang, 'સહાય પૂર્ણ', 'Mark Handled'))}</button>
                      </div>
                    `
                  )
                  .join('')
          }
        </div>

        <!-- Follow-up Reminders -->
        <div class="card">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <strong>${esc(t(ui.lang, 'followupTitle'))}</strong>
            <span class="chip">${state.followUps.length}</span>
          </div>
          ${
            state.followUps.length === 0
              ? `<div class="empty-state">${esc(tBi(ui.lang, 'કોઈ ફોલો-અપ શેડ્યૂલ નથી.', 'No follow-ups scheduled yet.'))}</div>`
              : state.followUps
                  .map(
                    (f) => `
                      <div class="followup-item">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                          <strong style="font-size:0.9rem;">${esc(f.patientName)}</strong>
                          <span class="chip ${f.status === 'rebooked' ? '' : 'chip-navy'}">${f.status === 'rebooked' ? esc(tBi(ui.lang, 'રીબુક થયું', 'Rebooked')) : esc(f.dueDate)}</span>
                        </div>
                        <div style="font-size:0.8rem;color:var(--text-muted);margin-top:2px;">${esc(tBi(ui.lang, f.reasonGu, f.reasonEn))}</div>
                        ${
                          f.status !== 'rebooked'
                            ? `<button type="button" class="btn btn-soft btn-sm" style="margin-top:8px;" data-rebook-fu="${esc(f.id)}">🎙 ${esc(tBi(ui.lang, 'વોઇસ રીબુક', 'Rebook Token'))}</button>`
                            : ''
                        }
                      </div>
                    `
                  )
                  .join('')
          }
        </div>
      </div>
    </div>
  `;
}

function runEvaluationSuite() {
  const results = EVALUATION_SUITE.map((tc) => {
    const out = parseUtterance(tc.text, { awaitingConfirm: tc.expectedIntent === 'correction' });
    let pass = out.intent === tc.expectedIntent;
    if (tc.expectName && !out.slots.name) pass = false;
    if (tc.expectDate && !out.slots.date) pass = false;
    if (tc.expectTime && !out.slots.time) pass = false;
    return {
      ...tc,
      actualIntent: out.intent,
      slots: out.slots,
      confidence: out.confidence,
      latencyMs: out.latencyMs,
      pass
    };
  });
  ui.evalResults = results;
  return results;
}

function renderLabView() {
  const results = ui.evalResults || runEvaluationSuite();
  const passed = results.filter((r) => r.pass).length;
  const avgLatency = (results.reduce((sum, r) => sum + r.latencyMs, 0) / results.length).toFixed(1);

  const safeguards = [
    ['✓', tBi(ui.lang, 'ફરજિયાત ખાતરી', 'Mandatory Read-Back'), tBi(ui.lang, 'નામ, તારીખ અને સમય બોલીને ફરી સંભળાવ્યા પછી જ ટોકન બને છે.', 'Every booking is read back and confirmed before a token is issued.')],
    ['🛡', tBi(ui.lang, 'કોઈ તબીબી સલાહ નહીં', 'No Diagnosis / Advice'), tBi(ui.lang, 'દવા કે રોગ પૂછનારને સલાહ નહીં — સીધું ડૉક્ટર ટોકન ઓફર થાય છે.', 'Refuses medication/diagnosis questions and redirects strictly to booking.')],
    ['🔒', tBi(ui.lang, 'માસ્ક કરેલા ફોન નંબર', 'Masked Phone Numbers'), tBi(ui.lang, 'રિસેપ્શન સ્ક્રીન પર ફક્ત છેલ્લા 4 અંક દેખાય છે; સંમતિ વિના SMS નહીં.', 'Staff screens mask digits by default; explicit consent required for reminders.')],
    ['🤝', tBi(ui.lang, 'માનવ સહાય (Handoff)', 'Human Escalation'), tBi(ui.lang, 'અસ્પષ્ટ અવાજ હોય કે દર્દી સ્ટાફ માંગે તો ક્યારેય અંદાજ લગાવાતો નથી.', 'Low confidence or staff requests escalate to reception instead of guessing.')]
  ];

  return `
    <div style="display:flex;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:18px;">
      <div>
        <div class="section-eyebrow">${esc(t(ui.lang, 'labEyebrow'))}</div>
        <h1 class="section-title">${esc(t(ui.lang, 'labTitle'))}</h1>
        <p class="section-desc">${esc(t(ui.lang, 'labDesc'))}</p>
      </div>
      <button type="button" class="btn btn-primary" id="btn-rerun-eval">↻ ${esc(tBi(ui.lang, 'ફરી ટેસ્ટ ચલાવો', 'Re-run Benchmark'))}</button>
    </div>

    <div class="lab-top-grid">
      <div class="kpi-card kpi-teal">
        <div class="kpi-label">${esc(tBi(ui.lang, 'ચકાસણી પાસ દર', 'Benchmark Pass Rate'))}</div>
        <div class="kpi-value">${passed}/${results.length}</div>
        <div class="kpi-sub">${Math.round((passed / results.length) * 100)}% ${esc(tBi(ui.lang, 'સફળ (Gujarati + Mixed)', 'accurate across test set'))}</div>
      </div>
      <div class="kpi-card kpi-dark">
        <div class="kpi-label">${esc(tBi(ui.lang, 'સરેરાશ NLU લેટન્સી', 'Avg Parser Latency'))}</div>
        <div class="kpi-value">${avgLatency} ms</div>
        <div class="kpi-sub">${esc(tBi(ui.lang, 'ઓન-ડિવાઇસ ઝડપી વિશ્લેષણ', 'Client-side deterministic + slot extraction'))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${esc(tBi(ui.lang, 'સલામતી ગાર્ડરેલ્સ', 'Active Safety Rules'))}</div>
        <div class="kpi-value">4 / 4</div>
        <div class="kpi-sub">${esc(tBi(ui.lang, 'ગોપનીયતા અને વિશ્વાસ માટે', 'Built into the core dialogue loop'))}</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:18px;">
      <strong style="font-size:1.05rem;color:var(--navy-900);">${esc(tBi(ui.lang, 'પ્રાઇવસી અને સલામતી ડિઝાઇન', 'Privacy & Safety by Design'))}</strong>
      <div class="safety-grid">
        ${safeguards
          .map(
            ([icon, title, desc]) => `
              <div class="safety-item">
                <span class="safety-icon" aria-hidden="true">${icon}</span>
                <div>
                  <div style="font-weight:700;color:var(--navy-900);">${esc(title)}</div>
                  <div style="font-size:0.84rem;color:var(--text-muted);margin-top:2px;">${esc(desc)}</div>
                </div>
              </div>
            `
          )
          .join('')}
      </div>
    </div>

    <div class="card" style="padding:0;overflow:hidden;">
      <div style="padding:16px 20px;border-bottom:1px solid var(--border);">
        <strong>${esc(tBi(ui.lang, 'ગુજરાતી અને કોડ-મિક્સ ટેસ્ટ સેટ (12 વાક્યો)', 'Gujarati & Code-Mixed Test Suite (12 Utterances)'))}</strong>
      </div>
      <div class="table-wrap">
        <table class="test-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Category</th>
              <th>Test Phrase</th>
              <th>Expected / Actual</th>
              <th>Extracted Slots</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            ${results
              .map((r) => {
                const slotParts = [];
                if (r.slots.name) slotParts.push(`Name: ${r.slots.name}`);
                if (r.slots.date) slotParts.push(`Date: ${r.slots.date.dateLabelEn}`);
                if (r.slots.time) slotParts.push(`Time: ${r.slots.time.timeSlotEn}`);
                if (r.slots.reason) slotParts.push(`Reason: ${r.slots.reason.reasonEn}`);
                return `
                  <tr>
                    <td>${r.id}</td>
                    <td><strong>${esc(r.category)}</strong></td>
                    <td>“${esc(r.text)}”</td>
                    <td><code>${esc(r.expectedIntent)}</code> → <code>${esc(r.actualIntent)}</code></td>
                    <td style="font-size:0.78rem;color:var(--text-muted);">${slotParts.length ? esc(slotParts.join(' · ')) : '—'}</td>
                    <td><span class="chip ${r.pass ? '' : 'chip-red'}">${r.pass ? 'PASS' : 'FAIL'} · ${r.latencyMs}ms</span></td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/* ---------- Modal Templates ---------- */
function openWhatsAppModal(tok) {
  const s = getState().settings;
  const info = getPatientsAhead(tok.number);
  const text = `BolToken · ${s.clinicNameGu} (${s.clinicNameEn})\n✅ ટોકન નંબર: #${tok.number}\n👤 નામ: ${tok.name}\n🕒 સમય: ${tok.dateLabelGu} ${tok.timeSlotGu} (${tok.dateLabelEn} ${tok.timeSlotEn})\n📌 નોંધ: ${tok.bringNoteGu}\n📊 આગળ દર્દીઓ: ${info ? info.ahead : 0}\n\nબે ટોકન બાકી હશે ત્યારે તમને રિમાઇન્ડર મળશે.`;
  const waHref = `https://wa.me/${tok.phone ? `91${tok.phone}` : ''}?text=${encodeURIComponent(text)}`;

  openModal(`
    <div class="modal-header">
      <h3>WhatsApp / SMS ${esc(tBi(ui.lang, 'સંદેશ પૂર્વદર્શન', 'Message Preview'))}</h3>
      <button type="button" class="btn btn-outline btn-sm" id="modal-close-btn">✕</button>
    </div>
    <div class="wa-preview">${esc(text)}</div>
    <p style="font-size:0.8rem;color:var(--text-soft);margin:0 0 14px;">
      ${esc(tBi(ui.lang, 'પ્રોટોટાઇપ નોંધ: અહીંથી તમે અસલી WhatsApp પર શેર પણ કરી શકો છો.', 'Prototype note: preview mirrors production WhatsApp Business Cloud API template.'))}
    </p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <a class="btn btn-primary" href="${waHref}" target="_blank" rel="noopener noreferrer">${esc(tBi(ui.lang, 'WhatsApp માં ખોલો', 'Open in WhatsApp'))}</a>
      <button type="button" class="btn btn-outline" id="btn-copy-wa">${esc(tBi(ui.lang, 'કોપી કરો', 'Copy text'))}</button>
    </div>
  `);
  document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
  document.getElementById('btn-copy-wa')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(tBi(ui.lang, 'સંદેશ કોપી થઈ ગયો!', 'Message copied!'));
    } catch {
      showToast('Copy failed', 'amber');
    }
  });
}

function openWalkinModal() {
  openModal(`
    <div class="modal-header">
      <h3>${esc(t(ui.lang, 'walkinBtn'))}</h3>
      <button type="button" class="btn btn-outline btn-sm" id="modal-close-btn">✕</button>
    </div>
    <form id="walkin-form" class="form-grid">
      <div class="form-field">
        <label>${esc(t(ui.lang, 'slotName'))} *</label>
        <input type="text" id="wi-name" required placeholder="e.g. જયેશભાઈ / Jayesh" />
      </div>
      <div class="form-field">
        <label>${esc(tBi(ui.lang, 'મોબાઇલ નંબર', 'Phone (optional)'))}</label>
        <input type="tel" id="wi-phone" maxlength="10" placeholder="98XXXXXXXX" />
      </div>
      <div class="form-field">
        <label>${esc(t(ui.lang, 'slotReason'))}</label>
        <input type="text" id="wi-reason" placeholder="સામાન્ય ચેકઅપ / Checkup" />
      </div>
      <label class="consent-row" style="margin:0;">
        <input type="checkbox" id="wi-consent" checked />
        <span>${esc(t(ui.lang, 'consentText'))}</span>
      </label>
      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="wi-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">${esc(tBi(ui.lang, 'ટોકન આપો', 'Issue Token'))}</button>
      </div>
    </form>
  `);
  document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
  document.getElementById('wi-cancel')?.addEventListener('click', closeModal);
  document.getElementById('walkin-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('wi-name').value.trim();
    const phone = document.getElementById('wi-phone').value.trim();
    const reason = document.getElementById('wi-reason').value.trim() || 'સામાન્ય તપાસ';
    const consent = document.getElementById('wi-consent').checked;
    const tok = createToken({
      name,
      phone,
      consent,
      dateISO: getTodayISO(0),
      dateLabelGu: 'આજે',
      dateLabelEn: 'Today',
      timeSlotGu: 'વૉક-ઇન',
      timeSlotEn: 'Walk-in',
      reasonGu: reason,
      reasonEn: reason,
      source: 'walk-in'
    });
    closeModal();
    showToast(tBi(ui.lang, `વૉક-ઇન ટોકન #${tok.number} અપાયું.`, `Walk-in Token #${tok.number} issued.`));
  });
}

function openSettingsModal() {
  const s = getState().settings;
  openModal(`
    <div class="modal-header">
      <h3>${esc(tBi(ui.lang, 'ક્લિનિક સેટિંગ્સ', 'Clinic Settings'))}</h3>
      <button type="button" class="btn btn-outline btn-sm" id="modal-close-btn">✕</button>
    </div>
    <form id="settings-form" class="form-grid">
      <div class="form-field">
        <label>Clinic Name (Gujarati)</label>
        <input type="text" id="set-clinic-gu" value="${esc(s.clinicNameGu)}" required />
      </div>
      <div class="form-field">
        <label>Clinic Name (English)</label>
        <input type="text" id="set-clinic-en" value="${esc(s.clinicNameEn)}" required />
      </div>
      <div class="form-field">
        <label>Doctor Name (Gujarati)</label>
        <input type="text" id="set-doc-gu" value="${esc(s.doctorNameGu)}" required />
      </div>
      <div class="form-field">
        <label>Doctor Name (English)</label>
        <input type="text" id="set-doc-en" value="${esc(s.doctorNameEn)}" required />
      </div>
      <div class="form-field">
        <label>Average Minutes per Patient</label>
        <input type="number" id="set-mins" min="2" max="45" value="${esc(s.avgMinutesPerPatient)}" required />
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="set-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">${esc(tBi(ui.lang, 'સાચવો', 'Save'))}</button>
      </div>
    </form>
  `);
  document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
  document.getElementById('set-cancel')?.addEventListener('click', closeModal);
  document.getElementById('settings-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    updateSettings({
      clinicNameGu: document.getElementById('set-clinic-gu').value.trim(),
      clinicNameEn: document.getElementById('set-clinic-en').value.trim(),
      doctorNameGu: document.getElementById('set-doc-gu').value.trim(),
      doctorNameEn: document.getElementById('set-doc-en').value.trim(),
      avgMinutesPerPatient: Number(document.getElementById('set-mins').value) || 8
    });
    closeModal();
    showToast(tBi(ui.lang, 'સેટિંગ્સ સાચવાઈ ગઈ.', 'Clinic settings updated.'));
  });
}

function openEditSlotsModal() {
  const d = ui.dialogue.draft;
  openModal(`
    <div class="modal-header">
      <h3>${esc(t(ui.lang, 'editBtn'))}</h3>
      <button type="button" class="btn btn-outline btn-sm" id="modal-close-btn">✕</button>
    </div>
    <form id="edit-slots-form" class="form-grid">
      <div class="form-field">
        <label>${esc(t(ui.lang, 'slotName'))}</label>
        <input type="text" id="es-name" value="${esc(d.name)}" required />
      </div>
      <div class="form-field">
        <label>${esc(t(ui.lang, 'slotDate'))}</label>
        <select id="es-date">
          <option value="today" ${d.dateLabelEn === 'Today' ? 'selected' : ''}>આજે · Today</option>
          <option value="tomorrow" ${d.dateLabelEn === 'Tomorrow' || !d.dateLabelEn ? 'selected' : ''}>કાલે · Tomorrow</option>
          <option value="after" ${d.dateLabelEn === 'Day after tomorrow' ? 'selected' : ''}>પરમદિવસે · Day after tomorrow</option>
        </select>
      </div>
      <div class="form-field">
        <label>${esc(t(ui.lang, 'slotTime'))}</label>
        <select id="es-time">
          <option value="morning" ${d.timeSlotEn?.includes('AM') ? 'selected' : ''}>સવારે ૧૦:૦૦ · 10:00 AM</option>
          <option value="afternoon" ${d.timeSlotEn === '1:00 PM' ? 'selected' : ''}>બપોરે ૧:૦૦ · 1:00 PM</option>
          <option value="evening" ${d.timeSlotEn === '6:00 PM' ? 'selected' : ''}>સાંજે ૬:૦૦ · 6:00 PM</option>
        </select>
      </div>
      <div class="form-field">
        <label>${esc(t(ui.lang, 'slotReason'))}</label>
        <input type="text" id="es-reason" value="${esc(d.reasonGu || '')}" placeholder="તાવ / ચેકઅપ / રિપોર્ટ" />
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="es-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">${esc(tBi(ui.lang, 'અપડેટ કરો', 'Update & Read Back'))}</button>
      </div>
    </form>
  `);
  document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
  document.getElementById('es-cancel')?.addEventListener('click', closeModal);
  document.getElementById('edit-slots-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    d.name = document.getElementById('es-name').value.trim();
    const dateVal = document.getElementById('es-date').value;
    if (dateVal === 'today') { d.dateISO = getTodayISO(0); d.dateLabelGu = 'આજે'; d.dateLabelEn = 'Today'; }
    else if (dateVal === 'after') { d.dateISO = getTodayISO(2); d.dateLabelGu = 'પરમદિવસે'; d.dateLabelEn = 'Day after tomorrow'; }
    else { d.dateISO = getTodayISO(1); d.dateLabelGu = 'કાલે'; d.dateLabelEn = 'Tomorrow'; }
    const timeVal = document.getElementById('es-time').value;
    if (timeVal === 'morning') { d.timeSlotGu = 'સવારે ૧૦:૦૦'; d.timeSlotEn = '10:00 AM'; }
    else if (timeVal === 'afternoon') { d.timeSlotGu = 'બપોરે ૧:૦૦'; d.timeSlotEn = '1:00 PM'; }
    else { d.timeSlotGu = 'સાંજે ૬:૦૦'; d.timeSlotEn = '6:00 PM'; }
    const r = document.getElementById('es-reason').value.trim();
    if (r) { d.reasonGu = r; d.reasonEn = r; }
    closeModal();
    const rb = buildReadback(d);
    pushBotMessage(rb.gu, rb.en);
    render();
  });
}

/* ---------- Main Render & Event Wiring ---------- */
function render() {
  syncChrome();
  const main = document.getElementById('main-content');
  if (!main) return;

  if (ui.view === 'patient') main.innerHTML = renderPatientView();
  else if (ui.view === 'queue') main.innerHTML = renderQueueView();
  else if (ui.view === 'reception') main.innerHTML = renderReceptionView();
  else if (ui.view === 'lab') main.innerHTML = renderLabView();

  bindViewEvents();
}

function switchView(view) {
  ui.view = view;
  window.location.hash = view;
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function bindViewEvents() {
  // Patient View
  document.getElementById('mic-btn')?.addEventListener('click', toggleMic);
  document.getElementById('text-utterance-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('text-utterance-input');
    const val = input.value.trim();
    if (!val) return;
    input.value = '';
    handleUserUtterance(val);
  });
  document.querySelectorAll('[data-sample]').forEach((btn) => {
    btn.addEventListener('click', () => handleUserUtterance(btn.getAttribute('data-sample')));
  });
  document.getElementById('btn-direct-handoff')?.addEventListener('click', () => {
    handleUserUtterance('મારે રિસેપ્શનિસ્ટ સાથે વાત કરવી છે.');
  });
  document.getElementById('btn-reset-chat')?.addEventListener('click', resetDialogue);
  document.querySelectorAll('[data-speak-gu]').forEach((btn) => {
    btn.addEventListener('click', () => {
      speakIfEnabled(btn.getAttribute('data-speak-gu'), btn.getAttribute('data-speak-en'));
    });
  });

  // Mandatory Confirmation Card
  document.getElementById('confirm-phone-input')?.addEventListener('input', (e) => {
    ui.dialogue.draft.phone = e.target.value.replace(/\D/g, '').slice(0, 10);
  });
  document.getElementById('confirm-consent-cb')?.addEventListener('change', (e) => {
    ui.dialogue.draft.consent = e.target.checked;
  });
  document.getElementById('btn-confirm-token')?.addEventListener('click', finalizeTokenFromDraft);
  document.getElementById('btn-edit-slots')?.addEventListener('click', openEditSlotsModal);
  document.getElementById('btn-cancel-confirm')?.addEventListener('click', resetDialogue);

  // Confirmed Token Card
  document.getElementById('btn-play-token')?.addEventListener('click', () => {
    const tok = ui.dialogue.confirmedToken;
    if (!tok) return;
    speakIfEnabled(
      `${tok.name}, તમારો ટોકન નંબર ${tok.number} છે. ${tok.dateLabelGu} ${tok.timeSlotGu}. ${tok.bringNoteGu}.`,
      `${tok.name}, your Token number is ${tok.number}. ${tok.dateLabelEn} at ${tok.timeSlotEn}. ${tok.bringNoteEn}.`
    );
  });
  document.getElementById('btn-wa-preview')?.addEventListener('click', () => {
    if (ui.dialogue.confirmedToken) openWhatsAppModal(ui.dialogue.confirmedToken);
  });
  document.getElementById('btn-track-live')?.addEventListener('click', () => switchView('queue'));
  document.getElementById('btn-print-token')?.addEventListener('click', () => window.print());

  // Queue View
  document.getElementById('queue-check-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const num = Number(document.getElementById('queue-token-input').value);
    if (!num) return;
    ui.trackedTokenNumber = num;
    render();
  });
  document.getElementById('btn-speak-queue')?.addEventListener('click', () => {
    const target = ui.trackedTokenNumber || getState().latestPatientToken;
    const info = target ? getPatientsAhead(target) : null;
    if (!info) {
      speakIfEnabled('કૃપા કરીને તમારો ટોકન નંબર દાખલ કરો.', 'Please enter your token number first.');
      return;
    }
    if (info.state === 'serving') {
      speakIfEnabled(`ટોકન નંબર ${info.token.number}, હાલ તમારો જ વારો ચાલુ છે.`, `Token ${info.token.number}, it is your turn right now.`);
    } else {
      speakIfEnabled(
        `તમારા ટોકન ${info.token.number} પહેલાં ${info.ahead} દર્દીઓ છે. અંદાજે ${info.estWait} મિનિટ લાગશે.`,
        `Your token ${info.token.number} has ${info.ahead} patients ahead. Estimated wait is ${info.estWait} minutes.`
      );
    }
  });
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.getAttribute('data-goto')));
  });

  // Reception View
  document.getElementById('btn-toggle-phones')?.addEventListener('click', () => {
    ui.revealPhones = !ui.revealPhones;
    render();
  });
  document.getElementById('btn-open-settings')?.addEventListener('click', openSettingsModal);
  document.getElementById('btn-open-walkin')?.addEventListener('click', openWalkinModal);
  document.getElementById('btn-reset-demo')?.addEventListener('click', () => {
    resetDemoState();
    ui.alertBanner = null;
    showToast(tBi(ui.lang, 'ડેમો કતાર રીસેટ થઈ ગઈ.', 'Demo queue reset to defaults.'));
  });
  document.getElementById('btn-rec-next')?.addEventListener('click', () => {
    const res = advanceNextToken();
    if (res.nowServing) {
      showToast(tBi(ui.lang, `હાલ ચાલુ: ટોકન #${res.nowServing.number} (${res.nowServing.name})`, `Now serving Token #${res.nowServing.number} (${res.nowServing.name})`));
      speakIfEnabled(`ટોકન નંબર ${res.nowServing.number}, ${res.nowServing.name}, કૃપા કરીને અંદર આવો.`, `Token ${res.nowServing.number}, ${res.nowServing.name}, please come in.`);
    } else {
      showToast(tBi(ui.lang, 'કતારમાં હવે કોઈ દર્દી નથી.', 'Queue is now empty.'), 'amber');
    }
  });
  document.getElementById('btn-rec-skip')?.addEventListener('click', () => {
    const res = skipCurrentOrToken();
    if (res?.skipped) showToast(tBi(ui.lang, `ટોકન #${res.skipped.number} છોડી દીધું.`, `Skipped Token #${res.skipped.number}.`), 'amber');
  });
  document.getElementById('btn-rec-done')?.addEventListener('click', () => {
    const res = markTokenDone();
    if (res?.done) showToast(tBi(ui.lang, `ટોકન #${res.done.number} પૂર્ણ થયું.`, `Marked Token #${res.done.number} done.`));
  });
  document.getElementById('btn-rec-call')?.addEventListener('click', () => {
    const serving = getServingToken();
    if (!serving) return;
    playChime('alert');
    speakIfEnabled(`ટોકન નંબર ${serving.number}, ${serving.name}, કૃપા કરીને ડૉક્ટરના રૂમમાં આવો.`, `Token number ${serving.number}, ${serving.name}, please proceed to the doctor’s room.`);
    showToast(tBi(ui.lang, `ટોકન #${serving.number} ફરી બોલાવાયું.`, `Called Token #${serving.number} again.`));
  });
  document.querySelectorAll('[data-restore]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tok = bringBackSkipped(btn.getAttribute('data-restore'));
      if (tok) showToast(tBi(ui.lang, `ટોકન #${tok.number} ફરી કતારમાં ઉમેરાયું.`, `Token #${tok.number} restored to queue.`));
    });
  });
  document.querySelectorAll('[data-done-row]').forEach((btn) => {
    btn.addEventListener('click', () => markTokenDone(btn.getAttribute('data-done-row')));
  });
  document.querySelectorAll('[data-skip-row]').forEach((btn) => {
    btn.addEventListener('click', () => skipCurrentOrToken(btn.getAttribute('data-skip-row')));
  });
  document.querySelectorAll('[data-schedule-fu]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const num = Number(btn.getAttribute('data-schedule-fu'));
      const tok = getState().tokens.find((x) => x.number === num);
      if (!tok) return;
      addFollowUp({
        patientName: tok.name,
        phone: tok.phone,
        reasonGu: `${tok.reasonGu} (ફોલો-અપ)`,
        reasonEn: `${tok.reasonEn} (Follow-up)`,
        dueDate: getTodayISO(7)
      });
      showToast(tBi(ui.lang, `${tok.name} માટે 7 દિવસ પછીનો ફોલો-અપ ઉમેરાયો.`, `Follow-up scheduled in 7 days for ${tok.name}.`));
    });
  });
  document.querySelectorAll('[data-resolve-ho]').forEach((btn) => {
    btn.addEventListener('click', () => {
      resolveHandoff(btn.getAttribute('data-resolve-ho'));
      showToast(tBi(ui.lang, 'સહાય વિનંતી પૂર્ણ થઈ.', 'Handoff marked resolved.'));
    });
  });
  document.querySelectorAll('[data-rebook-fu]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-rebook-fu');
      const item = getState().followUps.find((f) => f.id === id);
      if (!item) return;
      const tok = createToken({
        name: item.patientName,
        phone: item.phone,
        consent: true,
        dateISO: getTodayISO(0),
        dateLabelGu: 'આજે',
        dateLabelEn: 'Today',
        timeSlotGu: 'સવારે ૧૦:૩૦',
        timeSlotEn: '10:30 AM',
        reasonGu: item.reasonGu,
        reasonEn: item.reasonEn,
        source: 'voice'
      });
      markFollowUpBooked(id);
      playChime('confirm');
      showToast(tBi(ui.lang, `${item.patientName} માટે ફોલો-અપ ટોકન #${tok.number} બુક થયું.`, `Follow-up Token #${tok.number} booked for ${item.patientName}.`));
    });
  });

  // Lab View
  document.getElementById('btn-rerun-eval')?.addEventListener('click', () => {
    runEvaluationSuite();
    render();
    showToast(tBi(ui.lang, 'બધા 12 ટેસ્ટ ફરી ચલાવાયા!', 'Re-ran all 12 evaluation test cases!'));
  });
}

/* ---------- Subscribe to Live State & Cross-Tab Alerts ---------- */
subscribe((nextState) => {
  if (nextState.lastEvent && nextState.lastEvent.ts !== ui.lastSeenEventTs) {
    ui.lastSeenEventTs = nextState.lastEvent.ts;
    const triggered = nextState.lastEvent.triggered || [];
    if (triggered.length > 0) {
      const latest = triggered[0];
      ui.alertBanner = tBi(ui.lang, latest.messageGu, latest.messageEn);
      playChime('alert');
      showToast(ui.alertBanner, 'amber');
    }
  }
  if (ui.dialogue.confirmedToken) {
    const fresh = nextState.tokens.find((x) => x.number === ui.dialogue.confirmedToken.number);
    if (fresh) ui.dialogue.confirmedToken = fresh;
  }
  render();
});

/* ---------- Bootstrap ---------- */
function init() {
  const hash = window.location.hash.replace('#', '');
  if (['patient', 'queue', 'reception', 'lab'].includes(hash)) {
    ui.view = hash;
  }

  document.querySelectorAll('.nav-tab, .mobile-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.getAttribute('data-view')));
  });
  document.getElementById('brand-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    switchView('patient');
  });
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.lang = btn.getAttribute('data-lang');
      render();
    });
  });
  document.getElementById('tts-toggle')?.addEventListener('click', () => {
    ui.ttsEnabled = !ui.ttsEnabled;
    if (!ui.ttsEnabled) stopSpeaking();
    syncChrome();
    showToast(ui.ttsEnabled ? tBi(ui.lang, 'અવાજ ચાલુ કર્યો.', 'Voice reply ON.') : tBi(ui.lang, 'અવાજ બંધ કર્યો.', 'Voice reply muted.'));
  });

  document.getElementById('live-alert-action')?.addEventListener('click', () => {
    ui.alertBanner = null;
    switchView('queue');
  });
  document.getElementById('live-alert-close')?.addEventListener('click', () => {
    ui.alertBanner = null;
    syncChrome();
  });

  document.getElementById('modal-root')?.addEventListener('click', (e) => {
    if (e.target.id === 'modal-root') closeModal();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  // Register offline PWA service worker when served over http/https
  if ('serviceWorker' in navigator && /^https?:/.test(window.location.protocol)) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  render();
}

init();
