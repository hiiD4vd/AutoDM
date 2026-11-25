// Case-insensitive whole-word / whole-phrase keyword matching.
// "send me the GUIDE please" matches "guide"; "guidebook" does not.
// An empty keyword list matches any comment.

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function matchesKeyword(text, keywords) {
  if (!keywords || keywords.length === 0) return true;
  if (!text) return false;
  return keywords.some((kw) => {
    const words = kw.trim().split(/\s+/).filter(Boolean).map(escapeRegex);
    if (words.length === 0) return false;
    // \p{L}\p{N} boundaries so emoji/punctuation around the word still count, but letters don't.
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])${words.join('\\s+')}(?![\\p{L}\\p{N}_])`, 'iu');
    return re.test(text);
  });
}
