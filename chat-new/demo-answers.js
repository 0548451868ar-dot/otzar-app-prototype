// Demo mode only: canned answers, in the shape of the chat API's `answer` event (CHAT-API.md), picked by the topic of the question.
// The texts are written for the demo: they are NOT quotations from the books. Replaced by the real server with ?live=1.
const book = (n, book_id, name, volume, author, text) => ({ n, book_id, name, volume, author, passages: [{ id: n, text }] });

export const DEMO = [
  {
    key: /שבת|טלטול|מטרי|מוקצ|הדלק|חשמל|shabbat|sabbath|muktzeh|carry/i,
    label: 'דיני שבת',
    en: { label: 'Laws of Shabbat', text: `### Sources for the question

- **Piskei Chachmei HaMaarav [1]** explains that one should avoid «moving an object not needed for the day», and distinguishes between an object used on Shabbat and one that is muktzeh.
- **Shemirat Shabbat KeHilchata [2]** writes that one should not be lenient where there is a concern of a prohibition, except «in a pressing case, and after asking a rabbi».

### In practice

Most of the authorities mentioned are strict in principle, and lenient only in a case of great need [1, 2]. It is best to consult a rabbi about the particular case.` },
    text: `### מקורות לשאלה

- **פסקי חכמי המערב [1]** מבאר שיש להימנע מ«טלטול חפץ שאינו נחוץ לצורך היום», ומחלק בין חפץ שמשתמשים בו בשבת לחפץ שדינו כמוקצה.
- **ספר שמירת שבת כהלכתה [2]** כותב שאין להקל בדבר שיש בו חשש איסור, אלא «בשעת הדחק ובשאלת רב».

### למעשה

רוב הפוסקים שנזכרו נוקטים להחמיר בעיקר הדין, ומקילים רק במקום צורך גדול [1, 2]. כדאי להתייעץ עם רב לפי נסיבות המקרה.`,
    sources: [
      book(1, 164174, 'פסקי חכמי המערב', 'אורח חיים', 'עובדיה, יעקב בן שלמה', 'וכן אסור ⟦לטלטל⟧ חפץ שאינו נחוץ לצורך היום, אלא אם כן הוא כלי שמלאכתו להיתר ואין בו חשש ⟦בשבת⟧.'),
      book(2, 170419, 'שמירת שבת כהלכתה', 'חלק א', 'נובמבר, שלמה', 'ואין להקל ⟦בשבת⟧ בדבר שיש בו חשש איסור, אלא בשעת הדחק ובשאלת רב מומחה.'),
      book(3, 153020, 'משנה ברורה', 'סימן שיח', 'ישראל מאיר הכהן', 'ודבר שהוא מוקצה אסור ⟦לטלטל⟧ אפילו לצורך גופו ומקומו, וכל שכן שלא לצורך.'),
    ],
    cited: [1, 2],
    searches: [['דיני טלטול בשבת', 704], ['מוקצה ושימוש בחפץ בשבת', 311]],
  },
  {
    key: /חמץ|פסח|מצה|ביעור|ליל הסדר|סדר|chametz|hametz|passover|pesach|leaven|matza/i,
    label: 'דיני חמץ ופסח',
    en: { label: 'Chametz and Pesach', text: `### Sources for the question

- **Tractate Pesachim [1]** sets out that the mitzvah of removing chametz is done by searching and by nullifying it, and the nullification is «renouncing the chametz wholeheartedly».
- **Rambam, Laws of Chametz and Matzah [2]** adds that one must search «in every place where chametz is brought», and that nullifying it in one's heart is not enough without a search.

### In practice

First establish whether the question is about the search, the nullification or the removal itself, and follow the source that deals with each [1, 2].` },
    text: `### מקורות לשאלה

- **מסכת פסחים [1]** קובעת שמצוות ביעור חמץ נעשית בבדיקה ובביטול, והביטול הוא «הפקרת החמץ בלב שלם».
- **רמב״ם, הלכות חמץ ומצה [2]** מוסיף שהבודק צריך לבדוק «בכל מקום שמכניסים בו חמץ», ושביטול בלב בלבד אינו מספיק בלי בדיקה.

### למעשה

מבררים תחילה אם מדובר בבדיקה, בביטול או בביעור עצמו, ונוהגים לפי המקור הרלוונטי לכל אחד [1, 2].`,
    sources: [
      book(1, 152044, 'תלמוד בבלי, מסכת פסחים', 'דף ד', '', 'ובדיקת ⟦חמץ⟧ צריכה אור הנר, ומבטלו בלבו ומפקירו כעפר הארץ.'),
      book(2, 150311, 'משנה תורה לרמב״ם', 'הלכות חמץ ומצה', 'משה בן מימון', 'מצוה לבדוק את ⟦החמץ⟧ בכל מקום שמכניסים בו חמץ, ואין די בביטול שבלב בלי בדיקה.'),
    ],
    cited: [1, 2],
    searches: [['בדיקת וביטול חמץ', 428]],
  },
  {
    key: /ענווה|ענוה|גאווה|גאוה|מידות|מוסר|כבוד|humility|humble|pride|musar/i,
    label: 'מידת הענווה',
    en: { label: 'Humility', text: `### Sources for the question

- **Mesillat Yesharim [1]** describes humility as the root of the good traits, and warns that «pride is the beginning of every stumbling».
- **Orchot Tzaddikim [2]** teaches that true humility is shown in how one treats others, not only in how one thinks of oneself.

### In practice

The musar books see humility as a trait to be worked on every day, in speech and in deed [1, 2].` },
    text: `### מקורות לשאלה

- **מסילת ישרים [1]** מתאר את הענווה כמידה שמובילה לחסידות, ו«שורשה בהכרת האדם את מקומו».
- **ספר חובות הלבבות [2]** מדגיש שהענווה אינה השפלה עצמית אלא «ראיית הדברים כפי שהם».

### סיכום

שני המקורות מחברים את הענווה לשאר המידות, כשהיא התנאי להתקדמות בהן [1, 2].`,
    sources: [
      book(1, 160522, 'מסילת ישרים', 'פרק כב', 'לוצאטו, משה חיים', '⟦הענווה⟧ היא שורש כל המידות, וממנה נולדת היראה והחסידות.'),
      book(2, 158877, 'חובות הלבבות', 'שער הכניעה', 'בחיי בן יוסף', 'ו⟦הענווה⟧ אינה השפלה עצמית, אלא ראיית הדברים כפי שהם.'),
    ],
    cited: [1, 2],
    searches: [['מידת הענווה בספרי מוסר', 512]],
  },
  {
    key: /חתן|כלה|נישואין|חופה|ברכות|אירוסין|שבע ברכות/,
    label: 'שבע ברכות',
    rich: true,
    text: `### מקורות לשאלה

- **מסכת כתובות [1]** מזכירה את שבע הברכות שנאמרות בסעודת החתן והכלה, ו«אין אומרים אותן אלא בעשרה».
- **שולחן ערוך, אבן העזר [2]** פוסק שברכות אלה נאמרות «כל שבעת ימי המשתה», בתנאי שיש פנים חדשות.

### למעשה

יש לבדוק שלושה דברים: מניין, פנים חדשות והזמן שבו נאמרות הברכות [1, 2].`,
    sources: [
      book(1, 152390, 'תלמוד בבלי, מסכת כתובות', 'דף ז', '', 'אין אומרים ⟦שבע ברכות⟧ אלא בעשרה, והחתן והכלה ממתינים לבני המניין.'),
      book(2, 150820, 'שולחן ערוך', 'אבן העזר סימן סב', 'קארו, יוסף', 'ומברכים ⟦שבע ברכות⟧ כל שבעת ימי המשתה, אם יש פנים חדשות.'),
    ],
    cited: [1, 2],
    searches: [['שבע ברכות ופנים חדשות', 266]],
  },
  {
    key: /צדקה|מעשר|עני|עניים|גמילות/,
    label: 'דיני צדקה ומעשר',
    text: `### מקורות לשאלה

- **רמב״ם, הלכות מתנות עניים [1]** קובע שיש ליתן צדקה «כפי הצורך ולפי היכולת», ושמעלת הנותן בסתר גדולה.
- **שולחן ערוך, יורה דעה [2]** פוסק שהמעשר הוא «עד חמישית מהנכסים» כמידת הנדיבות, ולא יותר מכך.

### למעשה

בשני המקורות יש שיעור וגם מידה: נותנים לפי הצורך והיכולת, ובלי לפגוע בפרנסת הנותן [1, 2].`,
    sources: [
      book(1, 150344, 'משנה תורה לרמב״ם', 'הלכות מתנות עניים', 'משה בן מימון', 'חייב ליתן ⟦צדקה⟧ כפי הצורך ולפי היכולת, ומעלה גדולה לנותן בסתר.'),
      book(2, 150823, 'שולחן ערוך', 'יורה דעה סימן רמט', 'קארו, יוסף', 'המפריש ⟦מעשר⟧ מנכסיו לא יעלה על החומש, שלא יצטרך לבריות.'),
    ],
    cited: [1, 2],
    searches: [['שיעור צדקה ומעשר כספים', 389]],
  },
  {
    key: /תפילה|התפלל|קריאת שמע|שמע|מנין|מניין|תפלה/,
    label: 'דיני תפילה',
    text: `### מקורות לשאלה

- **מסכת ברכות [1]** מלמדת שזמן קריאת שמע ותפילה נקבע לפי «הנץ החמה», ויש להקדים בכל האפשר.
- **שולחן ערוך, אורח חיים [2]** מוסיף שיש להתפלל «בכוונה וביישוב הדעת», ואם לא כיוון בברכה הראשונה לא יצא ידי חובה.

### למעשה

כשמתעוררת שאלה על זמן או על כוונה, מבררים קודם את הזמן ואחר כך את הכוונה [1, 2].`,
    sources: [
      book(1, 152001, 'תלמוד בבלי, מסכת ברכות', 'דף ט', '', 'ומתי קוראים את ⟦שמע⟧ בשחרית, משיכיר בין תכלת ללבן, ועד הנץ החמה.'),
      book(2, 150810, 'שולחן ערוך', 'אורח חיים סימן צח', 'קארו, יוסף', 'ו⟦התפלל⟧ בלא כוונה בברכה הראשונה לא יצא ידי חובתו.'),
    ],
    cited: [1, 2],
    searches: [['זמן קריאת שמע וכוונה בתפילה', 452]],
  },
];

// the answer to a follow-up that matches nothing: a real state of the real product ("nothing relevant was found")
export const NOT_FOUND = {
  text: 'לא מצאתי בספרים מקורות שעוסקים בשאלה הזו. נסו לנסח אותה אחרת, או להרחיב את החיפוש.',
  en: 'I found no sources in the books that deal with this question. Try asking it differently, or widen the search.',
  sources: [], cited: [], searches: [['', 0]],
};

export const pickDemo = question => DEMO.find(d => d.key.test(question)) ?? null;
