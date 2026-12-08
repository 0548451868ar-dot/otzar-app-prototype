// The chat's language. It follows the program's language: the program tells the chat (the "otzar:set-lang" event, or ?lang=en in the address);
// in this demo the program's language menu at the top of the screen switches it too. Hebrew is the default.
// In English the chat is left-to-right and every interface text is translated here, as the chat is drawn (a watcher on the page):
// a text that is exactly one of the chat's own strings (or one of the patterns below, with numbers) is replaced. The books' quotations,
// the books' names and the person's own questions are never touched.
const KEY = 'otzar-lang';
const params = new URLSearchParams(location.search);
export const LANG = (() => {
  const q = params.get('lang');
  if (q) { try { localStorage.setItem(KEY, q === 'en' ? 'en' : 'he'); } catch {} return q === 'en' ? 'en' : 'he'; }
  try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'he'; } catch { return 'he'; }
})();
export const isEn = LANG === 'en';
export function setLang(lang) { // the program switches the language: the chat is drawn again in it
  try { localStorage.setItem(KEY, lang === 'en' ? 'en' : 'he'); } catch {}
  const u = new URL(location.href); u.searchParams.delete('lang'); location.replace(u.href);
}
document.addEventListener('otzar:set-lang', e => setLang(e.detail?.lang));

