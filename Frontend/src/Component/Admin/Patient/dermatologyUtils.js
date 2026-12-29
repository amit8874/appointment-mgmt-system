// ============================================================================
// DERMATOLOGY & AESTHETIC CLINIC UTILITIES, PRESETS & CLINICAL CONFIGURATIONS
// ============================================================================

export const STANDARD_DERMATOLOGY_PROCEDURES = [
  { name: 'Dermatology Consultation', defaultCost: 700, category: 'Consultation', color: '#68B45D' },
  { name: 'Follow-Up Skin Consultation', defaultCost: 400, category: 'Consultation', color: '#2F9CE8' },
  { name: 'Acne / Salicylic Chemical Peel', defaultCost: 2500, category: 'Chemical Peel', color: '#EC5628' },
  { name: 'Glycolic / Brightening Peel', defaultCost: 3000, category: 'Chemical Peel', color: '#E89D32' },
  { name: 'Yellow / TCA Peel', defaultCost: 4500, category: 'Chemical Peel', color: '#D7B04C' },
  { name: 'HydraFacial / Medi-Facial', defaultCost: 3500, category: 'Aesthetic Facial', color: '#0DA98C' },
  { name: 'Laser Hair Reduction (Full Face)', defaultCost: 3500, category: 'Laser', color: '#7547E5' },
  { name: 'Laser Hair Reduction (Underarms)', defaultCost: 2000, category: 'Laser', color: '#875CC0' },
  { name: 'Laser Hair Reduction (Full Body)', defaultCost: 14000, category: 'Laser', color: '#5B12CA' },
  { name: 'Q-Switched Laser Toning', defaultCost: 4000, category: 'Laser', color: '#118B9C' },
  { name: 'PRP Hair Therapy', defaultCost: 4500, category: 'Hair Restoration', color: '#D64589' },
  { name: 'GFC Hair Restoration', defaultCost: 6500, category: 'Hair Restoration', color: '#AA2BB7' },
  { name: 'Acne Scar Microneedling / MNRF', defaultCost: 5500, category: 'Scar Revision', color: '#0676E8' },
  { name: 'Wart / Skin Tag RF Removal', defaultCost: 1500, category: 'Minor Procedure', color: '#ED534E' },
  { name: 'Intralesional Steroid Injection', defaultCost: 1200, category: 'Medical Derm', color: '#078E7B' },
  { name: 'Botox (Anti-Wrinkle / Area)', defaultCost: 9000, category: 'Injectables', color: '#CB5B7D' },
  { name: 'Dermal Filler (1 ml)', defaultCost: 18000, category: 'Injectables', color: '#BE2B66' },
  { name: 'Dermoscopy Skin Evaluation', defaultCost: 800, category: 'Diagnostics', color: '#3452A6' },
];

export const DERMATOLOGY_DOSE_OPTIONS = [
  'Pea-sized',
  'Thin Layer',
  'Fingertip Unit (FTU)',
  '2-3 Drops',
  '1-2 Pumps',
  'Spot Application',
  '1 Tab',
  '2 Tabs',
  '1 Cap',
  '5 ml',
  'Apply & Wash Off',
];

export const DERMATOLOGY_WHEN_OPTIONS = [
  'Morning (AM) Routine',
  'Night (PM) Routine',
  'AM & PM Routine',
  '20 Min Before Sun',
  'On Clean Dry Skin',
  'On Damp Skin',
  'Wash Off After 2 Hrs',
  'Bedtime (PM)',
  'After Food',
  'Before Food',
];

export const DERMATOLOGY_FREQ_OPTIONS = [
  'Daily (AM)',
  'Nightly (PM)',
  'Twice Daily (AM & PM)',
  'Every 3-4 Hours (Daytime)',
  'Alternate Nights',
  'Twice Weekly',
  'Weekly Once',
  'SOS (As Needed)',
  'Daily',
  'Twice Daily (BD)',
];

export const SKIN_ROUTINE_OPTIONS = [
  { value: '', label: 'General / Oral', badge: '', color: 'slate' },
  { value: 'AM', label: 'AM (Morning)', badge: 'AM Routine', color: 'amber' },
  { value: 'PM', label: 'PM (Night)', badge: 'PM Routine', color: 'indigo' },
  { value: 'SPOT', label: 'Spot / Procedure Care', badge: 'Spot Care', color: 'rose' },
];

export const PHOTO_PRIVACY_OPTIONS = [
  {
    value: 'medical_only',
    label: 'Medical Chart Only (Private)',
    shortLabel: 'Medical File Only',
  },
  {
    value: 'educational_masked',
    label: 'Portfolio / Instagram Approved (Masked)',
    shortLabel: 'Portfolio Approved',
  },
  {
    value: 'declined',
    label: 'Restricted / Do Not Share',
    shortLabel: 'Do Not Share',
  },
];

