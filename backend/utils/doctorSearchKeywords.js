/**
 * Shared medical keyword generator, intent parser, and SEO slug helpers
 * for Find Doctors search, autocomplete suggestions, and SEO metadata.
 */

export const SEARCH_MODIFIERS = [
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

export const SPECIALTY_ALIASES = [
  {
    canonical: 'Dentist',
    labels: [
      'Dentist',
      'Dental Doctor',
      'Dental Surgeon',
      'Dental Clinic',
      'Tooth Doctor',
      'Root Canal Specialist',
      'Orthodontist',
      'Dental Implant Specialist',
      'Cosmetic Dentist',
      'Pediatric Dentist'
    ],
    dbPatterns: ['Dentist', 'Dental', 'Dentistry', 'Orthodont', 'Endodont', 'Prosthodont', 'Periodont', 'Oral', 'BDS', 'MDS']
  },
  {
    canonical: 'Surgeon',
    labels: [
      'Surgeon',
      'General Surgeon',
      'Laparoscopic Surgeon',
      'Surgery Specialist'
    ],
    dbPatterns: ['Surgeon', 'Surgery', 'Surgical', 'Laparoscop', 'MS']
  },
  {
    canonical: 'General Physician',
    labels: [
      'Doctor',
      'General Physician',
      'General Doctor',
      'Family Doctor',
      'Physician',
      'MBBS Doctor',
      'Fever Doctor',
      'Clinic'
    ],
    dbPatterns: ['General Physician', 'General Medicine', 'Internal Medicine', 'Physician', 'MBBS', 'MD', 'Family']
  },
  {
    canonical: 'Dermatologist',
    labels: [
      'Dermatologist',
      'Skin Doctor',
      'Skin Specialist',
      'Hair Specialist',
      'Acne Specialist'
    ],
    dbPatterns: ['Dermatolog', 'Skin', 'Cosmetolog', 'Tricholog', 'Hair']
  },
  {
    canonical: 'Gynecologist',
    labels: [
      'Gynecologist',
      'Lady Doctor',
      'Women Doctor',
      'Pregnancy Doctor',
      'Obstetrician'
    ],
    dbPatterns: ['Gynecolog', 'Gynaecolog', 'Obstetric', 'OBG', 'Women']
  },
  {
    canonical: 'Pediatrician',
    labels: [
      'Pediatrician',
      'Child Specialist',
      'Child Doctor',
      'Kids Doctor',
      'Newborn Specialist'
    ],
    dbPatterns: ['Pediatric', 'Paediatric', 'Child', 'Neonat']
  },
  {
    canonical: 'Orthopedic',
    labels: [
      'Orthopedic',
      'Orthopedic Doctor',
      'Orthopedic Surgeon',
      'Bone Doctor',
      'Joint Pain Specialist',
      'Spine Specialist'
    ],
    dbPatterns: ['Orthoped', 'Orthopaed', 'Ortho', 'Bone', 'Joint', 'Spine']
  },
  {
    canonical: 'Cardiologist',
    labels: [
      'Cardiologist',
      'Heart Specialist',
      'Heart Doctor',
      'Cardiology Clinic'
    ],
    dbPatterns: ['Cardiolog', 'Heart', 'Cardiac']
  },
  {
    canonical: 'ENT Specialist',
    labels: [
      'ENT Specialist',
      'ENT Doctor',
      'Ear Nose Throat Doctor',
      'Sinus Specialist'
    ],
    dbPatterns: ['ENT', 'Otorhinolaryng', 'Ear', 'Throat', 'Nose']
  },
  {
    canonical: 'Ophthalmologist',
    labels: [
      'Eye Doctor',
      'Eye Specialist',
      'Ophthalmologist',
      'Optometrist'
    ],
    dbPatterns: ['Ophthalm', 'Eye', 'Optometr', 'Vision']
  },
  {
    canonical: 'Neurologist',
    labels: [
      'Neurologist',
      'Brain Doctor',
      'Nerve Specialist',
      'Neurosurgeon'
    ],
    dbPatterns: ['Neurolog', 'Neurosurg', 'Brain', 'Nerve']
  },
  {
    canonical: 'Psychiatrist',
    labels: [
      'Psychiatrist',
      'Psychologist',
      'Mental Health Doctor',
      'Counselor'
    ],
    dbPatterns: ['Psychiatr', 'Psycholog', 'Mental', 'Counsel']
  },
  {
    canonical: 'Gastroenterologist',
    labels: [
      'Gastroenterologist',
      'Stomach Doctor',
      'Liver Specialist',
      'Gastro Doctor'
    ],
    dbPatterns: ['Gastro', 'Liver', 'Hepatolog', 'Digestive']
  },
  {
    canonical: 'Urologist',
    labels: [
      'Urologist',
      'Kidney Stone Doctor',
      'Urology Specialist'
    ],
    dbPatterns: ['Urolog', 'Kidney', 'Nephrolog']
  },
  {
    canonical: 'Pulmonologist',
    labels: [
      'Pulmonologist',
      'Chest Specialist',
      'Lung Doctor',
      'Asthma Doctor'
    ],
    dbPatterns: ['Pulmon', 'Chest', 'Lung', 'Respiratory']
  },
  {
    canonical: 'Physiotherapist',
    labels: [
      'Physiotherapist',
      'Physiotherapy Clinic',
      'Back Pain Specialist'
    ],
    dbPatterns: ['Physio', 'Rehab']
  },
  {
    canonical: 'Ayurveda',
    labels: [
      'Ayurvedic Doctor',
      'Ayurveda Clinic',
      'Homeopathy Doctor'
    ],
    dbPatterns: ['Ayurved', 'BAMS', 'Homeopath', 'BHMS']
  },
  {
    canonical: 'Diabetologist',
    labels: [
      'Diabetologist',
      'Diabetes Doctor',
      'Thyroid Specialist',
      'Endocrinologist'
    ],
    dbPatterns: ['Diabet', 'Endocrin', 'Thyroid']
  }
];

export const LOCATION_SUFFIXES = [
  'near me',
  'nearby',
  'in my area'
];

export const TOP_CITIES = [
  'Lucknow',
  'Delhi',
  'Mumbai',
  'Bengaluru',
  'Hyderabad',
  'Pune',
  'Chennai',
  'Kolkata',
  'Jaipur',
  'Ahmedabad',
  'Noida',
  'Gurgaon',
  'Kanpur',
  'Varanasi'
];

const PRIORITY_KEYWORDS = [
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

const FILLER_WORDS = new Set([
  'best', 'top', 'good', 'famous', 'popular', 'trusted', 'affordable',
  'experienced', 'senior', 'nearest', 'nearby', 'near', 'me', 'around',
  'my', 'area', 'verified', '24/7', '24x7', 'emergency', 'online',
  'appointment', 'book', 'booking', 'find', 'search', 'in', 'for',
  'the', 'a', 'an', 'and', 'or', 'with', 'clinic', 'hospital', 'center', 'centre'
]);

let cachedKeywords = null;

/**
 * Generates 1,500+ high-intent doctor search keyword phrases.
 */
export function generateDoctorKeywords() {
  if (cachedKeywords) return cachedKeywords;

  const set = new Set(PRIORITY_KEYWORDS);
  const allLabels = SPECIALTY_ALIASES.flatMap(s => s.labels);

  // 1. "<Label> <locationSuffix>" (e.g. "Dental Doctor near me")
  for (const label of allLabels) {
    for (const suffix of LOCATION_SUFFIXES) {
      set.add(`${label} ${suffix}`);
    }
  }

  // 2. "<Modifier> <Label> <locationSuffix>" (e.g. "Best Dental Doctor near me")
  for (const modifier of SEARCH_MODIFIERS) {
    for (const label of allLabels) {
      for (const suffix of LOCATION_SUFFIXES) {
        set.add(`${modifier} ${label} ${suffix}`);
      }
    }
  }

  // 3. "<Modifier> <PrimaryLabel> in <City>" (e.g. "Best Dentist in Lucknow")
  const primaryLabels = SPECIALTY_ALIASES.flatMap(s => s.labels.slice(0, 2));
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
 * Matches keyword suggestions from the keyword bank against user input.
 */
export function getKeywordSuggestions(query, limit = 12) {
  const q = (query || '').trim().toLowerCase();
  const keywords = generateDoctorKeywords();

  if (!q) {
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
 * Escapes special regex characters safely.
 */
export function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parses natural-language doctor queries like "Best Dentist near me" or
 * "Top Dental Doctor in Lucknow" into database regex patterns + city intent.
 */
export function parseDoctorSearchQuery(rawQuery) {
  const original = (rawQuery || '').trim();
  if (!original) {
    return {
      rawQuery: '',
      isNearMe: false,
      extractedCity: '',
      searchTerms: [],
      matchedSpecialties: []
    };
  }

  const lower = original.toLowerCase();
  const isNearMe = /\b(near\s*me|nearby|around\s*me|in\s*my\s*area|nearest)\b/i.test(lower);

  // Extract "... in <City>" if present (and not "in my area")
  let extractedCity = '';
  let textWithoutCity = lower;
  const inCityMatch = lower.match(/\bin\s+([a-z\s]{2,30})$/i);
  if (inCityMatch && !/\b(my\s*area|india)\b/i.test(inCityMatch[1])) {
    extractedCity = inCityMatch[1].trim();
    textWithoutCity = lower.slice(0, inCityMatch.index).trim();
  }

  // Check specialty alias matches across the cleaned text
  const matchedPatterns = new Set();
  const matchedSpecialties = [];

  for (const group of SPECIALTY_ALIASES) {
    const labelHit = group.labels.some(label => {
      const l = label.toLowerCase();
      // Skip generic "Doctor" / "Clinic" unless it's the core word remaining
      if (l === 'doctor' || l === 'clinic') return false;
      return new RegExp(`\\b${escapeRegex(l)}\\b`, 'i').test(textWithoutCity);
    });

    const patternHit = group.dbPatterns.some(pat => {
      const p = pat.toLowerCase();
      // Short tokens (<= 3 chars like "ent", "ear", "ms", "md") require full word boundaries
      const re = p.length <= 3
        ? new RegExp(`\\b${escapeRegex(p)}\\b`, 'i')
        : new RegExp(`\\b${escapeRegex(p)}`, 'i');
      return re.test(textWithoutCity);
    });

    if (labelHit || patternHit) {
      matchedSpecialties.push(group.canonical);
      group.dbPatterns.forEach(p => matchedPatterns.add(p));
    }
  }

  // Extract remaining meaningful words (excluding filler words)
  const remainingTokens = textWithoutCity
    .replace(/[^a-z0-9\s]/gi, ' ')
    .split(/\s+/)
    .map(t => t.trim())
    .filter(t => t.length >= 2 && !FILLER_WORDS.has(t));

  // If user searched e.g. "Best Doctor near me" where only "doctor" remained
  const meaningfulNonDoctorTokens = remainingTokens.filter(t => t !== 'doctor' && t !== 'doctors');

  const searchTerms = Array.from(matchedPatterns);
  if (searchTerms.length === 0) {
    // Fall back to meaningful tokens (supports doctor names, clinic names, qualifications)
    if (meaningfulNonDoctorTokens.length > 0) {
      searchTerms.push(...meaningfulNonDoctorTokens);
    }
  }

  return {
    rawQuery: original,
    isNearMe,
    extractedCity,
    searchTerms,
    matchedSpecialties,
    isGenericDoctorSearch: searchTerms.length === 0 && /\bdoctors?\b/i.test(textWithoutCity)
  };
}

/**
 * Converts a search query into a clean SEO URL slug.
 * e.g. "Best Dentist near me" -> "best-dentist-near-me"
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
 * Converts an SEO slug back into a readable search query for the search bar.
 * e.g. "best-dentist-near-me" -> "Best Dentist near me"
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
 * Generates curated SEO URL entries for sitemap.xml.
 */
export function getSeoSitemapSlugs() {
  const slugs = new Set();

  for (const kw of PRIORITY_KEYWORDS) {
    slugs.add(searchQueryToSlug(kw));
  }

  const primaryLabels = SPECIALTY_ALIASES.flatMap(s => s.labels.slice(0, 2));
  for (const label of primaryLabels) {
    slugs.add(searchQueryToSlug(`${label} near me`));
    slugs.add(searchQueryToSlug(`Best ${label} near me`));
    slugs.add(searchQueryToSlug(`Top ${label} near me`));
    for (const city of TOP_CITIES.slice(0, 8)) {
      slugs.add(searchQueryToSlug(`Best ${label} in ${city}`));
    }
  }

  return Array.from(slugs);
}
