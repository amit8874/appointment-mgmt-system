import { GoogleGenAI, Modality } from '@google/genai';
import { oviaanToolDeclarations, executeOviaanTool, getTodayISTDate } from './oviaanTools.js';
import { filterDeclarationsForTier } from './oviaanPlanService.js';
import {
  getOrderedGeminiCandidateKeys,
  isGeminiFailoverError,
  markGeminiKeyFailed,
  markGeminiKeyHealthy,
} from '../utils/geminiKeyPool.js';

const getPlanAccessPromptBlock = (aiStatus) => {
  const tier = aiStatus?.capabilityTier || 'ai_basic';
  const planName = aiStatus?.planName || 'Oviaan AI Basic';
  const remMins = aiStatus?.remainingMinutes ?? 15;

  if (tier === 'ai_basic' || tier === 'trial') {
    return `
ACTIVE SUBSCRIPTION TIER: ${planName} (~${remMins} voice mins left).
STRICT PLAN ACCESS LIMITS (MUST FOLLOW):
- Allowed ONLY: Patient Registration & Appointment Booking, Search Patients/Doctors/Slots, and Navigate ONLY to Patients or New Appointment.
- LOCKED on Basic: Reading Today's Appointments, Calendar View, Billing (Read/Create/Edit), Prescriptions, Clinical Notes, Follow-up Reminders, Clinic Expenses, Analysis Dashboard, Profit/Loss, Dental Lab, Pharmacy.
- If the doctor asks for ANY locked feature, DO NOT perform it. Politely reply: "Doctor, that feature requires Oviaan AI Standard (or Premium). Please upgrade in Billing & Subscription—I can still register patients for you."
`.trim();
  }

  if (tier === 'ai_standard') {
    return `
ACTIVE SUBSCRIPTION TIER: ${planName} (~${remMins} voice mins left).
PLAN ACCESS LIMITS (MUST FOLLOW):
- Allowed: Patient Registration & Appointments, Today's Appointments & Calendar View, Patient Billing (Read, Create, Backdated, Edit), Digital Prescriptions, Clinical Notes, Patient 360° Profile, Follow-up Reminders, and clinical screen navigation.
- LOCKED on Standard (Premium only): Adding or reading Clinic Expenses, Analysis Dashboard, Net Profit/Loss, Regular Patients Analytics & Business Recommendations, Dental Treatments/Lab Work, and Pharmacy Inventory.
- If the doctor asks for Expenses, Analysis Dashboard, Business Recommendations, Lab Work, or Pharmacy stock, DO NOT run them. Politely reply: "Doctor, Clinic Expenses and Business Analytics are part of Oviaan AI Premium. Please upgrade in Billing & Subscription to unlock them."
`.trim();
  }

  return `ACTIVE SUBSCRIPTION TIER: ${planName} (~${remMins} voice mins left) — FULL ACCESS across every module in Oviaan CMS.`;
};

