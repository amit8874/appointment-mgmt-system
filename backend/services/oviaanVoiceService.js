import { GoogleGenAI, Modality } from '@google/genai';
import { oviaanToolDeclarations, executeOviaanTool, getTodayISTDate } from './oviaanTools.js';
import { filterDeclarationsForTier } from './oviaanPlanService.js';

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
export const createOviaanLiveSession = async ({ user, organizationId, clinicName, emitToClient, io = null, aiStatus = null }) => {
  const capabilityTier = aiStatus?.capabilityTier || 'ai_basic';
  const allowedDeclarations = filterDeclarationsForTier(oviaanToolDeclarations, capabilityTier);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in backend/.env');
  }

  const model = process.env.GEMINI_LIVE_MODEL || 'gemini-3.8-live';
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: 'v1beta' },
  });

  const sessionState = {
    pendingDraft: null,
    activePatient: null,
    closed: false,
  };

  const doctorName =
    user?.name ||
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
    'Doctor';

  const config = {
    responseModalities: [Modality.AUDIO],
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    systemInstruction: {
      parts: [
        {
          text: buildSystemInstruction({
            doctorName,
            clinicName,
            role: user?.role,
            aiStatus,
          }),
        },
      ],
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

  let session = null;

  session = await ai.live.connect({
    model,
    config,
    callbacks: {
      onopen: () => {
        emitToClient('oviaan:status', { state: 'connected', model });
      },
      onmessage: async (message) => {
        if (sessionState.closed) return;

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
              emitToClient('oviaan:transcript', {
                role: 'user',
                text: content.inputTranscription.text,
              });
            }

            if (content.outputTranscription?.text) {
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

            if (!sessionState.closed && session) {
              session.sendToolResponse({ functionResponses });
            }
          }
        } catch (err) {
          console.error('[OviaanVoice] Error handling Gemini message:', err);
          emitToClient('oviaan:error', { message: err.message || 'Voice processing error' });
        }
      },
      onerror: (err) => {
        console.error('[OviaanVoice] Live session error:', err?.message || err);
        emitToClient('oviaan:error', {
          message: err?.message || 'Oviaan voice connection error',
        });
      },
      onclose: (event) => {
        sessionState.closed = true;
        emitToClient('oviaan:status', {
          state: 'closed',
          reason: event?.reason || 'Session closed',
        });
      },
    },
  });

  return {
    sessionState,
    greet: () => {
      if (sessionState.closed || !session) return;
      session.sendClientContent({
        turns: 'Doctor just opened Oviaan and said "Hey Oviaan". Greet them warmly as instructed.',
        turnComplete: true,
      });
    },
    sendAudioChunk: (base64Pcm) => {
      if (sessionState.closed || !session || !base64Pcm) return;
      session.sendRealtimeInput({
        audio: {
          data: base64Pcm,
          mimeType: 'audio/pcm;rate=16000',
        },
      });
    },
    sendAudioStreamEnd: () => {
      if (sessionState.closed || !session) return;
      session.sendRealtimeInput({ audioStreamEnd: true });
    },
    sendText: (text) => {
      if (sessionState.closed || !session || !text) return;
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

      if (!sessionState.closed && session) {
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
      if (!sessionState.closed && session) {
        session.sendClientContent({
          turns: 'The doctor cancelled the pending draft on screen. Acknowledge briefly.',
          turnComplete: true,
        });
      }
      return result;
    },
    close: () => {
      if (sessionState.closed) return;
      sessionState.closed = true;
      try {
        session?.close();
      } catch (e) {
        // Ignore close errors if already closed
      }
    },
  };
};
