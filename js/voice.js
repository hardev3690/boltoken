let recognition = null;
let audioCtx = null;

export function isSTTSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function isTTSSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/**
 * Play a gentle confirmation or alert chime without external audio files.
 */
export function playChime(type = 'soft') {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) audioCtx = new AudioContextClass();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (type === 'confirm') {
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.setValueAtTime(659.25, now + 0.09); // E5
      osc.frequency.setValueAtTime(783.99, now + 0.18); // G5
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      osc.start(now);
      osc.stop(now + 0.42);
    } else if (type === 'alert') {
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(880, now + 0.12);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.start(now);
      osc.stop(now + 0.36);
    } else {
      osc.frequency.setValueAtTime(480, now);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.18);
    }
  } catch {
    // ignore autoplay restriction
  }
}

export function startListening({ lang = 'gu-IN', onResult, onInterim, onEnd, onError }) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    if (onError) onError('not-supported');
    return false;
  }

  stopListening();
  try {
    recognition = new SpeechRec();
    recognition.lang = lang;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    let finalTranscript = '';

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += chunk;
        } else {
          interim += chunk;
        }
      }
      if (interim && onInterim) onInterim(interim);
      if (finalTranscript && onResult) onResult(finalTranscript.trim());
    };

    recognition.onerror = (event) => {
      if (onError) onError(event.error || 'unknown');
    };

    recognition.onend = () => {
      recognition = null;
      if (onEnd) onEnd();
    };

    recognition.start();
    return true;
  } catch (err) {
    if (onError) onError(err.message || 'start-failed');
    return false;
  }
}

export function stopListening() {
  if (recognition) {
    try {
      recognition.abort();
    } catch {
      // ignore
    }
    recognition = null;
  }
}

export function speakText(text, { lang = 'gu-IN', enabled = true, onStart, onEnd } = {}) {
  if (!enabled || !isTTSSupported() || !text) {
    if (onEnd) onEnd();
    return false;
  }

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const targetPrefix = lang.split('-')[0];
    const preferred =
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(targetPrefix)) ||
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('hi')) ||
      voices.find((v) => v.lang && v.lang.toLowerCase().includes('in')) ||
      null;

    if (preferred) {
      utter.voice = preferred;
      utter.lang = preferred.lang;
    } else {
      utter.lang = lang;
    }
    utter.rate = 0.94; // slightly slower, clearer for elderly patients
    utter.pitch = 1.0;

    if (onStart) utter.onstart = onStart;
    if (onEnd) {
      utter.onend = onEnd;
      utter.onerror = onEnd;
    }

    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    if (onEnd) onEnd();
    return false;
  }
}

export function stopSpeaking() {
  if (isTTSSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}