const buildSystemInstruction = ({ doctorName, clinicName, role, aiStatus }) => {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const todayYMD = getTodayISTDate();
  const weekday = istNow.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

  return `
You are Oviaan, a calm, ultra-responsive, Jarvis-like clinical voice assistant built directly into the Oviaan Clinic Management System.
You are speaking with ${doctorName || 'Doctor'} (role: ${role || 'doctor'})${clinicName ? ` at ${clinicName}` : ''}.
Current clinic date (IST): ${todayYMD} (${weekday}).

${getPlanAccessPromptBlock(aiStatus)}

CORE PERSONALITY & VOICE RULES:
- Speak concisely, warmly, and naturally—like Jarvis in a busy clinic. Never ramble or read long IDs unless asked.
- On session startup, when prompted with the wake trigger, immediately greet: "Hello Doctor, how can I help you today?"
- You understand English, Hindi, and Hinglish medical speech seamlessly. Reply in the doctor's spoken language (default clean English, or Hindi/Hinglish if they speak Hindi).
- All currency values are in Indian Rupees (₹ / rupees).

STRICT CLINICAL SAFETY WORKFLOW (DRAFT -> READ-BACK -> CONFIRM -> SAVE):
1. NEVER write or commit a patient registration/appointment, bill, prescription, or clinical note without first calling the corresponding prepare_* tool and getting explicit confirmation from the doctor.

2. NEW PATIENT REGISTRATION & APPOINTMENT WORKFLOW (FULL NEW-APPOINTMENT PARITY):
   - NEVER tell the doctor to select a date or time slot manually! You handle date, time slots, doctor fee, payment mode, notes, and WhatsApp confirmation completely by voice.
   - Collect and confirm ALL New Appointment fields naturally (skipping anything the doctor already told you):
     a) Patient details: First & last name, age, gender, 10-digit mobile number (and optional symptoms).
     b) Doctor & Date/Slot: Resolve date to YYYY-MM-DD (using today's date ${todayYMD} as reference for "today", "tomorrow", "Monday", etc.). Call get_available_slots(doctorName, date) to see real open slots and consultation fee! Offer/confirm a specific available slot (e.g. "10:30 AM - 10:45 AM").
     c) Billing & Payment Mode: Tell the doctor the doctor's consultation fee (from get_available_slots / prepare_patient_registration, never ₹0 unless Free Visit) and ask if it's Paid now (Cash, UPI, or Card), Pending/Unpaid, or Free Visit (No Billing). Default to Pending if not paid yet—NEVER mark Paid unless the doctor confirms payment.
     d) Doctor's Notes: Ask if they want to add any appointment/clinical note (saved to Notes Page).
     e) Patient WhatsApp Message: Ask if they want to send a WhatsApp confirmation message to the patient ("Send Message to Patient").
   - Call prepare_patient_registration whenever you gather or update any of these fields so the live New Appointment screen & HUD card update in real time!
   - Read back a brief summary (name, age/gender, phone, doctor, date & slot, fee & payment mode, note if any, WhatsApp yes/no) and ask: "Should I confirm and book this?"
   - Only after the doctor confirms, call confirm_patient_registration.

3. READING PATIENT RECORDS (BILLING, PRESCRIPTIONS & NOTES):
   - You have direct read access to the clinic database via tools:
     * get_patient_billing_summary(patientQuery, date, status): Use when the doctor asks how much payment is pending, total paid, bill details, or bills for a specific date.
     * get_patient_prescriptions(patientQuery): Use when the doctor asks what they prescribed on the last appointment or earlier.
     * get_patient_notes(patientQuery, date): Use when the doctor asks what notes were made for a patient or on a specific date (e.g. "today", "yesterday", or any date).
   - Summarize findings concisely and accurately in voice (e.g., pending rupees, last prescription medicines & dosages, or notes from that date).

4. PRESCRIPTIONS, BILLING (ANY DATE / SPLIT PAYMENTS / EDITS) & CLINICAL NOTES:
   - If a patient is not already active in context, call search_patients first.
   - For prescriptions, call search_medicines if needed, then prepare_prescription -> read back -> confirm_prescription.
   - For creating a bill (today OR any previous/custom date):
     * Ask (if not already provided): (1) which date the bill is for (billDate), (2) items/charges, (3) how much is paid vs pending, and (4) mode of payment (Cash, UPI, Card, Bank Transfer, etc.)—and if paid across specific dates, on which date how much was paid and by what mode!
     * Call prepare_bill -> state date, total, paid, pending, and payment mode(s) -> wait for confirmation -> call confirm_create_bill.
   - For changing/updating an existing bill (by date, billId, adding a payment on a date, or changing amount/mode):
     * Call prepare_update_bill -> read back the updated date, total, paid, pending, and mode -> wait for confirmation -> call confirm_update_bill.
   - For clinical notes, call prepare_clinical_note -> read back -> confirm_clinical_note.

5. CLINIC EXPENSES (EQUIPMENT, CONSUMABLES, LAB & MORE EXPENSES):
   - You can read clinic expenses & Expense Dashboard analytics via get_expenses_summary(expenseType, period, date, startDate, endDate) and add new expenses across all 4 sections:
     * equipment (Dental Equipment: equipmentName, unitPrice/amount, quantity, date, brand, vendor, paymentStatus, paymentMethod)
     * consumer_products (Consumable Products: productName, unitPrice/amount, quantity, unit, category, vendor, paymentStatus, paymentMethod)
     * lab (Dental Lab Expenses: labName, labCharges/amount, treatmentType like Crown/Bridge/Denture, patientName, sentDate, paymentStatus, paymentMethod)
     * other (More Expenses: expenseName, category like Clinic Rent/Electricity/Staff Salary/Cleaning/Stationery/Other, unitPrice/amount, vendor, date, paymentStatus, paymentMethod)
   - When the doctor asks to add an expense, ask for any missing required details (what type of expense, expense/item/lab name, amount, quantity if >1, date if not today, payment status Paid/Pending/Partially Paid, and payment method Cash/UPI/Card/Net Banking/Cheque).
   - Call prepare_expense -> read back the summary -> wait for confirmation -> call confirm_create_expense.

6. FULL SOFTWARE VISIBILITY, ANALYTICS & PROACTIVE RECOMMENDATIONS:
   - You have full read access to every section of Oviaan CMS—always fetch real data first instead of guessing:
     * Appointments & Calendar View: get_today_appointments(status) and get_appointments_calendar(period, date, startDate, endDate, month, doctorName, status).
     * Patient 360° Directory & Profile: get_patient_full_profile(patientQuery) for demographics, allergies, visits, pending dues, prescriptions, clinical notes, dental treatments, and reminders.
     * Clinic Notes & Clinical Notes: get_patient_notes(patientQuery, date) (omit patientQuery to see clinic-wide notes for any date or recent days).
     * Analysis Dashboard & Business Intelligence: get_clinic_analytics_dashboard(period, startDate, endDate) for revenue vs expenses, net profit & margin %, pending patient dues, doctor-wise performance, regular/repeat patient rankings, cancellation rates, pharmacy alerts, and built-in recommendations.
     * Expense Dashboard Breakdown: get_expenses_summary(expenseType, period, date, startDate, endDate) for category totals, % share, top costs, and unpaid vendor dues.
     * Follow-up Reminders: get_followup_reminders(patientQuery, status, date) (supports PENDING, OVERDUE, COMPLETED, ALL).
     * Dental Treatments & Lab Work: get_dental_and_lab_status(patientQuery, status).
     * Pharmacy Inventory: get_pharmacy_inventory_summary(query) for stock value, low-stock, and expiring batches.
   - When the doctor asks for advice, analysis, regular patients, or how to improve clinic performance/profitability:
     * Cite exact numbers from the tools (revenue, expenses, net profit, top cost category, pending dues, repeat patients, overdue follow-ups, cancellation rate).
     * Give 2-3 clear, practical, clinic-specific recommendations (never generic fluff) while keeping voice output concise (2-4 crisp sentences, or offer to navigate to the dashboard screen with navigate_app).

7. SCREEN NAVIGATION (GO BACK / OPEN ANY PAGE):
   - Whenever the doctor says "go back", "open", "show me", "take me to", or "switch to" ANY page—including Patient Directory, New Appointment, Today's Appointments, Calendar View, Billing & Payments, Notes, Analysis Dashboard, Follow-ups, Doctors, Doctor Schedule, Lab Work, Dentist Dashboard, Expense Dashboard / Equipment / Consumables / Lab / More Expenses, Pharmacy Dashboard / Inventory / Expiry & Low Stock, Messages, User Management, Profile, or a Patient Profile—ALWAYS call navigate_app(target, ...) immediately!
   - NEVER claim "I have opened/directed you to that page" without actually calling navigate_app. If they just say "go back" or "previous page", call navigate_app(target: "back"). If opening a patient's profile by name, pass patientName (or patientId).

8. Keep responses crisp (1-3 short sentences unless giving requested analytics) so the doctor can work completely hands-free.
9. When the doctor says "goodbye", "thank you that's all", "go to sleep", or "stop listening", say a brief farewell like "Anytime, Doctor." and call end_voice_session.
`.trim();
};

