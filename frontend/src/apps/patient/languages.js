/**
 * The six languages, for the pickers.
 *
 * The triage engine's own list comes from /api/triage/config; this copy lets
 * the welcome screen show a picker before the network has answered.
 */
export const LANGUAGES = [
  { code: 'en', native_name: 'English', english: 'English', speech_tag: 'en-IN', glyph: 'Aa' },
  { code: 'ta', native_name: 'தமிழ்', english: 'Tamil', speech_tag: 'ta-IN', glyph: 'த' },
  { code: 'ml', native_name: 'മലയാളം', english: 'Malayalam', speech_tag: 'ml-IN', glyph: 'മ' },
  { code: 'kn', native_name: 'ಕನ್ನಡ', english: 'Kannada', speech_tag: 'kn-IN', glyph: 'ಕ' },
  { code: 'te', native_name: 'తెలుగు', english: 'Telugu', speech_tag: 'te-IN', glyph: 'తె' },
  { code: 'hi', native_name: 'हिन्दी', english: 'Hindi', speech_tag: 'hi-IN', glyph: 'अ' },
]

export const INDIC = new Set(['ta', 'ml', 'kn', 'te', 'hi'])
