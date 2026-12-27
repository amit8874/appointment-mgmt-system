const TITLE_ONLY_REGEX = /^(MR|MRS|MS|MISS|DR|PROF|SHRI|SMT|BABY|MASTER)\.?$/i;
const TITLE_PREFIX_REGEX = /^(MR|MRS|MS|MISS|DR|PROF|SHRI|SMT|BABY|MASTER)\.?\s+/i;
const MULTI_TITLE_REGEX = /\b(MR|MRS|MS|MISS|DR|PROF|SHRI|SMT|BABY|MASTER)\.?(?:\s+|\.+)+(MR|MRS|MS|MISS|DR|PROF|SHRI|SMT|BABY|MASTER)\.?/gi;

export const normalizeDesignation = (des = '') => {
  const clean = String(des || '').replace(/\./g, '').trim().toUpperCase();
  if (!clean) return '';
  return clean === 'MISS' ? 'MISS' : `${clean}.`;
};

/**
 * Strips any leading title/designation and splits a full name into
 * firstName, middleName, and lastName:
 * - 1 word  ("Amit")               -> firstName: "Amit", middleName: "", lastName: ""
 * - 2 words ("Amit Maurya")        -> firstName: "Amit", middleName: "", lastName: "Maurya"
 * - 3 words ("Amit Kumar Maurya")  -> firstName: "Amit", middleName: "Kumar", lastName: "Maurya"
 * - 4+ words                       -> firstName: first, middleName: middle words, lastName: last
 */
export const splitPatientFullName = (rawName = '', designation = '') => {
  let clean = String(rawName || '').trim();
  let extractedTitle = '';

  while (TITLE_PREFIX_REGEX.test(clean)) {
    const match = clean.match(TITLE_PREFIX_REGEX);
    if (match && !extractedTitle) {
      extractedTitle = match[1];
    }
    clean = clean.replace(TITLE_PREFIX_REGEX, '').trim();
  }

  if (TITLE_ONLY_REGEX.test(clean)) {
    if (!extractedTitle) extractedTitle = clean;
    clean = '';
  }

  const parts = clean ? clean.split(/\s+/).filter(Boolean) : [];
  let firstName = '';
  let middleName = '';
  let lastName = '';

  if (parts.length === 1) {
    firstName = parts[0];
  } else if (parts.length === 2) {
    firstName = parts[0];
    lastName = parts[1];
  } else if (parts.length >= 3) {
    firstName = parts[0];
    middleName = parts.slice(1, -1).join(' ');
    lastName = parts[parts.length - 1];
  }

  const finalDes = normalizeDesignation(designation || extractedTitle);

  return {
    designation: finalDes,
    firstName,
    middleName,
    lastName,
    cleanFullName: [firstName, middleName, lastName].filter(Boolean).join(' '),
  };
};

/**
 * Safely formats patient full name avoiding double titles (e.g., "MR. MR. Amit Maurya")
 */
