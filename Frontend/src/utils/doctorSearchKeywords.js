/**
 * Client-side doctor search keyword bank (1,500+ phrases), SEO slug helpers,
 * and dynamic meta/JSON-LD builders for FindDoctors and LandingPage.
 */

const SEARCH_MODIFIERS = [
  'Best',
  'Top',
  'Experienced',
  'Trusted',
  'Affordable',
  'Good',
  'Famous',
  'Nearest',
  'Verified'
];

const SPECIALTY_GROUPS = [
  [
    'Dentist', 'Dental Doctor', 'Dental Surgeon', 'Dental Clinic',
    'Tooth Doctor', 'Root Canal Specialist', 'Orthodontist',
    'Dental Implant Specialist', 'Cosmetic Dentist', 'Pediatric Dentist'
  ],
  ['Surgeon', 'General Surgeon', 'Laparoscopic Surgeon', 'Surgery Specialist'],
  ['Doctor', 'General Physician', 'General Doctor', 'Family Doctor', 'Physician', 'MBBS Doctor', 'Fever Doctor', 'Clinic'],
  ['Dermatologist', 'Skin Doctor', 'Skin Specialist', 'Hair Specialist', 'Acne Specialist'],
  ['Gynecologist', 'Lady Doctor', 'Women Doctor', 'Pregnancy Doctor', 'Obstetrician'],
  ['Pediatrician', 'Child Specialist', 'Child Doctor', 'Kids Doctor', 'Newborn Specialist'],
  ['Orthopedic', 'Orthopedic Doctor', 'Orthopedic Surgeon', 'Bone Doctor', 'Joint Pain Specialist', 'Spine Specialist'],
  ['Cardiologist', 'Heart Specialist', 'Heart Doctor', 'Cardiology Clinic'],
  ['ENT Specialist', 'ENT Doctor', 'Ear Nose Throat Doctor', 'Sinus Specialist'],
  ['Eye Doctor', 'Eye Specialist', 'Ophthalmologist', 'Optometrist'],
  ['Neurologist', 'Brain Doctor', 'Nerve Specialist', 'Neurosurgeon'],
  ['Psychiatrist', 'Psychologist', 'Mental Health Doctor', 'Counselor'],
  ['Gastroenterologist', 'Stomach Doctor', 'Liver Specialist', 'Gastro Doctor'],
  ['Urologist', 'Kidney Stone Doctor', 'Urology Specialist'],
  ['Pulmonologist', 'Chest Specialist', 'Lung Doctor', 'Asthma Doctor'],
  ['Physiotherapist', 'Physiotherapy Clinic', 'Back Pain Specialist'],
  ['Ayurvedic Doctor', 'Ayurveda Clinic', 'Homeopathy Doctor'],
  ['Diabetologist', 'Diabetes Doctor', 'Thyroid Specialist', 'Endocrinologist']
];

const LOCATION_SUFFIXES = ['near me', 'nearby', 'in my area'];

const TOP_CITIES = [
  'Lucknow', 'Delhi', 'Mumbai', 'Bengaluru', 'Hyderabad',
  'Pune', 'Chennai', 'Kolkata', 'Jaipur', 'Ahmedabad',
  'Noida', 'Gurgaon', 'Kanpur', 'Varanasi'
];

export const PRIORITY_KEYWORDS = [
  'Best Dentist near me',
  'Best Dental Doctor near me',
  'Dental Doctor near me',
  'Best Doctor near me',
  'Best Surgeon near me',
  'Best Skin Doctor near me',
  'Best Child Specialist near me',
  'Best Gynecologist near me',
  'Best Orthopedic Doctor near me',
  'Best Cardiologist near me',
  'Best ENT Doctor near me',
  'Best Eye Doctor near me',
  'Dentist near me',
  'Surgeon near me',
  'Doctor near me',
  'General Physician near me',
  'Dermatologist near me',
  'Pediatrician near me'
];

let cachedKeywords = null;

/**
 * Generates and caches 1,500+ high-intent doctor search phrases.
 */
export function generateDoctorKeywords() {
  if (cachedKeywords) return cachedKeywords;

  const set = new Set(PRIORITY_KEYWORDS);
  const allLabels = SPECIALTY_GROUPS.flat();

  for (const label of allLabels) {
    for (const suffix of LOCATION_SUFFIXES) {
      set.add(`${label} ${suffix}`);
    }
  }

  for (const modifier of SEARCH_MODIFIERS) {
    for (const label of allLabels) {
      for (const suffix of LOCATION_SUFFIXES) {
        set.add(`${modifier} ${label} ${suffix}`);
      }
    }
  }

  const primaryLabels = SPECIALTY_GROUPS.flatMap(g => g.slice(0, 2));
  const cityModifiers = ['Best', 'Top', 'Experienced'];
  for (const city of TOP_CITIES) {
    for (const label of primaryLabels) {
      set.add(`${label} in ${city}`);
      for (const modifier of cityModifiers) {
        set.add(`${modifier} ${label} in ${city}`);
      }
    }
  }

  cachedKeywords = Array.from(set);
  return cachedKeywords;
}

