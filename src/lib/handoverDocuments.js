export const HANDOVER_DOCUMENT_OPTIONS = ['Badge', 'SWP', 'LOP', 'KP']

const CANONICAL_BY_UPPER = {
  BADGE: 'Badge',
  SWP: 'SWP',
  LOP: 'LOP',
  KP: 'KP',
}

/**
 * Normalisasi daftar dokumen serah terima ke urutan baku:
 * Badge, SWP, LOP, KP.
 */
export function normalizeHandoverDocuments(documents, fallback = ['KP']) {
  const source = Array.isArray(documents) ? documents : []
  const seen = new Set()
  for (const doc of source) {
    const key = String(doc || '').trim().toUpperCase()
    if (CANONICAL_BY_UPPER[key]) {
      seen.add(CANONICAL_BY_UPPER[key])
    }
  }
  const ordered = HANDOVER_DOCUMENT_OPTIONS.filter((doc) => seen.has(doc))
  return ordered.length > 0 ? ordered : fallback
}

export function handoverDocumentsIncludeKp(documents) {
  return normalizeHandoverDocuments(documents, []).includes('KP')
}