export const SKIN_CONSENT_FORMS = [
  {
    id: 'laser',
    title: 'Laser Procedure / Hair Reduction Consent',
    shortTitle: 'Laser Procedure',
    intro:
      'I authorize the dermatologist and trained clinical staff to perform Laser treatment (Diode / Q-Switched / Fractional CO2 / IPL) on the specified body/face area. I have been informed that multiple sittings are usually needed and results vary depending on hair thickness, pigment depth, hormones, and skin type.',
    risks: [
      'Temporary redness (erythema), mild swelling, warmth, or follicular bumpiness lasting 24–72 hours.',
      'Rare risk of superficial blistering, crusting, temporary hyperpigmentation (darkening), or hypopigmentation (lightening), especially after recent sun exposure.',
      'Avoid waxing/threading between Laser Hair Reduction sessions; shaving only as instructed.',
      'Strict daily broad-spectrum sunscreen (SPF 30+) and sun avoidance before and after every sitting.',
    ],
    prePostCare: 'Avoid sun tanning, retinoids, and harsh scrubs for 5 days before and 7 days after treatment.',
  },
  {
    id: 'peel',
    title: 'Chemical Peel Consent Form',
    shortTitle: 'Chemical Peel',
    intro:
      'I consent to undergo a superficial or medium-depth Chemical Peel (such as Salicylic, Glycolic, Lactic, Mandelic, TCA, or Yellow Peel) for skin rejuvenation, acne, or pigmentation improvement. Multiple sessions are commonly recommended.',
    risks: [
      'Mild tingling, stinging, warmth, or temporary redness during and after application.',
      'Visible dryness, tightness, or flaking/peeling for 3–7 days following the procedure.',
      'Temporary darkening or uneven tone if scabs/peeling skin are picked or sunscreen is skipped.',
      'Do NOT pick or pull peeling skin; follow prescribed soothing moisturizer and sunscreen strictly.',
    ],
    prePostCare: 'Stop retinoids, AHA/BHA exfoliants, and bleaching creams 3–5 days prior unless advised by the doctor.',
  },
  {
    id: 'prp',
    title: 'PRP / GFC Hair & Skin Therapy Consent',
    shortTitle: 'PRP / GFC Therapy',
    intro:
      'I authorize Platelet-Rich Plasma (PRP) or Growth Factor Concentrate (GFC) therapy using my own blood sample. Blood will be drawn aseptically, centrifuged to isolate platelets/growth factors, and injected into the scalp or skin under topical anesthesia.',
    risks: [
      'Mild pin-prick discomfort, scalp tenderness, headache, or swelling lasting 24–48 hours.',
      'Small pinpoint bruising or redness at injection sites.',
      'Temporary increased shedding of weak hairs may occur initially before regrowth stabilizes over 3–6 sessions.',
      'Please disclose if you have low platelets, bleeding disorders, fever, or take blood thinners.',
    ],
    prePostCare: 'Avoid hair wash for 24 hours after scalp PRP/GFC and avoid NSAIDs/painkillers unless prescribed.',
  },
  {
    id: 'injectable',
    title: 'Botox & Dermal Fillers Consent Form',
    shortTitle: 'Botox / Fillers',
    intro:
      'I authorize the dermatologist to administer Botulinum Toxin (neuromodulator) and/or Hyaluronic Acid Dermal Filler injections to address dynamic wrinkles, facial volume, or contouring as discussed during my consultation.',
    risks: [
      'Temporary swelling, tenderness, mild asymmetry, or bruising at injection sites resolving in 3–10 days.',
      'Botox effects gradually appear over 3–14 days and typically last 3–5 months; fillers typically last 6–18 months.',
      'Rare risks include localized infection, lumpiness, or vascular occlusion requiring immediate medical review.',
      'Follow upright posture (4 hours) and avoid heavy massage/sauna/exercise for 24 hours post-Botox.',
    ],
    prePostCare: 'Report any sudden severe pain, skin blanching, or vision changes to the clinic immediately.',
  },
  {
    id: 'photography',
    title: 'Clinical & Before/After Photography Consent',
    shortTitle: 'Photo & Privacy',
    intro:
      'I authorize the clinic to capture standardized clinical photographs (Before, During, and After treatment) to document skin/hair progress inside my confidential patient chart.',
    risks: [
      'All photographs remain securely stored inside your clinic medical chart for tracking treatment effectiveness.',
      'Your selected privacy preference below governs whether photos can EVER be used outside your medical chart.',
      'You may withdraw educational/marketing photo consent at any time by notifying the clinic.',
    ],
    prePostCare: 'Standardized lighting and angle help your doctor accurately compare improvement over time.',
  },
];

