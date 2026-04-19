import { WAKE_PHRASE, WAKE_PHRASE_VARIANTS } from '../shared/constants';

/**
 * Check if a transcript contains the wake phrase.
 * Uses fuzzy matching to handle STT variations.
 */
export function containsWakePhrase(transcript: string): boolean {
  const normalized = transcript.toLowerCase().trim();

  // Exact match on any variant
  for (const variant of WAKE_PHRASE_VARIANTS) {
    if (normalized.includes(variant)) return true;
  }

  const words = normalized.split(/\s+/);

  // Fuzzy match: 2-word sliding window
  for (let i = 0; i < words.length - 1; i++) {
    const twoWords = `${words[i]} ${words[i + 1]}`;
    if (levenshteinDistance(twoWords, WAKE_PHRASE) <= 3) return true;
  }

  // Fuzzy match: 3-word sliding window (e.g. "fee a buy")
  for (let i = 0; i < words.length - 2; i++) {
    const threeWords = `${words[i]} ${words[i + 1]} ${words[i + 2]}`;
    if (levenshteinDistance(threeWords, WAKE_PHRASE) <= 3) return true;
  }

  // Phonetic prefix heuristic: a word starting with f/ph/fi/vi/th/si
  // followed by "buy", "by", or "buying" is very likely the wake phrase
  const buyVariants = ['buy', 'by', 'bi', 'buying'];
  const prefixPattern = /^(ph|fi|vi|th|si|f)/;
  for (let i = 0; i < words.length - 1; i++) {
    if (prefixPattern.test(words[i]) && buyVariants.includes(words[i + 1])) {
      return true;
    }
  }

  return false;
}

/**
 * Extract the command portion after the wake phrase from a transcript.
 * E.g., "Phia buy some AirPods" → "some AirPods"
 */
export function extractCommandAfterWake(transcript: string): string | null {
  const normalized = transcript.toLowerCase().trim();

  // Check exact variant matches first
  for (const variant of WAKE_PHRASE_VARIANTS) {
    const idx = normalized.indexOf(variant);
    if (idx !== -1) {
      const after = transcript.slice(idx + variant.length).trim();
      return after.length > 0 ? after : null;
    }
  }

  // Fallback: find the "buy"/"by"/"buying" word and return everything after it
  const words = normalized.split(/\s+/);
  const buyVariants = ['buy', 'by', 'bi', 'buying'];
  const prefixPattern = /^(ph|fi|vi|th|si|f)/;
  for (let i = 0; i < words.length - 1; i++) {
    if (prefixPattern.test(words[i]) && buyVariants.includes(words[i + 1])) {
      // Return everything after the "buy" word using original transcript casing
      const originalWords = transcript.trim().split(/\s+/);
      const after = originalWords.slice(i + 2).join(' ').trim();
      return after.length > 0 ? after : null;
    }
  }

  return null;
}

/**
 * Ensure the command starts with the correct wake phrase "Phia Buy".
 * If the first two words are not "Phia Buy" (or close variants), prepend it.
 * If the first two words are a misheard variant, replace them with "Phia Buy".
 */
export function ensureCorrectWakePhrase(transcript: string): string {
  const trimmed = transcript.trim();
  if (trimmed.length === 0) return 'Phia Buy';

  const lower = trimmed.toLowerCase();
  const words = lower.split(/\s+/);

  // Check if it already starts with an exact variant
  for (const variant of WAKE_PHRASE_VARIANTS) {
    if (lower.startsWith(variant)) {
      // Replace the variant with correct "Phia Buy" preserving the rest
      const rest = trimmed.slice(variant.length).trim();
      return rest ? `Phia Buy ${rest}` : 'Phia Buy';
    }
  }

  // Check if first two words are close to "phia buy" via fuzzy matching
  if (words.length >= 2) {
    const firstTwo = `${words[0]} ${words[1]}`;
    const distance = levenshteinDistance(firstTwo, WAKE_PHRASE);

    // If close enough (distance <= 3), replace with correct wake phrase
    if (distance <= 3) {
      const rest = words.slice(2).join(' ');
      return rest ? `Phia Buy ${rest}` : 'Phia Buy';
    }

    // Check phonetic pattern: word starting with f/ph/fi/vi/th/si followed by "buy/by/bi/buying"
    const prefixPattern = /^(ph|fi|vi|th|si|f)/;
    const buyVariants = ['buy', 'by', 'bi', 'buying'];
    if (prefixPattern.test(words[0]) && buyVariants.includes(words[1])) {
      const rest = words.slice(2).join(' ');
      return rest ? `Phia Buy ${rest}` : 'Phia Buy';
    }
  }

  // First two words don't match any pattern - prepend "Phia Buy"
  return `Phia Buy ${trimmed}`;
}

/**
 * Simple Levenshtein distance for fuzzy matching.
 */
function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b[i - 1] === a[j - 1]) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[b.length][a.length];
}
