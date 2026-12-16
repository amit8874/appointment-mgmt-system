import Doctor from '../models/Doctor.js';
import Organization from '../models/Organization.js';
import { createGroqChatCompletion } from '../utils/groqHelper.js';
import { resolveS3UrlIfNeeded } from '../services/s3Service.js';
import { parseDoctorSearchQuery, escapeRegex } from '../utils/doctorSearchKeywords.js';

const SYMPTOM_TO_SPECIALTY_HINTS = [
  { regex: /\b(tooth|teeth|dental|gum|gums|cavity|molar|braces|root\s*canal|jaw|wisdom\s*tooth|mouth\s*ulcer)\b/i, query: 'Dentist' },
  { regex: /\b(skin|rash|acne|pimple|eczema|itching|allergy|hair\s*fall|dandruff|psoriasis|fungal)\b/i, query: 'Dermatologist' },
  { regex: /\b(child|baby|infant|toddler|kids|pediatric|newborn|vaccination)\b/i, query: 'Pediatrician' },
  { regex: /\b(period|pregnancy|pregnant|pcos|pcod|gynec|menstrual|vaginal|uterus|ovary)\b/i, query: 'Gynecologist' },
  { regex: /\b(bone|fracture|joint|knee|shoulder|back\s*pain|spine|arthritis|sprain|ortho)\b/i, query: 'Orthopedic' },
  { regex: /\b(heart|chest\s*pain|blood\s*pressure|bp|hypertension|palpitation|cardiac|cholesterol)\b/i, query: 'Cardiologist' },
  { regex: /\b(ear|nose|throat|sinus|tonsil|hearing|vertigo|ent|snoring)\b/i, query: 'ENT' },
  { regex: /\b(eye|vision|blurry|cataract|glasses|red\s*eye|conjunctivitis)\b/i, query: 'Ophthalmologist' },
  { regex: /\b(stomach|acidity|gas|gastric|bloating|ulcer|liver|constipation|diarrhea|digestion)\b/i, query: 'Gastroenterologist' },
  { regex: /\b(kidney|urine|urinary|stone|prostate|bladder)\b/i, query: 'Urologist' },
  { regex: /\b(asthma|breathing|lung|wheezing|bronchitis|shortness\s*of\s*breath)\b/i, query: 'Pulmonologist' },
  { regex: /\b(anxiety|depression|stress|insomnia|sleep|panic|mental|migraine|headache|nerve|seizure)\b/i, query: 'Neurologist' },
  { regex: /\b(diabetes|sugar|thyroid|insulin|hormone)\b/i, query: 'Diabetologist' },
  { regex: /\b(surgery|surgeon|appendix|gallbladder|hernia|piles|fissure|operation)\b/i, query: 'Surgeon' },
  { regex: /\b(fever|cold|flu|cough|weakness|infection|checkup|body\s*ache|doctor|clinic|physician)\b/i, query: 'General Physician' }
];

const PUBLIC_DOCTOR_FIELDS =
  'doctorId name specialization department qualification experience fee clinicName photo address addressInfo serviceLocation workingHours likesPercentage organizationId';

function isPureGreeting(text) {
  const cleaned = String(text || '').trim().toLowerCase().replace(/[^a-z\s]/g, '');
  return /^(hi|hello|hey|hii|namaste|good morning|good afternoon|good evening|thanks|thank you|ok|okay)$/.test(cleaned);
}