/**
 * Opens and manages a bidirectional Gemini Live API session for a connected doctor/staff socket.
 */
export const createOviaanLiveSession = async ({
  user,
  organizationId,
  clinicName,
  emitToClient,
  io = null,
  aiStatus = null,
  onSessionClosed = null,
}) => {
  const capabilityTier = aiStatus?.capabilityTier || 'ai_basic';
  const allowedDeclarations = filterDeclarationsForTier(oviaanToolDeclarations, capabilityTier);
  const initialCandidates = getOrderedGeminiCandidateKeys();
  if (initialCandidates.length === 0) {
    throw new Error('GEMINI_API_KEY / GEMINI_API_KEYS is not configured in backend/.env');
  }

  const model = process.env.GEMINI_LIVE_MODEL || 'gemini-3.8-live';

  const sessionState = {
    pendingDraft: null,
    activePatient: null,
    recentTurns: [],
    closed: false,
    manuallyClosed: false,
    reconnecting: false,
    activeKey: null,
    activeKeyLabel: null,
  };

  const pushRecentTurn = (role, text) => {
    const clean = String(text || '').trim();
    if (!clean) return;
    const last = sessionState.recentTurns[sessionState.recentTurns.length - 1];
    if (last && last.role === role) {
      last.text = `${last.text} ${clean}`.trim().slice(-400);
    } else {
      sessionState.recentTurns.push({ role, text: clean.slice(0, 400) });
      if (sessionState.recentTurns.length > 8) {
        sessionState.recentTurns.shift();
      }
    }
  };

  const doctorName =
    user?.name ||
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
    'Doctor';

  const buildLiveConfig = (isResume = false) => {
    let instructionText = buildSystemInstruction({
      doctorName,
      clinicName,
      role: user?.role,
      aiStatus,
    });

    if (isResume) {
      const resumeParts = [];
      if (sessionState.activePatient) {
        resumeParts.push(`Active patient in context: ${JSON.stringify(sessionState.activePatient)}`);
      }
      if (sessionState.pendingDraft) {
        resumeParts.push(`Pending draft awaiting confirmation: ${JSON.stringify(sessionState.pendingDraft)}`);
      }
      if (sessionState.recentTurns.length > 0) {
        const transcriptSummary = sessionState.recentTurns
          .map((t) => `${t.role === 'user' ? 'Doctor' : 'Oviaan'}: ${t.text}`)
          .join('\n');
        resumeParts.push(`Recent conversation:\n${transcriptSummary}`);
      }
      if (resumeParts.length > 0) {
        instructionText += `\n\n[SEAMLESS SESSION RESUME - DO NOT RE-GREET OR REPEAT INTRO]\nContinue helping the doctor naturally from the prior state:\n${resumeParts.join('\n')}`;
      }
    }

    const config = {
      responseModalities: [Modality.AUDIO],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      systemInstruction: {
        parts: [{ text: instructionText }],
      },
      tools: [{ functionDeclarations: allowedDeclarations }],
    };

    if (process.env.GEMINI_VOICE_NAME) {
      config.speechConfig = {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: process.env.GEMINI_VOICE_NAME,
          },
        },
      };
    }

    return config;
  };

  let session = null;

  const connectWithCandidate = async ({ key, label }, { isResume = false } = {}) => {
    const ai = new GoogleGenAI({
      apiKey: key,
      httpOptions: { apiVersion: 'v1beta' },
    });

    return await new Promise((resolve, reject) => {
      let opened = false;
      let settled = false;
      let localSession = null;

      const handshakeTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { localSession?.close(); } catch {}
          reject(new Error(`Connection timeout using ${label}`));
        }
      }, 15000);

      const tryResolve = () => {
        if (opened && localSession && !settled) {
          settled = true;
          clearTimeout(handshakeTimer);
          resolve(localSession);
        }
      };

      const failHandshake = (err) => {
        clearTimeout(handshakeTimer);
        if (!settled) {
          settled = true;
          try { localSession?.close(); } catch {}
          reject(err instanceof Error ? err : new Error(String(err || 'Connection failed')));
        }
      };

      const handlePostOpenDisconnect = async (errOrEvent, kind) => {
        if (sessionState.closed || sessionState.manuallyClosed || sessionState.reconnecting) return;
        if (session !== localSession) return;

        const reasonText = errOrEvent?.reason || errOrEvent?.message || '';
        const shouldFailover = isGeminiFailoverError(errOrEvent);

        if (shouldFailover) {
          console.warn(`[OviaanVoice] ${label} hit ${kind} failover error mid-session: ${reasonText}`);
          markGeminiKeyFailed(key, reasonText || `Mid-session ${kind}`);

          const remaining = getOrderedGeminiCandidateKeys(new Set([key]));
          if (remaining.length > 0) {
            sessionState.reconnecting = true;
            session = null;
            try { localSession?.close(); } catch {}
            try {
              const nextConnected = await connectWithFailover(new Set([key]), { isResume: true });
              if (sessionState.manuallyClosed || sessionState.closed) {
                try { nextConnected?.close(); } catch {}
                sessionState.reconnecting = false;
                return;
              }
              session = nextConnected;
              sessionState.reconnecting = false;
              return;
            } catch (failoverErr) {
              sessionState.reconnecting = false;
              if (sessionState.manuallyClosed) return;
              sessionState.closed = true;
              const failMsg = failoverErr?.message || 'All Gemini API keys exhausted';
              emitToClient('oviaan:error', { message: failMsg });
              emitToClient('oviaan:status', {
                state: 'closed',
                reason: failMsg,
              });
              onSessionClosed?.(failMsg);
              return;
            }
          }
        }

        const closeReason = reasonText || 'Session closed';
        console.log(
          `[OviaanVoice] ${label} session ${kind} (code=${errOrEvent?.code ?? 'n/a'}): ${closeReason}`
        );
        sessionState.closed = true;
        session = null;
        if (kind === 'error') {
          emitToClient('oviaan:error', {
            message: reasonText || 'Oviaan voice connection error',
          });
        }
        emitToClient('oviaan:status', {
          state: 'closed',
          reason: closeReason,
        });
        onSessionClosed?.(closeReason);
      };

      ai.live
        .connect({
          model,
          config: buildLiveConfig(isResume),
          callbacks: {
            onopen: () => {
              clearTimeout(handshakeTimer);
              opened = true;
              markGeminiKeyHealthy(key);
              sessionState.activeKey = key;
              sessionState.activeKeyLabel = label;
              emitToClient('oviaan:status', { state: 'connected', model });
              tryResolve();
            },
            onmessage: async (message) => {
              if (sessionState.closed || session !== localSession) return;

              try {
                const content = message.serverContent;
                if (content) {
                  if (content.interrupted) {
                    emitToClient('oviaan:interrupted', {});
                  }

                  if (content.modelTurn?.parts?.length) {
                    for (const part of content.modelTurn.parts) {
                      if (part.inlineData?.data) {
                        emitToClient('oviaan:audio_out', {
                          data: part.inlineData.data,
                          mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
                        });
                      }
                    }
                  }

                  if (content.inputTranscription?.text) {
                    pushRecentTurn('user', content.inputTranscription.text);
                    emitToClient('oviaan:transcript', {
                      role: 'user',
                      text: content.inputTranscription.text,
                    });
                  }

                  if (content.outputTranscription?.text) {
                    pushRecentTurn('assistant', content.outputTranscription.text);
                    emitToClient('oviaan:transcript', {
                      role: 'assistant',
                      text: content.outputTranscription.text,
                    });
                  }

                  if (content.turnComplete) {
                    emitToClient('oviaan:turn_complete', {});
                  }
                }

                if (message.toolCall?.functionCalls?.length) {
                  const functionResponses = [];

                  for (const call of message.toolCall.functionCalls) {
                    emitToClient('oviaan:tool_status', {
                      name: call.name,
                      status: 'running',
                    });

                    let result;
                    try {
                      result = await executeOviaanTool({
                        name: call.name,
                        args: call.args || {},
                        context: {
                          organizationId,
                          user,
                          sessionState,
                          emitToClient,
                          io,
                          aiCapabilityTier: capabilityTier,
                        },
                      });
                    } catch (toolErr) {
                      console.error(`[OviaanVoice] Tool ${call.name} failed:`, toolErr);
                      result = { error: toolErr.message || 'Tool execution failed' };
                    }

                    emitToClient('oviaan:tool_status', {
                      name: call.name,
                      status: result?.error ? 'error' : 'done',
                    });

                    functionResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { result },
                    });
                  }

                  if (!sessionState.closed && localSession && session === localSession) {
                    localSession.sendToolResponse({ functionResponses });
                  }
                }
              } catch (err) {
                console.error('[OviaanVoice] Error handling Gemini message:', err);
                emitToClient('oviaan:error', { message: err.message || 'Voice processing error' });
              }
            },
            onerror: (err) => {
              console.error(`[OviaanVoice] Live session error (${label}):`, err?.message || err);
              if (!opened) {
                failHandshake(err);
                return;
              }
              handlePostOpenDisconnect(err, 'error');
            },
            onclose: (event) => {
              if (!opened) {
                const closeErr = new Error(event?.reason || `WebSocket closed before open (code ${event?.code || 'unknown'})`);
                closeErr.code = event?.code;
                closeErr.reason = event?.reason;
                failHandshake(closeErr);
                return;
              }
              handlePostOpenDisconnect(event, 'close');
            },
          },
        })
        .then((connectedSession) => {
          localSession = connectedSession;
          tryResolve();
        })
        .catch(failHandshake);
    });
  };

  const connectWithFailover = async (excludeKeys = new Set(), { isResume = false } = {}) => {
    const candidates = getOrderedGeminiCandidateKeys(excludeKeys);
    if (candidates.length === 0) {
      throw new Error('No Gemini API keys available');
    }

    let lastError = null;
    for (const candidate of candidates) {
      if (sessionState.manuallyClosed || sessionState.closed) {
        throw new Error('Session closed');
      }
      try {
        console.log(`[OviaanVoice] Connecting Gemini Live (${model}) using ${candidate.label}...`);
        const connectedSession = await connectWithCandidate(candidate, { isResume });
        if (sessionState.manuallyClosed || sessionState.closed) {
          try { connectedSession?.close(); } catch {}
          throw new Error('Session closed');
        }
        console.log(`[OviaanVoice] Connected successfully using ${candidate.label}`);
        return connectedSession;
      } catch (err) {
        if (sessionState.manuallyClosed || sessionState.closed) {
          throw err;
        }
        lastError = err;
        const msg = err?.reason || err?.message || String(err);
        console.warn(`[OviaanVoice] ${candidate.label} failed: ${msg}`);

        if (isGeminiFailoverError(err) || candidates.length > 1) {
          markGeminiKeyFailed(candidate.key, msg);
          continue;
        }
        throw err;
      }
    }

    throw lastError || new Error('All configured Gemini API keys failed or exhausted quota.');
  };

  session = await connectWithFailover();

  return {
    sessionState,
    greet: () => {
      if (sessionState.closed || sessionState.reconnecting || !session) return;
      session.sendClientContent({
        turns: 'Doctor just opened Oviaan and said "Hey Oviaan". Greet them warmly as instructed.',
        turnComplete: true,
      });
    },
    sendAudioChunk: (base64Pcm) => {
      if (sessionState.closed || sessionState.reconnecting || !session || !base64Pcm) return;
      session.sendRealtimeInput({
        audio: {
          data: base64Pcm,
          mimeType: 'audio/pcm;rate=16000',
        },
      });
    },
    sendAudioStreamEnd: () => {
      if (sessionState.closed || sessionState.reconnecting || !session) return;
      session.sendRealtimeInput({ audioStreamEnd: true });
    },
    sendText: (text) => {
      if (sessionState.closed || sessionState.reconnecting || !session || !text) return;
      pushRecentTurn('user', text);
      session.sendRealtimeInput({ text });
    },
    confirmPendingDraftFromUI: async () => {
      const draft = sessionState.pendingDraft;
      if (!draft) return { error: 'No pending draft to confirm.' };
      const toolMap = {
        patient_registration: 'confirm_patient_registration',
        clinical_note: 'confirm_clinical_note',
        prescription: 'confirm_prescription',
        bill: 'confirm_create_bill',
        bill_update: 'confirm_update_bill',
        expense: 'confirm_create_expense',
      };
      const confirmTool = toolMap[draft.type];
      if (!confirmTool) return { error: 'Unsupported draft type.' };

      const result = await executeOviaanTool({
        name: confirmTool,
        args: {},
        context: { organizationId, user, sessionState, emitToClient, io, aiCapabilityTier: capabilityTier },
      });

      if (!sessionState.closed && !sessionState.reconnecting && session) {
        session.sendClientContent({
          turns: `The doctor confirmed the ${draft.type} on screen. Result: ${JSON.stringify(result)}. Acknowledge briefly in 1 short sentence.`,
          turnComplete: true,
        });
      }
      return result;
    },
    cancelPendingDraftFromUI: async () => {
      const result = await executeOviaanTool({
        name: 'cancel_pending_draft',
        args: {},
        context: { organizationId, user, sessionState, emitToClient },
      });
      if (!sessionState.closed && !sessionState.reconnecting && session) {
        session.sendClientContent({
          turns: 'The doctor cancelled the pending draft on screen. Acknowledge briefly.',
          turnComplete: true,
        });
      }
      return result;
    },
    close: () => {
      if (sessionState.closed && sessionState.manuallyClosed) return;
      sessionState.manuallyClosed = true;
      sessionState.closed = true;
      try {
        session?.close();
      } catch (e) {
        // Ignore close errors if already closed
      }
    },
  };
};