/**
 * Matches keyword suggestions locally against user input.
 */
export function getLocalKeywordSuggestions(query, city = '', limit = 10) {
  const q = (query || '').trim().toLowerCase();
  const keywords = generateDoctorKeywords();

  if (!q) {
    if (city && city.trim()) {
      const cleanCity = city.trim();
      return [
        `Best Dentist in ${cleanCity}`,
        `Best Doctor in ${cleanCity}`,
        `Best Surgeon in ${cleanCity}`,
        `Best Dental Doctor in ${cleanCity}`,
        ...PRIORITY_KEYWORDS.slice(0, limit - 4)
      ];
    }
    return PRIORITY_KEYWORDS.slice(0, limit);
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const startsWith = [];
  const containsAll = [];

  for (const kw of keywords) {
    const lower = kw.toLowerCase();
    if (lower.startsWith(q)) {
      startsWith.push(kw);
    } else if (tokens.every(t => lower.includes(t))) {
      containsAll.push(kw);
    }
    if (startsWith.length >= limit && containsAll.length >= limit) break;
  }

  return [...startsWith, ...containsAll].slice(0, limit);
}

/**
 * Detects if a search phrase asks for nearby doctors ("near me", "nearby", etc.).
 */
export function isNearMeQuery(query) {
  return /\b(near\s*me|nearby|around\s*me|in\s*my\s*area|nearest)\b/i.test(query || '');
}

/**
 * Converts a search query into a clean SEO URL slug.
 */
export function searchQueryToSlug(query) {
  return String(query || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const UPPERCASE_WORDS = new Set(['ent', 'mbbs', 'bds', 'mds', 'md', 'ms', 'obg', 'bams', 'bhms']);
const LOWERCASE_WORDS = new Set(['in', 'near', 'me', 'my', 'for', 'and', 'or', 'the']);

/**
 * Converts an SEO URL slug back into a readable search phrase.
 */
export function slugToSearchQuery(slug) {
  if (!slug) return '';
  const words = String(slug)
    .trim()
    .toLowerCase()
    .split('-')
    .filter(Boolean);

  return words
    .map((word, idx) => {
      if (UPPERCASE_WORDS.has(word)) return word.toUpperCase();
      if (idx > 0 && LOWERCASE_WORDS.has(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

/**
 * Builds page title, meta description, keywords, canonical URL, and JSON-LD schema
 * for the active Find Doctors query and location.
 */
export function buildFindDoctorsSeo(query, city, doctors = []) {
  const cleanQuery = (query || '').trim();
  const cleanCity = (city || '').trim();
  const displayTopic = cleanQuery || 'Best Doctors & Specialists near me';
  const locationLabel = cleanCity || 'India';
  const countText = doctors.length > 0 ? `${doctors.length}+ verified doctors available. ` : '';

  const title = cleanQuery
    ? `${displayTopic}${cleanCity && !cleanQuery.toLowerCase().includes(cleanCity.toLowerCase()) ? ` in ${cleanCity}` : ''} | Book Appointment - Oviaan`
    : `Find Doctors${cleanCity ? ` in ${cleanCity}` : ' Near Me'} | Book Verified Specialists - Oviaan`;

  const description = `Book instant appointments for ${displayTopic}${cleanCity ? ` in ${cleanCity}` : ''}. ${countText}Compare doctor experience, fees, patient reviews, and available clinic slots on Oviaan.`;

  const topRelatedKeywords = getLocalKeywordSuggestions(cleanQuery, cleanCity, 12);
  const keywords = Array.from(new Set([
    displayTopic,
    ...topRelatedKeywords,
    'book doctor appointment online',
    'Oviaan healthcare'
  ])).join(', ');

  const slug = cleanQuery ? searchQueryToSlug(cleanQuery) : '';
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.oviaan.com';
  const canonicalUrl = slug
    ? `${origin}/find-doctors/${slug}${cleanCity ? `?location=${encodeURIComponent(cleanCity)}` : ''}`
    : `${origin}/find-doctors${cleanCity ? `?location=${encodeURIComponent(cleanCity)}` : ''}`;

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'MedicalWebPage',
    name: title,
    description,
    url: canonicalUrl,
    about: {
      '@type': 'MedicalSpecialty',
      name: cleanQuery || 'Healthcare & Medical Specialists'
    },
    mainEntity: {
      '@type': 'ItemList',
      name: `${displayTopic} in ${locationLabel}`,
      numberOfItems: doctors.length,
      itemListElement: doctors.slice(0, 15).map((doc, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        item: {
          '@type': 'Physician',
          name: doc.name,
          medicalSpecialty: doc.specialization || 'General Practice',
          url: `${origin}/doctor/${doc.id || doc._id}`,
          ...(doc.address ? {
            address: {
              '@type': 'PostalAddress',
              streetAddress: doc.address
            }
          } : {}),
          ...(doc.fee ? {
            priceRange: `₹${doc.fee}`
          } : {})
        }
      }))
    }
  };

  return { title, description, keywords, canonicalUrl, schema };
}