function inferSpecialtyAndCity(message, category = '', city = '', history = []) {
  const combined = `${category || ''} ${message || ''}`.trim();
  const parsed = parseDoctorSearchQuery(combined);

  let searchTerms = [...parsed.searchTerms];
  let matchedSpecialty = parsed.matchedSpecialties?.[0] || '';

  if (searchTerms.length === 0) {
    for (const hint of SYMPTOM_TO_SPECIALTY_HINTS) {
      if (hint.regex.test(combined)) {
        const hintParsed = parseDoctorSearchQuery(hint.query);
        searchTerms = hintParsed.searchTerms;
        matchedSpecialty = hintParsed.matchedSpecialties?.[0] || hint.query;
        break;
      }
    }
  }

  // Fallback to recent user history if current follow-up doesn't restate the symptom
  if (searchTerms.length === 0 && Array.isArray(history) && history.length > 0) {
    const prevUserText = history
      .filter((h) => h.role === 'user')
      .map((h) => h.content)
      .slice(-2)
      .join(' ');
    for (const hint of SYMPTOM_TO_SPECIALTY_HINTS) {
      if (hint.regex.test(prevUserText)) {
        const hintParsed = parseDoctorSearchQuery(hint.query);
        searchTerms = hintParsed.searchTerms;
        matchedSpecialty = hintParsed.matchedSpecialties?.[0] || hint.query;
        break;
      }
    }
  }

  const effectiveCity = (city && city.trim()) || parsed.extractedCity || '';
  return { searchTerms, matchedSpecialty, effectiveCity };
}

/**
 * Fetches ONLY public directory info of Verified/Active Doctors from our software.
 * Never accesses patients, appointments, prescriptions, billing, or private panel data.
 */
async function findSoftwareDoctorsOnly({ searchTerms = [], city = '', limit = 4 }) {
  const baseFilter = { status: { $in: ['Active', 'Verified'] } };

  let specialtyOr = null;
  if (searchTerms.length > 0) {
    const pattern = searchTerms.map(escapeRegex).join('|');
    const regex = { $regex: pattern, $options: 'i' };
    specialtyOr = [
      { specialization: regex },
      { department: regex },
      { qualification: regex }
    ];
  }

  let cityOr = null;
  if (city) {
    const cityRegex = { $regex: escapeRegex(city), $options: 'i' };
    const matchingOrgs = await Organization.find({
      $or: [
        { 'address.city': cityRegex },
        { 'address.street': cityRegex },
        { 'address.state': cityRegex }
      ]
    })
      .select('_id')
      .lean();
    const orgIds = matchingOrgs.map((o) => o._id);

    cityOr = [
      { 'addressInfo.city': cityRegex },
      { 'addressInfo.state': cityRegex },
      { address: cityRegex },
      { 'serviceLocation.address.city': cityRegex },
      { 'serviceLocation.address.state': cityRegex },
      ...(orgIds.length > 0 ? [{ organizationId: { $in: orgIds } }] : [])
    ];
  }

  const buildQuery = (useSpecialty, useCity) => {
    const q = { ...baseFilter };
    if (useSpecialty && useCity) {
      q.$and = [{ $or: specialtyOr }, { $or: cityOr }];
    } else if (useSpecialty) {
      q.$or = specialtyOr;
    } else if (useCity) {
      q.$or = cityOr;
    }
    return q;
  };

  let docs = await Doctor.find(buildQuery(Boolean(specialtyOr), Boolean(cityOr)))
    .select(PUBLIC_DOCTOR_FIELDS)
    .populate('organizationId', 'name address')
    .sort({ likesPercentage: -1, experience: -1 })
    .limit(limit * 2)
    .lean();

  // Fallback 1: matching specialty in any city inside our software
  if (docs.length === 0 && specialtyOr && cityOr) {
    docs = await Doctor.find(buildQuery(true, false))
      .select(PUBLIC_DOCTOR_FIELDS)
      .populate('organizationId', 'name address')
      .sort({ likesPercentage: -1, experience: -1 })
      .limit(limit * 2)
      .lean();
  }

  // Fallback 2: any verified doctors in requested city
  if (docs.length === 0 && cityOr) {
    docs = await Doctor.find(buildQuery(false, true))
      .select(PUBLIC_DOCTOR_FIELDS)
      .populate('organizationId', 'name address')
      .sort({ likesPercentage: -1, experience: -1 })
      .limit(limit * 2)
      .lean();
  }

  // Fallback 3: top verified doctors across Oviaan software
  if (docs.length === 0) {
    docs = await Doctor.find(baseFilter)
      .select(PUBLIC_DOCTOR_FIELDS)
      .populate('organizationId', 'name address')
      .sort({ likesPercentage: -1, experience: -1 })
      .limit(limit * 2)
      .lean();
  }

  // Deduplicate by doctorId
  const uniqueMap = new Map();
  for (const d of docs) {
    if (d.doctorId && !uniqueMap.has(d.doctorId)) {
      uniqueMap.set(d.doctorId, d);
    }
    if (uniqueMap.size >= limit) break;
  }

  return Promise.all(
    Array.from(uniqueMap.values()).map(async (doc) => {
      let clinicName = doc.clinicName || doc.serviceLocation?.practiceName || '';
      if (!clinicName || clinicName === 'Own Clinic' || clinicName === 'External Clinic') {
        clinicName = doc.organizationId?.name || 'Verified Clinic';
      }

      let displayAddress = doc.address || '';
      if (!displayAddress) {
        const addr = doc.serviceLocation?.address || doc.organizationId?.address || doc.addressInfo;
        if (addr?.city) {
          displayAddress = `${addr.street ? addr.street + ', ' : ''}${addr.city}${addr.state ? ', ' + addr.state : ''}`.trim();
        }
      }

      return {
        id: doc.doctorId,
        _id: doc._id,
        name: doc.name,
        specialization: doc.specialization || 'Medical Specialist',
        qualification: doc.qualification || '',
        experience: doc.experience || 0,
        fee: doc.fee || 0,
        clinicName,
        address: displayAddress,
        likesPercentage: doc.likesPercentage || 0,
        photo: doc.photo ? await resolveS3UrlIfNeeded(doc.photo) : ''
      };
    })
  );
}