export const formatPatientFullName = (
  designation = '',
  firstName = '',
  lastName = '',
  middleName = ''
) => {
  if (designation && typeof designation === 'object') {
    const obj = designation;
    if (!obj.firstName && !obj.lastName && (obj.patientName || obj.name)) {
      return cleanPatientName(obj.patientName || obj.name);
    }
    return formatPatientFullName(
      obj.designation || '',
      obj.firstName || '',
      obj.lastName || '',
      obj.middleName || ''
    );
  }

  let des = String(designation || '').trim();
  let first = String(firstName || '').trim();
  let middle = String(middleName || '').trim();
  let last = String(lastName || '').trim();

  const firstWords = first.split(/\s+/).filter(Boolean);
  let embeddedTitle = '';
  while (firstWords.length > 0 && TITLE_ONLY_REGEX.test(firstWords[0])) {
    if (!embeddedTitle) {
      embeddedTitle = firstWords[0].replace(/\./g, '').toUpperCase();
    }
    firstWords.shift();
  }
  first = firstWords.join(' ');

  while (TITLE_PREFIX_REGEX.test(middle)) {
    middle = middle.replace(TITLE_PREFIX_REGEX, '').trim();
  }
  if (TITLE_ONLY_REGEX.test(middle)) middle = '';

  while (TITLE_PREFIX_REGEX.test(last)) {
    last = last.replace(TITLE_PREFIX_REGEX, '').trim();
  }
  if (TITLE_ONLY_REGEX.test(last)) last = '';

  const titleStr = normalizeDesignation(des || embeddedTitle);
  const nameBody = [first, middle, last].filter(Boolean).join(' ');
  let combined = `${titleStr ? titleStr + ' ' : ''}${nameBody}`.trim();

  while (MULTI_TITLE_REGEX.test(combined)) {
    combined = combined.replace(MULTI_TITLE_REGEX, (match, t1, t2) => {
      const chosen = t1.toUpperCase() === 'MR' && t2.toUpperCase() !== 'MR' ? t2 : t1;
      const canonical = chosen.toUpperCase();
      return canonical === 'MISS' ? 'MISS' : canonical.endsWith('.') ? canonical : canonical + '.';
    });
  }

  return combined.replace(/\s{2,}/g, ' ').trim();
};

/**
 * Cleans an existing full name string from duplicate titles or malformed salutations.
 */
export const cleanPatientName = (fullName = '') => {
  if (!fullName) return '';
  let str = fullName.toString().trim();

  while (MULTI_TITLE_REGEX.test(str)) {
    str = str.replace(MULTI_TITLE_REGEX, (match, t1, t2) => {
      const chosen = t1.toUpperCase() === 'MR' && t2.toUpperCase() !== 'MR' ? t2 : t1;
      const canonical = chosen.toUpperCase();
      return canonical === 'MISS' ? 'MISS' : canonical.endsWith('.') ? canonical : canonical + '.';
    });
  }

  return str.replace(/\s{2,}/g, ' ').trim();
};

/**
 * Sanitizes designation, firstName, middleName, and lastName to ensure:
 * - firstName/middleName/lastName never contain titles (e.g. "MR.")
 * - if firstName was accidentally a title (e.g. "MR."), recovers parts from middle/lastName
 */
export const sanitizePatientNames = (
  designation = '',
  firstName = '',
  lastName = '',
  middleName = ''
) => {
  let des = (designation || '').trim();
  let first = (firstName || '').trim();
  let middle = (middleName || '').trim();
  let last = (lastName || '').trim();

  if (TITLE_ONLY_REGEX.test(first)) {
    if (!des) des = first;
    const recovered = splitPatientFullName([middle, last].filter(Boolean).join(' '), des);
    first = recovered.firstName;
    middle = recovered.middleName;
    last = recovered.lastName;
    if (!des) des = recovered.designation;
  } else {
    while (TITLE_PREFIX_REGEX.test(first)) {
      const match = first.match(TITLE_PREFIX_REGEX);
      if (match && !des) des = match[1];
      first = first.replace(TITLE_PREFIX_REGEX, '').trim();
    }
  }

  while (TITLE_PREFIX_REGEX.test(middle)) {
    middle = middle.replace(TITLE_PREFIX_REGEX, '').trim();
  }
  if (TITLE_ONLY_REGEX.test(middle)) middle = '';

  while (TITLE_PREFIX_REGEX.test(last)) {
    last = last.replace(TITLE_PREFIX_REGEX, '').trim();
  }
  if (TITLE_ONLY_REGEX.test(last)) last = '';

  const normalizedDes = normalizeDesignation(des);
  const finalFullName = formatPatientFullName(normalizedDes, first, last, middle);

  return {
    designation: normalizedDes,
    firstName: first,
    middleName: middle,
    lastName: last,
    fullName: finalFullName,
  };
};
