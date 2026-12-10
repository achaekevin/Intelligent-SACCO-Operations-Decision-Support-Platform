const BLOCKED_PLACEHOLDER_IDS = new Set([
  '1234567',
  '12345678',
  '123456789',
  '01234567',
  '23456789',
  '34567890',
  '7654321',
  '87654321',
  '98765432',
  '987654321',
]);

const BLOCKED_PLACEHOLDER_PINS = new Set([
  'A000000000A',
  'A012345678Z',
  'A012345678X',
  'A123456789B',
  'A123456789Z',
  'A987654321Z',
  'A987654321K',
]);

function maxMonotonicDigitRun(digits) {
  if (!digits || digits.length < 2) return digits?.length || 0;
  let longest = 1;
  let asc = 1;
  let desc = 1;
  for (let i = 1; i < digits.length; i += 1) {
    const prev = digits.charCodeAt(i - 1);
    const curr = digits.charCodeAt(i);
    if (curr - prev === 1) {
      asc += 1;
    } else {
      asc = 1;
    }
    if (prev - curr === 1) {
      desc += 1;
    } else {
      desc = 1;
    }
    if (asc > longest) longest = asc;
    if (desc > longest) longest = desc;
  }
  return longest;
}

function hasFakeDigitPattern(digits, { minMonotonicRun = 7, minDistinctDigits = 4 } = {}) {
  if (/(\d)\1{4,}/.test(digits)) {
    return 'Number cannot contain 5 or more repeated identical digits in a row.';
  }
  if (/^(\d{1,4})\1+$/.test(digits)) {
    return 'Number cannot consist of a repeating sequence pattern.';
  }
  if (/^(\d)\1(\d)\2(\d)\3/.test(digits)) {
    return 'Number appears to use repeating paired digits and is not valid.';
  }
  if (new Set(digits.split('')).size < minDistinctDigits) {
    return `Number lacks sufficient digit variation (requires at least ${minDistinctDigits} distinct digits).`;
  }
  if (maxMonotonicDigitRun(digits) >= minMonotonicRun) {
    return 'Sequential ascending or descending digit patterns are not allowed.';
  }
  return null;
}

export function normalizeKenyanNationalId(value) {
  return String(value ?? '').replace(/\s+/g, '').trim();
}

export function normalizeKenyanKraPin(value) {
  return String(value ?? '').replace(/\s+/g, '').trim().toUpperCase();
}

export function validateKenyanNationalId(value) {
  const clean = normalizeKenyanNationalId(value);
  if (!clean) {
    return { valid: false, normalized: clean, message: 'Kenyan National ID number is required.' };
  }
  if (!/^\d+$/.test(clean)) {
    return {
      valid: false,
      normalized: clean,
      message: 'Kenyan National ID must contain numeric digits only (no letters or symbols).',
    };
  }
  if (clean.length < 7) {
    return {
      valid: false,
      normalized: clean,
      message: 'Kenyan National ID cannot be less than 7 digits (standard Kenyan IDs are 7 to 9 digits).',
    };
  }
  if (clean.length > 9) {
    return {
      valid: false,
      normalized: clean,
      message: 'Kenyan National ID cannot exceed 9 digits.',
    };
  }
  if (clean.startsWith('0')) {
    return {
      valid: false,
      normalized: clean,
      message: 'Kenyan National ID number cannot begin with 0.',
    };
  }
  if (BLOCKED_PLACEHOLDER_IDS.has(clean)) {
    return {
      valid: false,
      normalized: clean,
      message: 'Sequential placeholder National ID numbers are not accepted. Enter your real Kenyan ID.',
    };
  }

  const patternFailure = hasFakeDigitPattern(clean, { minMonotonicRun: 7, minDistinctDigits: 4 });
  if (patternFailure) {
    return {
      valid: false,
      normalized: clean,
      message: `Invalid Kenyan National ID: ${patternFailure}`,
    };
  }

  return { valid: true, normalized: clean, message: null };
}

export function validateKenyanKraPin(value) {
  const clean = normalizeKenyanKraPin(value);
  if (!clean) {
    return { valid: false, normalized: clean, message: 'Kenyan KRA PIN is required.' };
  }
  if (clean.length < 11) {
    return {
      valid: false,
      normalized: clean,
      message: 'Kenyan KRA PIN cannot be less than 11 characters (letter A, 9 digits, and ending letter, e.g. A014982736K).',
    };
  }
  if (clean.length > 11) {
    return {
      valid: false,
      normalized: clean,
      message: 'Kenyan KRA PIN must be exactly 11 characters (e.g. A014982736K).',
    };
  }
  if (clean[0] !== 'A') {
    return {
      valid: false,
      normalized: clean,
      message: "Individual Kenyan KRA PIN must start with the letter 'A' followed by 9 digits and an ending letter.",
    };
  }

  const middleDigits = clean.slice(1, 10);
  if (!/^\d{9}$/.test(middleDigits)) {
    return {
      valid: false,
      normalized: clean,
      message: 'Kenyan KRA PIN must contain 9 numeric digits after the starting letter A (e.g. A014982736K).',
    };
  }
  if (!/^[A-Z]$/.test(clean[10])) {
    return {
      valid: false,
      normalized: clean,
      message: 'Kenyan KRA PIN must end with an uppercase check letter (A-Z).',
    };
  }
  if (BLOCKED_PLACEHOLDER_PINS.has(clean)) {
    return {
      valid: false,
      normalized: clean,
      message: 'Placeholder KRA PIN numbers are not accepted. Enter your real Kenyan KRA PIN.',
    };
  }

  const patternFailure = hasFakeDigitPattern(middleDigits, { minMonotonicRun: 6, minDistinctDigits: 4 });
  if (patternFailure) {
    return {
      valid: false,
      normalized: clean,
      message: `Invalid Kenyan KRA PIN: ${patternFailure}`,
    };
  }

  return { valid: true, normalized: clean, message: null };
}

export function validateIdentityPair(nationalId, kraPin) {
  const idCheck = validateKenyanNationalId(nationalId);
  const kraCheck = validateKenyanKraPin(kraPin);
  if (!idCheck.valid || !kraCheck.valid) {
    return { valid: false, message: idCheck.message || kraCheck.message };
  }
  const kraDigits = kraCheck.normalized.slice(1, 10);
  if (idCheck.normalized.length >= 7 && kraDigits.includes(idCheck.normalized)) {
    return {
      valid: false,
      message: 'Kenyan KRA PIN should not simply embed your National ID number. Enter your actual KRA PIN.',
    };
  }
  return { valid: true, message: null };
}