/**
 * POST /api/oviaan-ai/chat
 * Public health assistant with broad medical knowledge + strict Oviaan-only doctor profiles.
 * Zero access to patient records or doctor panel internals.
 */
export const chatWithOviaanAI = async (req, res) => {
  try {
    const message = String(req.body?.message || '').trim();
    const category = String(req.body?.category || '').trim();
    const city = String(req.body?.city || '').trim();
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];

    if (!message) {
      return res.status(400).json({ message: 'Please enter a question or message.' });
    }

    const pureGreeting = isPureGreeting(message);
    const { searchTerms, matchedSpecialty, effectiveCity } = inferSpecialtyAndCity(message, category, city, history);
    const shouldShowDoctors = !pureGreeting && (
      searchTerms.length > 0 ||
      /\b(doctor|clinic|specialist|consult|appointment|hospital|pain|fever|symptom|problem|disease|rash|infection|hurt|ache)\b/i.test(`${category} ${message}`)
    );

    const softwareDoctors = shouldShowDoctors
      ? await findSoftwareDoctorsOnly({ searchTerms, city: effectiveCity, limit: 4 })
      : [];

    const doctorContextText = softwareDoctors.length > 0
      ? softwareDoctors
          .map(
            (d, i) =>
              `${i + 1}. Dr. ${d.name} | Specialty: ${d.specialization}${d.qualification ? ` (${d.qualification})` : ''} | Experience: ${d.experience} yrs | Clinic: ${d.clinicName}${d.address ? ` | Location: ${d.address}` : ''}${d.fee ? ` | Fee: ₹${d.fee}` : ''}`
          )
          .join('\n')
      : 'No specific doctors matched in the local query; direct the user to browse Oviaan Find Doctors if they wish to book.';

    const systemPrompt = `You are Oviaan AI, a helpful, empathetic medical & health guidance assistant built for Oviaan Healthcare.

RULES YOU MUST FOLLOW STRICTLY:
1. GENERAL HEALTH KNOWLEDGE: You may answer general medical, symptom, wellness, and health questions clearly using broad medical knowledge (like ChatGPT/Gemini). Format answers nicely in Markdown with short headings or bullet points:
   - Possible common causes (educational, not a confirmed diagnosis)
   - Safe practical precautions / home care
   - Warning signs ("When to seek urgent care immediately")
2. STRICTLY NO EXTERNAL DOCTORS: Never invent, name, or recommend ANY doctor, clinic, or hospital from the internet or outside Oviaan. You may ONLY reference the verified doctors listed below from Oviaan's software directory.
3. PRIVACY: You only have access to the public Oviaan doctor directory below. You never have access to any patient records or internal doctor panel data.
4. DO NOT prescribe specific prescription drug dosages.
5. Keep your tone warm, clear, and easy for patients to understand. If verified Oviaan doctors are listed below and the user has a real health concern, briefly mention they can consult one of the verified Oviaan doctors shown below their answer.

VERIFIED DOCTORS AVAILABLE IN OVIAAN SOFTWARE ONLY:
${doctorContextText}`;

    let replyText = '';

    // 1. Try Gemini if configured
    if (process.env.GEMINI_API_KEY) {
      try {
        const { GoogleGenAI } = await import('@google/genai');
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
        const conversation = [
          ...history.map((h) => `${h.role === 'assistant' ? 'Oviaan AI' : 'Patient'}: ${h.content}`),
          `Patient: ${message}`
        ].join('\n\n');

        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: `${systemPrompt}\n\nConversation:\n${conversation}\n\nOviaan AI:`
        });
        if (response?.text?.trim()) {
          replyText = response.text.trim();
        }
      } catch (geminiErr) {
        console.warn('[Oviaan AI] Gemini failed, trying Groq fallback:', geminiErr.message);
      }
    }

    // 2. Fallback to Groq if available
    if (!replyText && process.env.GROQ_API_KEY) {
      try {
        const groqMessages = [
          { role: 'system', content: systemPrompt },
          ...history.map((h) => ({
            role: h.role === 'assistant' ? 'assistant' : 'user',
            content: String(h.content || '')
          })),
          { role: 'user', content: message }
        ];
        const completion = await createGroqChatCompletion({
          messages: groqMessages,
          temperature: 0.4,
          max_tokens: 900
        });
        const groqContent = completion?.choices?.[0]?.message?.content?.trim();
        if (groqContent) {
          replyText = groqContent;
        }
      } catch (groqErr) {
        console.warn('[Oviaan AI] Groq fallback failed:', groqErr.message);
      }
    }

    // 3. Clean structured offline/unconfigured fallback
    if (!replyText) {
      if (pureGreeting) {
        replyText =
          "Hello! I'm **Oviaan AI**. You can ask me about symptoms, dental or skin concerns, general wellness, or ask me to connect you with a Verified Doctor in Oviaan.";
      } else {
        const specNote = matchedSpecialty ? ` (${matchedSpecialty})` : '';
        replyText = `### Understanding Your Concern
Thank you for asking about **"${message}"**. While an in-person clinical examination is needed for a confirmed diagnosis, symptoms like this are best evaluated by a qualified specialist${specNote}.

### Safe General Precautions
- Keep the affected area clean and rested, and stay well hydrated.
- Avoid self-medicating with antibiotics or high-dose painkillers without a doctor's advice.
- Keep track of how long symptoms last and any triggers that worsen them.

### When to Seek Urgent Care
- Seek immediate medical attention if you experience severe worsening pain, high fever, swelling, bleeding, or difficulty breathing.

${softwareDoctors.length > 0 ? '### Recommended Verified Doctors on Oviaan\nYou can view profiles and book an appointment directly with the verified Oviaan specialists shown below.' : ''}`;
      }
    }

    res.json({
      reply: replyText,
      doctors: softwareDoctors,
      matchedSpecialty: matchedSpecialty || ''
    });
  } catch (err) {
    console.error('chatWithOviaanAI error:', err);
    res.status(500).json({ message: 'Unable to process your question right now. Please try again.' });
  }
};
