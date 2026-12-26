/**
 * Canonical store/branch matching helpers that strictly preserve brand separation
 * across multi-brand cities:
 *   - MG Road:        G.MG Road / SG MG Road (718)   vs  BB MG Road / Brides Berry MG Road (155)
 *   - Edappally:      G-Edappally / SG Edappally (702) vs Z-Edapally1 / Zorucci Edappally (144)
 *   - Edappal:        G.Edappal / SG Edappal (707)   vs  Z- Edappal / Zorucci Edappal (100)
 *   - Perinthalmanna: G.Perinthalmanna (709)         vs  Z.Perinthalmanna (133)
 *   - Kottakkal:      G.Kottakkal (711)              vs  Z.Kottakkal (122)
 */

export const MULTI_BRAND_CITIES = new Set([
  'edappally',
  'edappal',
  'perinthalmanna',
  'kottakkal',
  'mg road',
]);

export function escapeRegex(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extracts explicit brand token from a store/branch/department name.
 * Returns 'bb' | 'z' | 'sg' | 'none'.
 */
export function extractStoreBrand(rawName) {
  const s = String(rawName || '').trim().toLowerCase();
  if (!s) return 'none';

  // Brides Berry (BB)
  if (
    /brides\s*berry|bridesberry/i.test(s) ||
    /^(?:b|bb)[\.\-\s]/i.test(s) ||
    /^bb(?=[a-z])/i.test(s) ||
    /^bb$/i.test(s)
  ) {
    return 'bb';
  }

  // Zorucci (Z / ZR)
  if (
    /zor+uc+i|or+uc+i/i.test(s) ||
    /^(?:z|zr)[\.\-\s]/i.test(s) ||
    /^z(?:edap|perin|kottak)/i.test(s) ||
    /^(?:z|zr)$/i.test(s)
  ) {
    return 'z';
  }

  // Suitor Guy / Grooms (SG / G)
  if (
    /suitor\s*guy|suitor|grooms|\bguy\b/i.test(s) ||
    /^(?:sg|g)[\.\-\s]/i.test(s) ||
    /^(?:sg|g)(?:edap|triv|tvm|kott|perum|thris|chav|cali|kozh|va[dt]a|manj|pala|kalp|kann|mg\s*road|mgroad)/i.test(s) ||
    /^(?:sg|g)$/i.test(s)
  ) {
    return 'sg';
  }

  return 'none';
}

/**
 * Normalizes the city/location portion of a store/branch string, strictly
 * separating Edappally vs Edappal and canonicalizing common spelling variants.
 */
export function canonicalCity(rawName) {
  const s = String(rawName || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (!s) return '';

  // Strip leading brand prefixes (longest first so 'zorucci'/'grooms'/'brides berry' match before 'z'/'g'/'b')
  let clean = s
    .replace(/^(?:(?:brides\s*berry|bridesberry|suitor\s*guy|zor+uc+i|or+uc+i|grooms|sg|zr|bb|g|z|b)[\.\-\s]*)+/i, '')
    .replace(/\b(?:brides\s*berry|bridesberry|suitor\s*guy|zor+uc+i|or+uc+i|grooms)\b/gi, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\d+$/g, '')
    .trim();

  if (!clean) return '';

  // Canonical city rules (order matters: edappally BEFORE edappal!)
  if (/\bedap{1,3}a?l{1,3}[yi]\b/.test(clean) || /^edap{1,3}a?l{1,3}[yi]/.test(clean)) return 'edappally';
  if (/\bedap{1,3}a?l\b/.test(clean)) return 'edappal';
  if (/\bperinthalman+a\b|\bpma\b/.test(clean)) return 'perinthalmanna';
  if (/\bkotta?k+a?l\b|\bktk\b|\bktkl\b/.test(clean)) return 'kottakkal';
  if (/\bkottayam\b|\bktym\b/.test(clean)) return 'kottayam';
  if (/\bperumbavo*u*r\b|\bpbvr\b/.test(clean)) return 'perumbavoor';
  if (/\bth?riss?ur\b|\btsr\b/.test(clean)) return 'thrissur';
  if (/\bchavakka?d\b|\bcvnd\b/.test(clean)) return 'chavakkad';
  if (/\b(?:calicut|kozhikode|clct)\b/.test(clean)) return 'calicut';
  if (/\bva[dt]akara\b|\bvdkra\b/.test(clean)) return 'vadakara';
  if (/\bmanjer[yi]\b/.test(clean)) return 'manjeri';
  if (/\bpalakka?d\b|\bpkd\b|\bplkd\b/.test(clean)) return 'palakkad';
  if (/\bkalpet+a\b/.test(clean)) return 'kalpetta';
  if (/\bkannur\b|\bknr\b/.test(clean)) return 'kannur';
  if (/\bmg\s*road\b|\bmgroad\b|\bmgrd\b|\bmg\s*ro\b/.test(clean)) return 'mg road';
  if (/\b(?:trivandrum|thiruvananthapuram|tvm)\b/.test(clean)) return 'trivandrum';
  if (/\bkollam\b/.test(clean)) return 'kollam';
  if (/\bdappr\b|\bdapper\b|\bcrsrootments\b/.test(clean)) return 'dappr squad';
  if (/\boffice\b/.test(clean)) return 'office';
  if (/\bproduction\b/.test(clean)) return 'production';
  if (/\bwarehouse\b/.test(clean)) return 'warehouse';

  return clean;
}

/**
 * Returns a brand-preserving canonical store key: `${brand}:${city}`.
 * Examples:
 *   "BB MG Road"          -> "bb:mg road"
 *   "Brides Berry MG Road"-> "bb:mg road"
 *   "G.MG Road"           -> "sg:mg road"
 *   "SG MG Road"          -> "sg:mg road"
 *   "Z-Edapally1"         -> "z:edappally"
 *   "Zorucci Edappally"   -> "z:edappally"
 *   "G-Edappally"         -> "sg:edappally"
 *   "Z- Edappal"          -> "z:edappal"
 *   "G.Edappal"           -> "sg:edappal"
 *   "MG Road"             -> "none:mg road"
 */
export function canonicalStoreKey(rawName) {
  const brand = extractStoreBrand(rawName);
  const city = canonicalCity(rawName);
  if (!city) return brand === 'none' ? '' : `${brand}:`;
  return `${brand}:${city}`;
}

/**
 * Strict store equivalence check that NEVER mixes brands across multi-brand cities.
 * For single-brand cities (e.g., Thrissur, Calicut, Kottayam, Kannur), an unbranded
 * string ("Thrissur") can match "G.Thrissur", while for multi-brand cities
 * (MG Road, Edappally, Edappal, Perinthalmanna, Kottakkal), brands MUST match strictly.
 */
export function areStoresSameBrandAndCity(storeA, storeB) {
  if (!storeA || !storeB) return false;
  const aTrim = String(storeA).trim().toLowerCase();
  const bTrim = String(storeB).trim().toLowerCase();
  if (aTrim === bTrim) return true;

  const brandA = extractStoreBrand(storeA);
  const brandB = extractStoreBrand(storeB);
  const cityA = canonicalCity(storeA);
  const cityB = canonicalCity(storeB);

  if (!cityA || !cityB || cityA !== cityB) return false;

  // Conflicting explicit brands NEVER match
  if (brandA !== 'none' && brandB !== 'none' && brandA !== brandB) return false;

  // For multi-brand cities, NEVER allow unbranded ('none') to match a branded store
  if (MULTI_BRAND_CITIES.has(cityA) && brandA !== brandB) return false;

  return true;
}

/**
 * Generates brand-safe string aliases for a Branch.workingBranch (never unbranded
 * city names for multi-brand cities!).
 */
export function getBrandAwareStoreAliases(workingBranch, locCode = '') {
  const aliases = new Set();
  if (workingBranch) {
    const wb = String(workingBranch).trim();
    aliases.add(wb);
    aliases.add(wb.toLowerCase());
    if (/^g\./i.test(wb)) aliases.add(wb.replace(/^g\./i, 'G-'));
    if (/^g\-/i.test(wb)) aliases.add(wb.replace(/^g\-/i, 'G.'));
    if (/^z\./i.test(wb)) aliases.add(wb.replace(/^z\./i, 'Z-'));
    if (/^z\-/i.test(wb)) aliases.add(wb.replace(/^z\-/i, 'Z.'));
  }
  if (locCode) {
    aliases.add(String(locCode).trim());
  }
  return Array.from(aliases);
}

/**
 * Resolves a store identifier (_id, locCode, exact workingBranch, or canonical brand+city)
 * against a list of Branch documents without cross-brand collisions.
 */
export function resolveBranchFromStoreInput(input, branches = []) {
  if (!input || !Array.isArray(branches) || branches.length === 0) return null;
  const raw = String(input).trim();
  const rawLower = raw.toLowerCase();

  // 1. Exact _id or locCode match
  const byIdOrCode = branches.find(
    (b) => (b._id && String(b._id) === raw) || (b.locCode && String(b.locCode).trim() === raw)
  );
  if (byIdOrCode) return byIdOrCode;

  // 2. Exact case-insensitive workingBranch / branchName match
  const byExactName = branches.find(
    (b) =>
      (b.workingBranch && b.workingBranch.trim().toLowerCase() === rawLower) ||
      (b.branchName && b.branchName.trim().toLowerCase() === rawLower)
  );
  if (byExactName) return byExactName;

  // 3. Brand-safe canonical match
  return (
    branches.find((b) => areStoresSameBrandAndCity(b.workingBranch || b.branchName || '', raw)) ||
    null
  );
}
