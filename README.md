# BolToken — Gujarati Voice-First Clinic Booking PWA

**બોલો. ખાતરી કરો. ટોકન મેળવો.** · *Speak. Confirm. Get your token.*

Created for **EY Techathon 7.0 — AI for Every Citizen** by **Hardev Gurjar (હરદેવ ગુર્જર)**.

## What's Inside
1. **Patient Voice Booking (`દર્દી`)**
   - Gujarati & Gujarati-English code-mixed speech recognition (`Web Speech API`, `gu-IN`) + typed/one-tap sample phrases for instant demos without a mic.
   - Strict slot-filling (`Name`, `Date`, `Time`, `Visit Reason`, optional `Phone` with explicit reminder consent).
   - **Mandatory read-back & confirmation** before any token is issued (plus natural mid-conversation corrections!).
   - Respectful spoken replies (`SpeechSynthesis`) so tokens survive a dead screen / low literacy.
   - Built-in **Safety Guardrails**: refuses medical advice/diagnosis, asks again on unclear input, and escalates to human reception staff on request or low confidence.
   - Confirmed Token card with WhatsApp/SMS preview & reminder simulation.
2. **Live Queue Status (`ટોકન સ્થિતિ`)**
   - Answers *"મારો વારો ક્યારે આવશે?"* in plain Gujarati & English with patients ahead, estimated wait, and a clear *"Leave home now"* cue when ≤ 2 tokens away.
   - Live cross-tab sync via `localStorage` + `BroadcastChannel`.
3. **Reception Queue Dashboard (`રિસેપ્શન`)**
   - Mirrors a simple paper-token workflow: **Next**, **Skip**, **Mark Done**, **Call Again**, and **Walk-in Token**.
   - Privacy-by-design masked phone numbers (`•••••• 4210`) with optional reveal toggle.
   - Human Handoff inbox & Follow-up reminder manager with one-click voice/WhatsApp rebooking.
4. **Safety & Evaluation Lab (`ટેસ્ટ અને સલામતી`)**
   - Honest benchmark suite testing Gujarati, code-mixed, correction, unclear-speech, medical-safety refusal, and handoff phrases live against the NLU engine.

## Local Preview
No build step or Node.js required. Serve with Python:
```bash
python -m http.server 8080
```
Then open `http://localhost:8080`.

## Free Deployment Options
### Option A — Firebase Hosting (free `*.web.app` / `*.firebaseapp.com` domain)
1. Copy `.firebaserc.example` to `.firebaserc` and put your Firebase project ID.
2. Run:
   ```bash
   npx firebase-tools login
   npx firebase-tools deploy --only hosting
   ```
### Option B — GitHub Pages (free `*.github.io` domain)
Push this repository to GitHub (`main` branch) and enable **Settings → Pages → Source: GitHub Actions**. The included workflow in `.github/workflows/deploy-pages.yml` deploys automatically.

## Note on Prototype vs Production
This MVP runs completely client-side with `localStorage` + `BroadcastChannel` for instant demos and offline PWA reliability. For multi-clinic production scale, connect a Gujarati-tuned cloud STT/LLM/TTS pipeline, Firestore real-time database, and official WhatsApp Business Cloud API / SMS gateway.