export const SKIN_ZONES = [
  // Face zones (front)
  { id: 'forehead', label: 'Forehead', view: 'face', x: 50, y: 19 },
  { id: 'glabella', label: 'Glabella / Between Brows', view: 'face', x: 50, y: 29 },
  { id: 'temple_right', label: 'Right Temple', view: 'face', x: 25, y: 28 },
  { id: 'temple_left', label: 'Left Temple', view: 'face', x: 75, y: 28 },
  { id: 'under_eye_right', label: 'Right Under-Eye / Periorbital', view: 'face', x: 36, y: 37 },
  { id: 'under_eye_left', label: 'Left Under-Eye / Periorbital', view: 'face', x: 64, y: 37 },
  { id: 'nose', label: 'Nose / Nasal Bridge', view: 'face', x: 50, y: 46 },
  { id: 'cheek_right', label: 'Right Cheek / Malar', view: 'face', x: 32, y: 51 },
  { id: 'cheek_left', label: 'Left Cheek / Malar', view: 'face', x: 68, y: 51 },
  { id: 'upper_lip', label: 'Upper Lip / Perioral', view: 'face', x: 50, y: 58 },
  { id: 'chin', label: 'Chin / Mentum', view: 'face', x: 50, y: 69 },
  { id: 'jawline_right', label: 'Right Jawline', view: 'face', x: 31, y: 65 },
  { id: 'jawline_left', label: 'Left Jawline', view: 'face', x: 69, y: 65 },
  { id: 'neck_front', label: 'Anterior Neck', view: 'face', x: 50, y: 84 },
  // Scalp zones
  { id: 'scalp_frontal', label: 'Frontal Hairline / Scalp', view: 'scalp', x: 50, y: 22 },
  { id: 'scalp_mid', label: 'Mid-Scalp / Partition', view: 'scalp', x: 50, y: 46 },
  { id: 'scalp_crown', label: 'Crown / Vertex', view: 'scalp', x: 50, y: 70 },
  { id: 'scalp_temporal_r', label: 'Right Temporal Scalp', view: 'scalp', x: 24, y: 45 },
  { id: 'scalp_temporal_l', label: 'Left Temporal Scalp', view: 'scalp', x: 76, y: 45 },
  // Body zones
  { id: 'chest', label: 'Chest / Décolletage', view: 'body', x: 50, y: 27 },
  { id: 'upper_back', label: 'Upper Back', view: 'body', x: 50, y: 31 },
  { id: 'abdomen', label: 'Abdomen', view: 'body', x: 50, y: 42 },
  { id: 'arm_right', label: 'Right Arm / Forearm', view: 'body', x: 21, y: 40 },
  { id: 'arm_left', label: 'Left Arm / Forearm', view: 'body', x: 79, y: 40 },
  { id: 'underarms', label: 'Underarms (Axilla)', view: 'body', x: 32, y: 28 },
  { id: 'legs', label: 'Lower Limbs / Legs', view: 'body', x: 50, y: 72 },
];

export const SKIN_MARKER_CATEGORIES = [
  { id: 'acne', label: 'Acne / Comedones', color: '#EF4444' },
  { id: 'pigmentation', label: 'Melasma / Pigmentation', color: '#D97706' },
  { id: 'scar', label: 'Acne Scar / Texture', color: '#8B5CF6' },
  { id: 'hair_loss', label: 'Alopecia / Thinning', color: '#EC4899' },
  { id: 'lesion', label: 'Wart / Mole / Growth', color: '#0EA5E9' },
  { id: 'rash', label: 'Eczema / Psoriasis / Fungal', color: '#10B981' },
  { id: 'injectable', label: 'Botox / Filler Point', color: '#6366F1' },
  { id: 'laser', label: 'Laser / Peel Target', color: '#F97316' },
];

export const DERM_PROCEDURE_PRESETS = {
  Laser: {
    devices: ['Diode 810nm Laser', 'Q-Switched Nd:YAG 1064nm', 'Fractional CO2 Laser', 'IPL Photofacial', 'MNRF (Microneedling RF)'],
    spotSizes: ['10x10 mm', '12x12 mm', '4 mm', '6 mm', '8 mm'],
    coolingModes: ['Sapphire Chill Tip', 'Cryo Air Cooling', 'Ice Pack + Aloe Gel', 'Topical EMLA 45 min'],
  },
  'Chemical Peel': {
    agents: ['Salicylic Acid', 'Glycolic Acid', 'Mandelic Peel', 'Lactic Acid', 'TCA Peel', 'Yellow (Retinol) Peel', 'Jessner Peel', 'Black / Carbon Peel'],
    concentrations: ['15%', '20%', '30%', '35%', '50%', '70%', 'Leave-On'],
  },
  Injectable: {
    products: ['Botulinum Toxin (Botox)', 'Hyaluronic Acid Filler', 'Autologous PRP', 'GFC Hair Concentrate', 'Triamcinolone (Kenacort)', 'Mesotherapy Cocktail'],
  },
};
