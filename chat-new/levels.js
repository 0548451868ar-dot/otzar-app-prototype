// The depth levels offered to the user next to the send button.
// Users see only the name, what they get and why it fits (the description), and the cost and the cost in diamonds — never model names.
// Everything the chat server needs (model, books to read) hangs off the level, so changing a model
// or a price is a one-line edit here.
//
// NOTE: model ids come from the standalone chat's model list; `books` and `diamonds` (= credits) are
// starting values to be agreed on.
// The credits are an ESTIMATE (1.12.2026): the store says about 5 questions per dollar; a package gives
// 200-240 credits per dollar (copper 2,000 for $10 … gold 16,000 for $67), so an average question ≈ 40-48 credits.
// 50 sources ≈ 45, and the depths keep the old 1 : 3 : 6 ratio → 135, 270. The real cost comes from the server.
export const LEVELS = [
  { id: 'fast',     name: '50 מקורות',  desc: 'תשובה מהירה על שאלה ממוקדת', time: 'הכי מהירה',  diamonds: 45, model: 'openai/gpt-5.6-luna',         books: 50 },
  { id: 'deep',     name: '200 מקורות', desc: 'תשובה רחבה שמשווה בין ספרים', time: 'לוקחת מעט יותר זמן', diamonds: 135, model: 'anthropic/claude-sonnet-5-5', books: 200 },
  { id: 'thorough', name: '400 מקורות', desc: 'העומק המלא, לנושא מורכב או למחקר', time: 'לוקחת זמן רב', diamonds: 270, model: 'anthropic/claude-opus-5-5',   books: 400 },
];
export const DEFAULT_LEVEL = 'fast';

// The user's remaining diamonds (placeholder until the chat server returns the real balance).
export const SAMPLE_BALANCE = 1587; // as in the store's example: 1,587 of 2,000
// The diamonds the package gave for the month (placeholder until the server returns it): the "used 80% / 95%" notices are measured against it.
export const SAMPLE_QUOTA = 2000; // the copper package