const D = {
  // header, home, launcher
  'שיחה עם האוצר': 'Chat with Otzar', 'שיחה עם': 'Chat with', 'האוצר': 'Otzar', 'שיחה עם הספרים': 'Chat with the books', 'הספרים': 'the books', "פתיחת הצ'אט: שיחה עם הספרים": 'Open the chat: Chat with the books', 'חזרה לשיחה עם הספרים': 'Back to Chat with the books', 'כדי להתחיל לשוחח עם הספרים, יש להתחבר לחשבון.': 'To start chatting with the books, sign in to your account.', 'שיחה חדשה': 'New chat',
  'מה עונים 168,000 ספרים?': 'What do 168,000 books answer?', 'לכל תשובה יש מקור.': 'Every answer has a source.',
  'שאלו בשפה חופשית וקבלו תשובות מתוך ספרי האוצר, עם הפניות ישירות למקורות.': 'Ask in your own words and get answers from the Otzar books, with direct references to the sources.',
  'צריכים רעיון? הציגו דוגמה': 'Need an idea? Show an example', 'לאחרונה': 'Recent',
  'חזרה לשיחה חדשה': 'Back to a new chat', "חזרה לעמוד הבית של הצ'אט": 'Back to the chat home', 'לעמוד הבית': 'Home',
  'היסטוריית שיחות': 'Chat history', 'היסטוריה': 'History', 'עוד פעולות': 'More actions', "סגירת הצ'אט": 'Close the chat', 'סגירה': 'Close',
  "פתיחת הצ'אט: שיחה עם האוצר": 'Open the chat: Chat with Otzar', "פתיחת הצ'אט (ממוזער)": 'Open the chat (minimized)',
  'הגדלה': 'Enlarge', 'מזעור': 'Minimize', 'הגדלה לחלון': 'Enlarge to a window', 'הקטנה לצד': 'Shrink to the side',
  'הקטנה לצד המסך': 'Shrink to the side of the screen', 'החזרת הכפתור לפינה': 'Bring the button back to the corner', 'החזרת הכפתור': 'Bring the button back',
  'הצגת הכפתור בפינה': 'Show the button in the corner', 'הקטנת הכפתור לצד': 'Shrink the button to the side',
  'הכפתור יחזור לפינה כשתסגרו את הצ׳אט': 'The button will return to the corner when you close the chat',
  'כשתסגרו את הצ׳אט, הכפתור יהיה לשונית קטנה בצד': 'When you close the chat, the button becomes a small tab at the side',
  'גררו כדי להזיז את החלון · לחיצה כפולה מחזירה למרכז': 'Drag to move the window · double-click to centre it',
  'אפשר להזיז את החלון בגרירת הכותרת, ולשנות את גודלו מהפינה התחתונה': 'Drag the title to move the window, and resize it from the bottom corner',
  'הרחבה לגובה מלא': 'Full height', 'חלונית קטנה': 'Small panel', 'שינוי רוחב החלונית': 'Resize the panel width', 'שינוי גובה החלונית': 'Resize the panel height', 'שינוי רוחב וגובה החלונית': 'Resize the panel',
  // the question box
  'שאלו שאלה…': 'Ask a question…', 'שאלו שאלת המשך…': 'Ask a follow-up…', 'התשובה בהכנה…': 'Preparing the answer…', 'או כתבו את השאלה מחדש…': 'Or write the question again…',
  'שאלת המשך': 'Follow-up question', 'עומק התשובה': 'Answer depth', 'שליחה': 'Send', 'היקף החיפוש': 'Search scope', 'התשובה בהכנה': 'Preparing the answer',
  'בכל הספרים': 'All books', 'ברשימה נוכחית': 'Current list', 'במסומנים': 'Marked books', 'בספר זה': 'This book',
  'מהם המקורות לדין ביטול חמץ?': 'What are the sources for nullifying chametz?', 'מה נאמר על מידת הענווה בספרי המוסר?': 'What do the musar books say about humility?',
  'מה פירש הרמב״ן בפרשת בראשית על בריאת האדם?': 'How does the Ramban explain the creation of man in Bereshit?', 'מהי המחלוקת בנושא הדלקת נרות חנוכה?': 'What is the dispute about lighting Chanukah candles?',
  'הרחב עוד בנושא: ': 'Tell me more about: ', 'הרחב עוד בנושא:': 'Tell me more about:',
  // the loader
  'מבין את השאלה': 'Understanding the question', 'מחפש על זה בספרים': 'Searching the books', 'מנסח': 'Writing', 'קורא את השאלה…': 'Reading the question…',
  'מחפש בספרים…': 'Searching the books…', 'בוחר את המקורות הרלוונטיים…': 'Choosing the relevant sources…', 'מנסח את התשובה…': 'Writing the answer…',
  'קורא את המקורות שנבחרו': 'Reading the chosen sources', 'מחבר את המקורות לתשובה אחת': 'Bringing the sources into one answer', 'בוחר ציטוטים מתאימים': 'Choosing fitting quotations',
  'מסדר את התשובה בפסקאות': 'Arranging the answer in paragraphs', 'עצירה': 'Stop', 'המשך': 'Continue', 'חיפוש:': 'Search:', 'נמצאו': 'found', 'מחפש': 'Searching',
  'מנסח תשובה…': 'Writing the answer…', 'מצב הדגמה · קורא את השאלה…': 'Demo mode · reading the question…',
  // the answer
  'בתשובה זו נעשה שימוש ב-': 'This answer uses ', 'הספרים הבאים:': 'the following books:', 'פתח ברשימת הספרים': 'Open in the book list', 'סיכום התשובה': 'Answer summary',
  'הרחב עוד בנושא': 'Tell me more', 'כמות הקרדיטים להמחשה בלבד ומבוססת על ממוצע. מכיוון שהעלות תלויה בתוכן השאלה, יתכנו חריגות.': 'The credit figures are illustrative only and based on an average. Since the cost depends on the content of the question, there may be exceptions.', 'העמק והרחב עוד': 'Go deeper and wider', 'תשובה מהירה על שאלה ממוקדת': 'A quick answer to a focused question', 'תשובה רחבה שמשווה בין ספרים': 'A wider answer that compares books', 'העומק המלא, לנושא מורכב או למחקר': 'The full depth, for a complex subject or research', 'הכי מהירה': 'The quickest', 'לוקחת מעט יותר זמן': 'Takes a little longer', 'לוקחת זמן רב': 'Takes a long time', 'נותרו לך שלושה ימים לניצול הקרדיטים החודשיים': "You have three days left to use this month's credits", 'נותרו לך יומיים לניצול הקרדיטים החודשיים': "You have two days left to use this month's credits", 'נותר לך יום אחד לניצול הקרדיטים החודשיים': "You have one day left to use this month's credits", 'היום הוא היום האחרון לניצול הקרדיטים החודשיים': "Today is the last day to use this month's credits", 'נסה שוב': 'Try again', 'המשך: תשובה מורחבת על אותו נושא': 'Continue: a fuller answer on the same subject', 'נסה שוב: התשובה תוחלף בחדשה': 'Try again: the answer will be replaced',
  'התשובה מנוסחת אוטומטית על סמך המקורות באוצר החכמה בלבד.': 'The answer is written automatically, from the sources in Otzar HaChochma only.',
  'היא אינה תחליף לעיון במקורות. יש לאמת את הדברים, ובפרט בהלכה למעשה.': 'It is no substitute for studying the sources. Check what it says, especially in practical halacha.',
  'תשובה זו נוצרה על ידי בינה מלאכותית (AI) ועלולה לטעות': 'This answer was made by artificial intelligence (AI) and may be wrong',
  'יש לבדוק אותה היטב מול המקורות. אין להסתמך עליה להלכה - לשאלות הלכה יש לפנות לרב.': 'Check it carefully against the sources. Do not rely on it for halacha; ask a rabbi.',
  'מה נעשה בדרך': 'How it got there', 'שניות': 'seconds', 'מקורות': 'Sources', 'ספרים': 'books', 'צוטטו': 'cited', 'חיפוש אחד': 'One search', 'חיפושים': 'searches', 'ספרים נמצאו': 'books found',
  'לא נמצאו תשובות בספרים': 'No answers were found in the books', 'נסו לנסח את השאלה אחרת, או להרחיב את החיפוש לכל הספרים.': 'Try asking differently, or widen the search to all the books.',
  'ללא מקורות מהספרים': 'Without sources from the books', 'לא נמצאו תשובות': 'No answers found', 'לא הצלחנו לטעון את פרטי הספרים מהקטלוג.': 'The book details could not be loaded from the catalogue.',
  'התכוונת ל': 'Did you mean ', 'לא, לחפש כמו שכתבתי': 'No, search what I wrote',
  'הספרים שמהם נבנתה התשובה': 'The books the answer was built from', 'עריכת התשובה': 'Edit the answer', 'פעולות על התשובה': 'Answer actions', 'העתקה': 'Copy', 'שיתוף': 'Share',
  'הדפסה': 'Print', 'ייצוא ל-PDF': 'Export to PDF', 'ייצוא ל-Word': 'Export to Word', 'עריכה': 'Edit', 'העתקת השאלה': 'Copy the question', 'מה הצ\'אט עושה': 'What the chat is doing', "מה הצ'אט עושה": 'What the chat is doing',
  'הסרת המקור מהטקסט': 'Remove the source from the text', 'השינויים נשמרו': 'Changes saved', 'התשובה הועתקה לשיתוף': 'The answer was copied for sharing',
  'בחלון ההדפסה בחרו "שמירה כ-PDF"': 'In the print window choose "Save as PDF"', 'קובץ Word ירד למחשב': 'A Word file was downloaded', 'הפעולה לא הצליחה': 'That did not work',
  'פתיחה בחלון חדש': 'Open in a new window', 'פתיחת הספר': 'Open the book', 'לחיצה כפולה לפתיחת הספר': 'Double-click to open the book', 'גזיר': 'Clip', 'טקסט': 'Text',
  'השאלה הועתקה': 'Question copied', 'ההעתקה לא הצליחה': 'Copying did not work', 'העתק': 'Copy', 'הועתק': 'Copied', 'קנה עוד': 'Buy more', 'פותח את רכישת הקרדיטים': 'Opening the credits purchase', 'לחנות': 'To the store', 'פותח את החנות': 'Opening the store', 'נגמרו לך הקרדיטים': 'You are out of credits', 'המנוי שלך הסתיימה': 'Your subscription has ended', 'הקרדיטים במנוי שלך נגמרו': 'Your subscription credits have run out', 'אין מספיק קרדיטים לעומק החיפוש שנבחר': 'Not enough credits for the chosen search depth', 'הקרדיטים החינמיים שלך נגמרו': 'Your free credits have run out', "להמשך השימוש בצ'אט ניתן לרכוש מנוי.": 'To keep using the chat, you can buy a subscription.', 'פג תוקף המנוי שלך': 'Your subscription has expired', "להמשך השימוש בצ'אט יש לחדש את המנוי.": 'To keep using the chat, renew your subscription.', 'לרכישת קרדיטים': 'Buy credits', 'להרחבת המנוי': 'Extend your subscription', 'לא נותרו מספיק קרדיטים לשאלה נוספת': 'Not enough credits left for another question', 'לא נותרו מספיק קרדיטים חינמיים לשאלה נוספת': 'Not enough free credits left for another question', 'לרכישת מנוי': 'Buy a subscription', 'לחידוש המנוי': 'Renew the subscription', 'החנות נפתחת בלשונית חדשה': 'The store opens in a new tab', 'יתרת הקרדיטים': 'Credit balance', 'יתרת קרדיטים': 'Credits', 'כדי להתחיל לשוחח עם האוצר, יש להתחבר לחשבון.': 'To start chatting with the Otzar, sign in to your account.', 'מעבר להתחברות לאוצר החכמה': 'Going to the Otzar HaChochma sign-in', 'כדי לשוחח עם האוצר, צריך להתחבר': 'To chat with the Otzar, please sign in', 'התחברו לאוצר החכמה, והשיחה תיפתח.': 'Sign in to Otzar HaChochma and the chat will open.', 'התחברות': 'Sign in', 'פותח את ההתחברות לאוצר החכמה': 'Opening the Otzar HaChochma sign-in', 'המנוי הסתיימה': 'The subscription has ended', 'נגמרו הקרדיטים החינמיים': 'Your free credits are used up', 'כדי להמשיך לשאול, צריך מנוי': 'To keep asking, you need a subscription', 'כדי להמשיך לשאול, צריך לחדש את המנוי': 'To keep asking, renew your subscription',
  'אישור': 'OK', 'ביטול': 'Cancel', 'שמירה': 'Save', 'מחיקה': 'Delete', 'שינוי שם': 'Rename', 'עוד': 'More',
  // history
  'חזרה לשיחה': 'Back to the chat', 'חזרה לשיחה עם האוצר': 'Back to Chat with Otzar', 'חזרה': 'Back', 'חיפוש בשיחות': 'Search chats', 'חיפוש בשיחות…': 'Search chats…', 'חיפוש': 'Search',
  'היום': 'Today', 'אתמול': 'Yesterday', 'השבוע': 'This week', 'ישן יותר': 'Older', 'עוד אין שיחות. כשתשאלו שאלה, היא תישמר כאן.': 'No chats yet. When you ask a question, it is kept here.',
  'לא נמצאו שיחות שמתאימות לחיפוש.': 'No chats match the search.', 'עוד פעולות לשיחה': 'More actions for the chat', 'השיחה נמחקה': 'Chat deleted', 'התשובה הזו כבר לא שמורה בדפדפן': 'This answer is no longer kept in the browser',
  'לחיצה כפולה לשינוי שם השיחה': 'Double-click to rename the chat', 'שם השיחה': 'Chat name', 'מחיקת השיחה': 'Delete the chat', 'חיפוש בצ’אט': 'Search in the chat',
  'התוצאה הבאה': 'Next result', 'התוצאה הקודמת': 'Previous result', 'סגירת החיפוש': 'Close the search', 'אין תוצאות': 'No results',
  // settings
  'הגדרות מתקדמות': 'Advanced settings', 'כמה לקרוא': 'How much to read', 'כמה מקורות לכלול בתשובה': 'How many sources to include',
  'יותר מקורות מרחיבים את התשובה, אבל גם מאטים אותה ועולים יותר קרדיטים': 'More sources widen the answer, but make it slower and cost more credits',
  'כמה טקסט לשלוח סה"כ': 'How much text to send in all', 'תקרה לכל החומר שנשלח למודל כדי לכתוב את התשובה': 'A ceiling for all the material sent to the model to write the answer',
  'איך לחפש': 'How to search', 'מצב חכם': 'Smart mode', 'המערכת בוחרת לבד איך לחפש: צורות המילה, סדר המילים, ניקוד, טעויות סריקה והמרחק ביניהן': 'The system chooses how to search: word forms, word order, vowels, scanning errors and distance',
  'התשובה': 'The answer', 'אורך התשובה': 'Answer length', 'כמה ארוכה ומפורטת תהיה התשובה': 'How long and detailed the answer is', 'קצרה': 'Short', 'בינונית': 'Medium', 'ארוכה': 'Long',
  'הנחיות לתשובה': 'Answer instructions', 'הקרדיטים': 'Credits', 'אישור לפני שאלה יקרה': 'Confirm before a costly question', 'לפני שליחת שאלה שעולה הרבה קרדיטים תופיע שאלת אישור': 'Before sending a question that costs many credits, you are asked to confirm',
  'כשהשאלה עולה יותר מ': 'When a question costs more than', 'מספר הקרדיטים שמעליו נבקש אישור': 'The number of credits above which we ask', 'התראה כשהיתרה נמוכה': 'Alert when the balance is low',
  'תופיע הודעה כשנשארים מעט קרדיטים': 'A message appears when few credits are left', 'כשנשארים פחות מ': 'When fewer than', 'מספר הקרדיטים שמתחתיו נתריע': 'The number of credits below which we alert',
  'תצוגה': 'Display', 'גודל הגופן': 'Font size', 'גודל הטקסט של התשובה': 'The size of the answer text', 'קטן': 'Small', 'בינוני': 'Medium', 'גדול': 'Large',
  'הציטוטים יוצגו כ': 'Show quotations as', 'ברירת מחדל לכל הספרים. אפשר לשנות לכל ספר בנפרד': 'The default for all books. It can be changed for each book',
  'לדוגמה:': 'For example:', 'פסוק לפי המנהג הספרדי': 'Rule by the Sephardi custom', 'פסוק לפי המנהג האשכנזי': 'Rule by the Ashkenazi custom', 'הבא רק ציטוטים מהראשונים': 'Quote only the Rishonim',
  'ענה בקצרה ובנקודות': 'Answer briefly, in points', 'הוסף בסוף הסבר פשוט בכמה שורות': 'Add a short plain explanation at the end', 'ציין מקור לכל טענה': 'Give a source for every claim',
  'היתרה שלך': 'Your balance', 'פחות': 'Less', 'יותר': 'More', '(1 עד 3)': '(1 to 3)', 'הנחיה נוספת': 'Another instruction', 'הנחיה לתשובה': 'Instruction for the answer',
  'מחיקת ההנחיה': 'Delete the instruction', 'איפוס לברירת המחדל': 'Reset to default',
  'ציטוטים מ-': 'quotes from ', 'ספרים ·': 'books ·', 'שיחה ·': 'Chat ·',
  'קרדיט': 'credit', 'קרדיטים': 'credits', 'מקורות ': 'Sources ', 'שאלה:': 'Question:',
};
const R = [ // patterns with numbers or names in them
  [/^(\d+) שניות$/, '$1 seconds'], [/^(\d+) ש׳$/, '$1s'], [/^(\d+) ציטוטים מ-(\d+) ספרים$/, '$1 quotes from $2 books'], [/^(\d+) ציטוטים מ-$/, '$1 quotes from '],
  [/^בוחר את (\d+) המקורות הרלוונטיים ביותר$/, 'Choosing the $1 most relevant sources'], [/^נקראו (\d+) ספרים$/, 'Read $1 books'], [/^נקראו (\d+)$/, 'read $1'],
  [/^נמצאו (\d+) ספרים$/, 'Found $1 books'], [/^(\d+) ספרים$/, '$1 books'], [/^(\d+) ספרים נמצאו$/, '$1 books found'], [/^(\d+) צוטטו$/, '$1 cited'], [/^(\d+) חיפושים$/, '$1 searches'],
  [/^(\d+) מקורות$/, '$1 sources'], [/^עד (\d+) מקורות$/, 'Up to $1 sources'], [/^(\d+) מתוך (\d+)$/, '$1 of $2'], [/^היום, (.+)$/, 'Today, $1'], [/^אתמול, (.+)$/, 'Yesterday, $1'], [/^(\d+) ימים$/, '$1 days ago'],
  [/^נשלח עם עד (\d+) מקורות · (\d+) קרדיט(?:ים)?$/, 'Sent with up to $1 sources · $2 credits'], [/^עומק החיפוש: עד (\d+) מקורות, (\d+) קרדיט(?:ים)?$/, 'Search depth: up to $1 sources, $2 credits'],
  [/^נשארו לך$/, 'You have'], [/^בתוקף עד (.+)$/, 'Valid until $1'],
  [/^נוצלו (\d+)% מהקרדיטים$/, '$1% of your credits used'], [/^נוצלו (\d+)% מהקרדיטים החינמיים$/, '$1% of your free credits used'], [/^נוצלו (\d+)% מהקרדיטים במנוי$/, '$1% of your subscription credits used'], [/^נוצלו ([\d,]+) מתוך ([\d,]+) קרדיטים חינמיים$/, '$1 of $2 free credits used'],
  [/^נותרו (\d+)% מהקרדיטים במנוי$/, '$1% of your subscription credits left'], [/^נותרו (\d+)% מהקרדיטים$/, '$1% of your credits left'], [/^נותרו ([\d,]+) קרדיטים במנוי\.$/, '$1 credits left in your subscription.'], [/^נותר קרדיט אחד במנוי\.$/, '1 credit left in your subscription.'], [/^נותרו ([\d,]+) קרדיטים לשימוש חינמי\.$/, '$1 free credits left.'], [/^([\d,]+) מתוך ([\d,]+) קרדיטים$/, '$1 of $2 credits'],[/^נותרו ([\d,]+) קרדיטים לשימוש חינמי$/, '$1 free credits left'], [/^נותר קרדיט אחד לשימוש חינמי$/, '1 free credit left'],
  [/^נותרו ([\d,]+) קרדיטים$/, '$1 credits left'], [/^נותר קרדיט אחד$/, '1 credit left'], [/^השאלה נשלחה עם עד (\d+) מקורות$/, 'Question sent with up to $1 sources'],
  [/^יתרת ההשלמה \(([\d,]+) קרדיטים\) נמחקה עם סיום המנוי\.$/, 'Your top-up balance ($1 credits) was deleted when the subscription ended.'], [/^יתרת הקרדיטים: (\d+)$/, 'Credit balance: $1'], [/^הינך במצב חינמי · נשארו לך (\d+) קרדיט(?:ים)?$/, 'You are on the free plan · $1 credits left'], [/^נשארו לך (\d+) קרדיט(?:ים)?$/, 'You have $1 credits left'], [/^נשלח עם עד (\d+) מקורות$/, 'Sent with up to $1 sources'],[/^(\d+) קרדיט$/, '$1 credit'], [/^(\d+) קרדיטים$/, '$1 credits'], [/^ קרדיט$/, ' credit'], [/^ קרדיטים$/, ' credits'], [/^ קרדיטים \(\d+\)$/, ' credits'], [/^ניצלת (\d+)% מהקרדיטים…$/, 'You have used $1% of your credits…'], [/^ניצלת (\d+)% מהקרדיטים$/, 'You have used $1% of your credits'], [/^נשארו לך (\d+) קרדיטים חינם$/, 'You have $1 free credits left'], [/^יתרת ההשלמה \(([\d,]+) קרדיטים\) נמחקה עם סיום המנוי$/, 'Your top-up balance ($1 credits) was lost when the subscription ended'], [/^אין מספיק קרדיטים לעד (\d+) מקורות$/, 'Not enough credits for up to $1 sources'], [/^נשארו לך רק (\d+) קרדיט(?:ים)?$/, 'Only $1 credits left'], [/^אין מספיק קרדיטים לעד (\d+) מקורות \((\d+)\)\. נשארו לך (\d+)$/, 'Not enough credits for up to $1 sources ($2). You have $3'],
  [/^שאלה עם עד (\d+) מקורות עולה (\d+) קרדיט(?:ים)?\. לשלוח\?$/, 'A question with up to $1 sources costs $2 credits. Send it?'], [/^התשובה נכשלה: (.*)$/, 'The answer failed: $1'],
  [/^מנסח חיפוש: (.*)$/, 'Phrasing the search: $1'], [/^קורא (\d+) ספרים…$/, 'Reading $1 books…'], [/^מביא את הטקסט של (.*)$/, 'Fetching the text of $1'],
  [/^פותח את (.*)$/, 'Opening $1'], [/^עמוד (\d+)$/, 'Page $1'], [/^פתיחת הספר בעמוד (\d+)$/, 'Open the book at page $1'], [/^פתיחה בעמוד (\d+)$/, 'Open at page $1'],
  [/^מציג (\d+) ספרים ברשימת הספרים$/, 'Showing $1 books in the book list'], [/^כן, ל(.+)$/, 'Yes, $1'], [/^ספר #(\d+)$/, 'Book #$1'],
  [/^עוד פעולות לשיחה (.+)$/, 'More actions for $1'],
];
const HE = /[֐-׿]/;
export function tr(s) { // the English for one of the chat's own strings (or null)
  if (typeof s !== 'string' || !HE.test(s)) return null;
  const k = s.replace(/\s+/g, ' ').trim();
  if (D[k] != null) return s.replace(s.trim(), D[k]);
  for (const [re, to] of R) if (re.test(k)) return s.replace(s.trim(), k.replace(re, to));
  if (k.includes(' · ')) { const parts = k.split(' · ').map(p => tr(p) ?? p); if (parts.some((p, i) => p !== k.split(' · ')[i])) return s.replace(s.trim(), parts.join(' · ')); }
  return null;
}
export const t = s => (isEn ? tr(s) ?? s : s);

// ---------- drawing the chat in English ----------
const KEEP = '.cite__label, .cite-preview__body, .cite-preview__title, .cite-preview__author, .question__bubble, .recent-item__title, .history-item__title, .chat-header__title-text, .proc__chip, .proc__q strong, .book-item__title, .book-item__name, .book-item__meta, .answer-block .answer p:not(.answer-body):not(.clarify__text):not(.clarify__ask), .answer-block .answer li, .answer-unsourced';
const ATTRS = ['aria-label', 'data-tip', 'placeholder', 'title', 'data-entry-tip', 'alt'];
function fixText(n) { const p = n.parentElement; if (!p || p.closest(KEEP)) return; const e = tr(n.data); if (e != null && e !== n.data) n.data = e; }
function fixAttrs(el) { for (const a of ATTRS) { const v = el.getAttribute?.(a); if (v) { const e = tr(v); if (e != null && e !== v) el.setAttribute(a, e); } } }
function fixTree(root) {
  if (root.nodeType === 3) return fixText(root);
  if (root.nodeType !== 1) return;
  fixAttrs(root);
  root.querySelectorAll('*').forEach(fixAttrs);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) fixText(n);
}
if (isEn) {
  document.documentElement.classList.add('chat-en');
  const ltr = () => document.querySelectorAll('.chat-panel, .chat-tab, .chat-mini-dock, .toast, .chat-entry-menu, .cite-preview').forEach(el => { el.dir = 'ltr'; el.lang = 'en'; });
  ltr();
  document.title = 'AI Answer · Otzar HaChochma';
  fixTree(document.body);
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(n => { fixTree(n); if (n.nodeType === 1 && n.matches?.('.chat-entry-menu, .cite-preview')) ltr(); });
      else if (m.type === 'characterData') fixText(m.target);
      else if (m.type === 'attributes') fixAttrs(m.target);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

// ---------- demo only: the program's language menu (the "עברית" pill at the top of the program picture) switches the chat ----------
// The real program sends "otzar:set-lang"; here a pill is laid over the picture's own pill.
(() => {
  const stage = document.querySelector('.stage');
  const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol === 'file:'; // only here, while developing: on the real site the program sets the language
  if (!LOCAL || !stage || document.documentElement.classList.contains('embed')) return;
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'prog-lang';
  pill.setAttribute('aria-haspopup', 'menu');
  pill.innerHTML = `<span>${isEn ? 'English' : 'עברית'}</span><svg width="10" height="10" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
  stage.append(pill);
  let menu = null;
  const close = () => { menu?.remove(); menu = null; };
  pill.addEventListener('click', e => {
    e.stopPropagation();
    if (menu) return close();
    menu = document.createElement('div');
    menu.className = 'prog-lang-menu';
    for (const [code, name] of [['he', 'עברית'], ['en', 'English']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = name;
      if (code === LANG) b.className = 'is-on';
      b.addEventListener('click', () => { close(); if (code !== LANG) setLang(code); });
      menu.append(b);
    }
    stage.append(menu);
  });
  document.addEventListener('click', e => { if (menu && !e.target.closest?.('.prog-lang-menu')) close(); });
})();
