/* "My diary" (היומן שלי / يومياتي): a daily mood diary.
   - Stored ONLY on this device, in localStorage under the key "diary". Nothing is sent anywhere,
     unless the child presses "send" on one entry and then picks email or WhatsApp themselves.
   - Optional lock (only if the child turns it on): the entries are encrypted with AES-GCM-256 under a
     random data key. That data key is stored twice, each copy encrypted with a key derived (PBKDF2-SHA256)
     either from the child's code or from a 16-digit recovery code shown once. Without one of the two,
     nobody (including us) can open the diary; the only way out is "delete everything".
   - Auto-locks after 5 minutes without use (also counted while the page is in the background),
     when the diary is closed, and when the page is left.
   - Distress words in a note (window.nbHasRisk, from the notebook) show emergency numbers right away.
   - "Save a copy" downloads the stored diary as a JSON file ({type:"help-site-diary", v:1, store}), to move
     it to another device. A locked diary is exported exactly as stored, so the file stays encrypted; an
     unlocked one is exported only after a warning that the file is not encrypted. "Load a copy" checks the
     file's shape before it replaces what is on the device. Files never leave the device through this code.
   One file for all 3 languages: the language comes from <html lang>.
   IMPORTANT: the service worker serves assets/ from its cache first. If you change this file, save it
   under a new name (diary-v3.js) and update the name in index.html, en/index.html, ar/index.html and sw.js. */
(function () {
  "use strict";
  if (window.openDiary) return;

  var d = document, KEY = "diary", ITER = 310000, IDLE = 5 * 60 * 1000, MAX = 1000, MINCODE = 6;
  var EMAIL = "helpsite.support@gmail.com", WA = "972773211682";
  var EMO = ["\u{1F622}", "\u{1F615}", "\u{1F610}", "\u{1F642}", "\u{1F604}"];

  var S = {
    he: {
      title: "\u{1F4D4} היומן שלי", close: "סגירת היומן", chip: "\u{1F4D4} היומן שלי", chatBtn: "\u{1F4D4} לכתוב ביומן שלי",
      introH: "לפני שמתחילים",
      intro: [
        "כאן אפשר לסמן כל יום איך עבר עליך, ולכתוב כמה מילים אם רוצים. ככה אפשר לראות לאורך זמן מתי היה קשה ומתי היה טוב.",
        "היומן נשמר רק במכשיר הזה. הוא לא נשלח אלינו ולא לאף אחד אחר.",
        "מי שמשתמש במכשיר הזה יכול לראות את היומן, אלא אם נועלים אותו בקוד. אם עוד מישהו משתמש במכשיר ולא רוצים שיראה, אפשר להשתמש במחברת, שלא שומרת כלום.",
        "מחיקת נתוני הדפדפן מוחקת גם את היומן."
      ],
      start: "הבנתי, להתחיל", toNotebook: "\u{1F4D3} למחברת (לא שומרת כלום)",
      noStore: "בדפדפן הזה אי אפשר לשמור את היומן (אולי זו גלישה בסתר). אפשר להשתמש במחברת, שלא שומרת כלום.",
      q: "איך עבר עליך היום?", moods: ["קשה מאוד", "לא טוב", "ככה ככה", "טוב", "טוב מאוד"],
      noteL: "מה קרה היום? (לא חובה)", notePh: "מה היה עצוב, מה שימח, מה קרה...",
      save: "שמירה", saved: "נשמר ✓", pickMood: "צריך לבחור קודם איך עבר היום.",
      saveErr: "לא הצלחנו לשמור במכשיר. אולי אין מספיק מקום בדפדפן.",
      weeks: "4 השבועות האחרונים", days: ["א", "ב", "ג", "ד", "ה", "ו", "ש"],
      empty: "אין רשומה", pickDay: "לחיצה על יום מציגה מה נכתב בו.", noText: "(בלי הערה)",
      share: "✉️ לשלוח למתנדבים", delEntry: "\u{1F5D1}️ למחוק את הרשומה",
      delEntryAsk: "למחוק את הרשומה של היום הזה?", editToday: "את הרשומה של היום אפשר לערוך למעלה.",
      lockOn: "\u{1F512} נעילה בקוד", lockOff: "\u{1F513} ביטול הקוד", lockChange: "\u{1F511} שינוי קוד",
      delAll: "\u{1F5D1}️ מחיקת הכול", delAllAsk: "למחוק את כל היומן? אי אפשר לשחזר אותו אחר כך.",
      exp: "\u{1F4BE} שמירת עותק", imp: "\u{1F4C2} טעינת עותק",
      expInfo: "כדי להעביר את היומן למכשיר אחר: שומרים כאן עותק, ובמכשיר החדש בוחרים \"טעינת עותק\".",
      expPlain: "העותק יישמר כקובץ לא מוצפן, וכל מי שמשתמש במכשיר יוכל לפתוח אותו. כדי שהקובץ יהיה מוצפן, אפשר קודם לנעול את היומן בקוד. לשמור בכל זאת?",
      expDone: "העותק נשמר במכשיר (בדרך כלל בתיקיית ההורדות).", noExp: "עוד אין רשומות לשמור.",
      impIntro: "יש עותק מהמכשיר הקודם?", impAsk: "העותק יחליף את היומן שנמצא עכשיו במכשיר הזה. להמשיך?",
      impBad: "הקובץ הזה לא נראה כמו עותק של היומן.", impDone: "העותק נטען ✓",
      impLocked: "העותק נטען ✓ הוא נעול, ואפשר לפתוח אותו עם הקוד או עם קוד השחזור.",
      foot: "נשמר רק במכשיר הזה.",
      footLocked: "נשמר רק במכשיר הזה, נעול בקוד. היומן ננעל לבד אחרי 5 דקות בלי שימוש, וכשסוגרים אותו.",
      setH: "נעילה בקוד",
      setInfo: "בוחרים קוד של 6 תווים לפחות. אחרי הנעילה צריך את הקוד כדי לפתוח את היומן. התוכן מוצפן, וגם אנחנו לא יכולים לפתוח אותו.",
      code1: "קוד חדש", code2: "שוב את אותו הקוד", short: "הקוד צריך להיות באורך 6 תווים לפחות.",
      mismatch: "הקודים לא זהים.", next: "המשך", cancel: "ביטול", busy: "רגע...",
      recH: "קוד השחזור שלך",
      recInfo: "אם הקוד יישכח, אפשר לפתוח את היומן עם קוד השחזור הזה. כדאי לכתוב אותו ולשמור במקום שרק אתם יודעים עליו. הוא מוצג רק עכשיו, פעם אחת.",
      recCheck: "כתבתי את קוד השחזור במקום בטוח", recDone: "סיום ונעילה",
      lockedH: "היומן נעול", codeL: "הקוד", open: "פתיחה", wrong: "הקוד לא נכון.", forgot: "שכחתי את הקוד",
      recoverH: "פתיחה עם קוד השחזור", recoverL: "קוד השחזור (16 ספרות)", recWrong: "קוד השחזור לא נכון.",
      lostAll: "אם גם קוד השחזור אבד, אי אפשר לפתוח את היומן, גם לא אנחנו. אפשר רק למחוק אותו ולהתחיל מחדש.",
      newCodeH: "בחירת קוד חדש", codeChanged: "הקוד הוחלף ✓",
      offAsk: "לבטל את הקוד? היומן יישמר בלי הצפנה, וכל מי שמשתמש במכשיר יוכל לראות אותו.",
      back: "חזרה", shareH: "שליחה למתנדבים",
      shareInfo: "זה בדיוק מה שיישלח. שום דבר לא נשלח עד שבוחרים מייל או וואטסאפ.",
      byMail: "✉️ במייל", byWa: "\u{1F4AC} בוואטסאפ",
      waNote: "בוואטסאפ רואים את מספר הטלפון שלך, ובמייל את כתובת המייל.",
      tooLong: "הרשומה ארוכה מדי לשליחה ישירה. אפשר להעתיק אותה ולהדביק במייל או בוואטסאפ.",
      copy: "\u{1F4CB} העתקה", copied: "הועתק ✓", shareHead: "מהיומן שלי", moodLbl: "איך עבר",
      noCrypto: "נעילה בקוד לא זמינה בדפדפן הזה.",
      risk: 'נשמע שקשה מאוד עכשיו, ואתם לא לבד. ער״ן <a href="tel:1201" dir="ltr">1201</a> (24 שעות) · סכנה מיידית <a href="tel:100" dir="ltr">100</a>. אפשר גם <a href="#" data-diary-chat="">לדבר איתנו בצ\'אט</a>.'
    },
    en: {
      title: "\u{1F4D4} My diary", close: "Close the diary", chip: "\u{1F4D4} My diary", chatBtn: "\u{1F4D4} Write in my diary",
      introH: "Before you start",
      intro: [
        "Here you can mark how each day went, and write a few words if you like. Over time you can see when things were hard and when they were good.",
        "The diary is saved only on this device. It is not sent to us or to anyone else.",
        "Anyone who uses this device can see the diary, unless you lock it with a code. If someone else uses this device and you don't want them to see it, you can use the notebook, which saves nothing.",
        "Clearing the browser's data also deletes the diary."
      ],
      start: "Got it, let's start", toNotebook: "\u{1F4D3} Go to the notebook (saves nothing)",
      noStore: "This browser can't save the diary (maybe it's a private window). You can use the notebook, which saves nothing.",
      q: "How was your day?", moods: ["Very hard", "Not good", "So-so", "Good", "Very good"],
      noteL: "What happened today? (optional)", notePh: "What was sad, what made you happy, what happened...",
      save: "Save", saved: "Saved ✓", pickMood: "First choose how your day was.",
      saveErr: "We couldn't save on this device. Maybe the browser is out of space.",
      weeks: "The last 4 weeks", days: ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"],
      empty: "No entry", pickDay: "Tap a day to see what you wrote.", noText: "(no note)",
      share: "✉️ Send to the volunteers", delEntry: "\u{1F5D1}️ Delete this entry",
      delEntryAsk: "Delete the entry for this day?", editToday: "You can edit today's entry above.",
      lockOn: "\u{1F512} Lock with a code", lockOff: "\u{1F513} Remove the code", lockChange: "\u{1F511} Change code",
      delAll: "\u{1F5D1}️ Delete everything", delAllAsk: "Delete the whole diary? It can't be restored afterwards.",
      exp: "\u{1F4BE} Save a copy", imp: "\u{1F4C2} Load a copy",
      expInfo: "To move the diary to another device: save a copy here, then choose “Load a copy” on the new device.",
      expPlain: "The copy will be saved as a file that is not encrypted, and anyone who uses this device will be able to open it. To get an encrypted file, you can lock the diary with a code first. Save anyway?",
      expDone: "The copy was saved on this device (usually in the Downloads folder).", noExp: "There are no entries to save yet.",
      impIntro: "Have a copy from your previous device?", impAsk: "The copy will replace the diary that is on this device now. Continue?",
      impBad: "This file doesn't look like a copy of the diary.", impDone: "The copy was loaded ✓",
      impLocked: "The copy was loaded ✓ It is locked: open it with the code or the recovery code.",
      foot: "Saved only on this device.",
      footLocked: "Saved only on this device and locked with a code. It locks by itself after 5 minutes without use, and when you close it.",
      setH: "Lock with a code",
      setInfo: "Choose a code of at least 6 characters. Once locked, you need the code to open the diary. The content is encrypted, and we can't open it either.",
      code1: "New code", code2: "The same code again", short: "The code must be at least 6 characters long.",
      mismatch: "The codes don't match.", next: "Continue", cancel: "Cancel", busy: "One moment...",
      recH: "Your recovery code",
      recInfo: "If you forget your code, you can open the diary with this recovery code. Write it down and keep it somewhere only you know about. It is shown only now, once.",
      recCheck: "I wrote the recovery code down somewhere safe", recDone: "Finish and lock",
      lockedH: "The diary is locked", codeL: "Code", open: "Open", wrong: "That code isn't right.", forgot: "I forgot my code",
      recoverH: "Open with the recovery code", recoverL: "Recovery code (16 digits)", recWrong: "That recovery code isn't right.",
      lostAll: "If the recovery code is lost too, the diary can't be opened, not even by us. You can only delete it and start again.",
      newCodeH: "Choose a new code", codeChanged: "Code changed ✓",
      offAsk: "Remove the code? The diary will be saved without encryption, and anyone who uses this device will be able to see it.",
      back: "Back", shareH: "Send to the volunteers",
      shareInfo: "This is exactly what will be sent. Nothing is sent until you choose email or WhatsApp.",
      byMail: "✉️ By email", byWa: "\u{1F4AC} On WhatsApp",
      waNote: "On WhatsApp we can see your phone number, and by email your email address.",
      tooLong: "This entry is too long to send directly. You can copy it and paste it into an email or WhatsApp.",
      copy: "\u{1F4CB} Copy", copied: "Copied ✓", shareHead: "From my diary", moodLbl: "How it was",
      noCrypto: "Locking with a code isn't available in this browser.",
      risk: 'It sounds like things are very hard right now, and you are not alone. ERAN (Israel) <a href="tel:1201">1201</a>, 24 hours · Immediate danger <a href="tel:100">100</a>. You can also <a href="#" data-diary-chat="">talk to us in the chat</a>.'
    },
    ar: {
      title: "\u{1F4D4} يومياتي", close: "إغلاق اليوميات", chip: "\u{1F4D4} يومياتي", chatBtn: "\u{1F4D4} أكتب في يومياتي",
      introH: "قبل أن تبدأ",
      intro: [
        "هنا يمكنك أن تسجّل كل يوم كيف كان يومك، وأن تكتب بضع كلمات إن أردت. هكذا ترى مع الوقت متى كان الأمر صعبًا ومتى كان جيدًا.",
        "تُحفَظ اليوميات على هذا الجهاز فقط. لا تُرسَل إلينا ولا إلى أي شخص آخر.",
        "كل من يستخدم هذا الجهاز يمكنه أن يرى اليوميات، إلا إذا قفلتها برمز. إذا كان شخص آخر يستخدم الجهاز ولا تريد أن يراها، يمكنك استخدام الدفتر الخاص، فهو لا يحفظ شيئًا.",
        "حذف بيانات المتصفح يحذف اليوميات أيضًا."
      ],
      start: "فهمت، لنبدأ", toNotebook: "\u{1F4D3} إلى الدفتر (لا يحفظ شيئًا)",
      noStore: "لا يمكن حفظ اليوميات في هذا المتصفح (ربما هي نافذة تصفح خاص). يمكنك استخدام الدفتر، فهو لا يحفظ شيئًا.",
      q: "كيف كان يومك؟", moods: ["صعب جدًا", "ليس جيدًا", "عادي", "جيد", "جيد جدًا"],
      noteL: "ماذا حدث اليوم؟ (اختياري)", notePh: "ما الذي أحزنك، ما الذي أفرحك، ماذا حدث...",
      save: "حفظ", saved: "تم الحفظ ✓", pickMood: "اختر أولًا كيف كان يومك.",
      saveErr: "لم نتمكن من الحفظ على هذا الجهاز. ربما لا توجد مساحة كافية في المتصفح.",
      weeks: "آخر 4 أسابيع", days: ["أحد", "إثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"],
      empty: "لا يوجد تسجيل", pickDay: "اضغط على يوم لترى ما كتبته فيه.", noText: "(بلا ملاحظة)",
      share: "✉️ إرسال إلى المتطوعين", delEntry: "\u{1F5D1}️ حذف هذا التسجيل",
      delEntryAsk: "هل تريد حذف تسجيل هذا اليوم؟", editToday: "يمكنك تعديل تسجيل اليوم في الأعلى.",
      lockOn: "\u{1F512} القفل برمز", lockOff: "\u{1F513} إلغاء الرمز", lockChange: "\u{1F511} تغيير الرمز",
      delAll: "\u{1F5D1}️ حذف الكل", delAllAsk: "هل تريد حذف اليوميات كلها؟ لا يمكن استرجاعها بعد ذلك.",
      exp: "\u{1F4BE} حفظ نسخة", imp: "\u{1F4C2} تحميل نسخة",
      expInfo: "لنقل اليوميات إلى جهاز آخر: احفظ نسخة هنا، ثم اختر «تحميل نسخة» على الجهاز الجديد.",
      expPlain: "ستُحفَظ النسخة كملف غير مشفّر، وسيتمكن كل من يستخدم هذا الجهاز من فتحه. للحصول على ملف مشفّر، يمكنك أولًا قفل اليوميات برمز. هل تريد الحفظ على أي حال؟",
      expDone: "تم حفظ النسخة على هذا الجهاز (عادةً في مجلد التنزيلات).", noExp: "لا توجد تسجيلات للحفظ بعد.",
      impIntro: "هل لديك نسخة من جهازك السابق؟", impAsk: "ستحلّ النسخة محل اليوميات الموجودة الآن على هذا الجهاز. هل تريد المتابعة؟",
      impBad: "لا يبدو هذا الملف نسخة من اليوميات.", impDone: "تم تحميل النسخة ✓",
      impLocked: "تم تحميل النسخة ✓ وهي مقفلة: افتحها بالرمز أو برمز الاسترجاع.",
      foot: "تُحفَظ على هذا الجهاز فقط.",
      footLocked: "تُحفَظ على هذا الجهاز فقط ومقفلة برمز. تُقفَل تلقائيًا بعد 5 دقائق دون استخدام، وعند إغلاقها.",
      setH: "القفل برمز",
      setInfo: "اختر رمزًا من 6 أحرف أو أرقام على الأقل. بعد القفل ستحتاج إلى الرمز لفتح اليوميات. المحتوى مُشفَّر، ولا نستطيع نحن أيضًا فتحه.",
      code1: "رمز جديد", code2: "الرمز نفسه مرة أخرى", short: "يجب أن يتكوّن الرمز من 6 أحرف أو أرقام على الأقل.",
      mismatch: "الرمزان غير متطابقين.", next: "متابعة", cancel: "إلغاء", busy: "لحظة...",
      recH: "رمز الاسترجاع الخاص بك",
      recInfo: "إذا نسيت الرمز، يمكنك فتح اليوميات برمز الاسترجاع هذا. اكتبه واحفظه في مكان لا يعرفه أحد غيرك. يظهر الآن مرة واحدة فقط.",
      recCheck: "كتبت رمز الاسترجاع في مكان آمن", recDone: "إنهاء والقفل",
      lockedH: "اليوميات مقفلة", codeL: "الرمز", open: "فتح", wrong: "الرمز غير صحيح.", forgot: "نسيت الرمز",
      recoverH: "الفتح برمز الاسترجاع", recoverL: "رمز الاسترجاع (16 رقمًا)", recWrong: "رمز الاسترجاع غير صحيح.",
      lostAll: "إذا ضاع رمز الاسترجاع أيضًا، فلا يمكن فتح اليوميات، ولا نستطيع نحن ذلك أيضًا. يمكن فقط حذفها والبدء من جديد.",
      newCodeH: "اختيار رمز جديد", codeChanged: "تم تغيير الرمز ✓",
      offAsk: "هل تريد إلغاء الرمز؟ ستُحفَظ اليوميات دون تشفير، وسيتمكن كل من يستخدم هذا الجهاز من رؤيتها.",
      back: "رجوع", shareH: "إرسال إلى المتطوعين",
      shareInfo: "هذا بالضبط ما سيُرسَل. لا يُرسَل شيء إلا بعد أن تختار البريد الإلكتروني أو واتساب.",
      byMail: "✉️ بالبريد الإلكتروني", byWa: "\u{1F4AC} عبر واتساب",
      waNote: "في واتساب نرى رقم هاتفك، وفي البريد الإلكتروني نرى عنوان بريدك.",
      tooLong: "هذا التسجيل طويل جدًا للإرسال المباشر. يمكنك نسخه ولصقه في البريد الإلكتروني أو واتساب.",
      copy: "\u{1F4CB} نسخ", copied: "تم النسخ ✓", shareHead: "من يومياتي", moodLbl: "كيف كان اليوم",
      noCrypto: "القفل برمز غير متاح في هذا المتصفح.",
      risk: 'يبدو أن الأمر صعب جدًا الآن، وأنت لست وحدك. «عيران» <a href="tel:1201" dir="ltr">1201</a> (على مدار الساعة) · خطر وشيك <a href="tel:100" dir="ltr">100</a>. ويمكنك أيضًا <a href="#" data-diary-chat="">التحدث معنا في الدردشة</a>.'
    }
  };
  var LOCALE = { he: "he-IL", en: "en-GB", ar: "ar-u-nu-latn" };
  var lang = String(d.documentElement.lang || "he").slice(0, 2);
  if (!S[lang]) lang = "he";
  var T = S[lang];

  /* ---------- state ---------- */
  var store = null;      // what is in localStorage (parsed)
  var entries = null;    // { "YYYY-MM-DD": { m: 1..5, t: "note" } } when readable, null when locked
  var dataKey = null;    // CryptoKey while an encrypted diary is open
  var pending = null;    // encrypted store waiting for "I wrote the recovery code down"
  var view = "main", selDay = null, shareDay = null, trigger = null, idleT = null, busy = false;
  var ov, dlg, body, titleEl;

  /* ---------- small helpers ---------- */
  function el(tag, cls, text) {
    var e = d.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(text, cls, fn) {
    var b = el("button", "dy-btn" + (cls ? " " + cls : ""), text);
    b.type = "button"; b.onclick = fn; return b;
  }
  function row() { return el("div", "dy-row"); }
  function msg() { var m = el("p", "dy-msg"); m.setAttribute("role", "status"); return m; }
  function setMsg(m, text, isErr) { m.textContent = text || ""; m.classList.toggle("dy-err", !!isErr); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function dayKey(dt) { return dt.getFullYear() + "-" + pad(dt.getMonth() + 1) + "-" + pad(dt.getDate()); }
  function fromKey(k) { var p = k.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function todayKey() { return dayKey(new Date()); }
  function fmtDay(k, long) {
    try {
      return fromKey(k).toLocaleDateString(LOCALE[lang], long
        ? { weekday: "long", day: "numeric", month: "numeric", year: "numeric" }
        : { weekday: "long", day: "numeric", month: "numeric" });
    } catch (e) { return k; }
  }
  // Arabic-Indic / Persian digits -> 0-9, so codes typed on any keyboard still match.
  function westDigits(s) {
    return String(s).replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); });
  }
  function normCode(s) { var x = westDigits(s); if (x.normalize) x = x.normalize("NFC"); return x.trim(); }
  function normRec(s) { return westDigits(s).replace(/\D/g, ""); }
  function hasRisk(t) { try { return typeof window.nbHasRisk === "function" && !!window.nbHasRisk(t); } catch (e) { return false; } }

  /* ---------- storage ---------- */
  function canStore() {
    try { localStorage.setItem("__dyt", "1"); localStorage.removeItem("__dyt"); return true; } catch (e) { return false; }
  }
  function load() {
    try { var s = localStorage.getItem(KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  function write(obj) {
    try { localStorage.setItem(KEY, JSON.stringify(obj)); return true; } catch (e) { return false; }
  }
  function persist() {
    if (!store || !store.enc) {
      store = { v: 1, enc: false, entries: entries || {} };
      return Promise.resolve(write(store));
    }
    return encJSON(dataKey, entries).then(function (box) {
      var next = {}; for (var k in store) next[k] = store[k];
      next.data = box;
      if (!write(next)) return false;
      store = next; return true;
    });
  }

  /* ---------- copy to a file / load from a file ---------- */
  var FILETYPE = "help-site-diary";
  function isB64(s) { return typeof s === "string" && s.length > 0 && s.length < 4000000 && /^[A-Za-z0-9+/=]+$/.test(s); }
  function isBox(b) { return !!b && typeof b === "object" && isB64(b.iv) && isB64(b.ct); }
  // Only a diary in the exact shape this file writes is accepted.
  function validStore(s) {
    if (!s || typeof s !== "object" || s.v !== 1) return false;
    if (s.enc === true) {
      if (!isB64(s.saltC) || !isB64(s.saltR) || !isBox(s.wC) || !isBox(s.wR) || !isBox(s.data)) return false;
      return s.iter == null || ((s.iter | 0) === s.iter && s.iter >= 100000 && s.iter <= 5000000);
    }
    if (s.enc !== false) return false;
    var e = s.entries;
    if (!e || typeof e !== "object" || Array.isArray(e)) return false;
    for (var k in e) {
      if (!Object.prototype.hasOwnProperty.call(e, k)) continue;
      var x = e[k];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !x || typeof x !== "object") return false;
      if ((x.m | 0) !== x.m || x.m < 1 || x.m > 5) return false;
      if (x.t != null && (typeof x.t !== "string" || x.t.length > MAX)) return false;
    }
    return true;
  }
  function download(name, text) {
    var u = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    var a = el("a"); a.href = u; a.download = name; a.style.display = "none";
    dlg.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 1500);
  }
  function exportCopy(m) {
    var s = load();
    if (!s || !validStore(s) || (!s.enc && !Object.keys(s.entries).length)) { setMsg(m, T.noExp, true); return; }
    if (!s.enc && !confirm(T.expPlain)) return;
    download("backup-" + todayKey() + ".json", JSON.stringify({ type: FILETYPE, v: 1, saved: todayKey(), store: s }));
    setMsg(m, T.expDone);
  }
  function importCopy(m) {
    if (load() && !confirm(T.impAsk)) return;
    var inp = el("input"); inp.type = "file"; inp.accept = ".json,application/json"; inp.style.display = "none";
    inp.onchange = function () {
      var f = inp.files && inp.files[0]; inp.remove();
      if (!f) return;
      if (f.size > 4000000) { setMsg(m, T.impBad, true); return; }
      var rd = new FileReader();
      rd.onerror = function () { setMsg(m, T.impBad, true); };
      rd.onload = function () {
        var o = null; try { o = JSON.parse(String(rd.result)); } catch (e) {}
        var s = o && o.type === FILETYPE && o.v === 1 ? o.store : null;
        if (!validStore(s)) { setMsg(m, T.impBad, true); return; }
        if (s.enc && !subtle) { setMsg(m, T.noCrypto, true); return; }
        if (!write(s)) { setMsg(m, T.saveErr, true); return; }
        lockNow();
        store = s; dataKey = null; pending = null; selDay = null; shareDay = null;
        if (s.enc) { entries = null; view = "locked"; } else { entries = s.entries; view = "main"; }
        render(true); titleEl.focus();
        var mm = body.querySelector(".dy-msg"); if (mm) setMsg(mm, s.enc ? T.impLocked : T.impDone);
      };
      rd.readAsText(f);
    };
    dlg.appendChild(inp); inp.click();
  }

  /* ---------- crypto (Web Crypto, built into the browser) ---------- */
  var subtle = window.crypto && window.crypto.subtle && window.isSecureContext !== false ? window.crypto.subtle : null;
  var enc = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
  var dec = typeof TextDecoder !== "undefined" ? new TextDecoder() : null;
  if (!enc || !dec) subtle = null;
  function b64(buf) { var s = "", b = new Uint8Array(buf); for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); }
  function unb64(s) { var r = atob(s), b = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) b[i] = r.charCodeAt(i); return b; }
  function rnd(n) { return window.crypto.getRandomValues(new Uint8Array(n)); }
  function kek(secret, salt, iter) {
    return subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveKey"]).then(function (k) {
      return subtle.deriveKey({ name: "PBKDF2", salt: salt, iterations: iter, hash: "SHA-256" }, k,
        { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  function seal(key, bytes) {
    var iv = rnd(12);
    return subtle.encrypt({ name: "AES-GCM", iv: iv }, key, bytes).then(function (ct) { return { iv: b64(iv), ct: b64(ct) }; });
  }
  function unseal(key, box) { return subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv) }, key, unb64(box.ct)); }
  function encJSON(key, obj) { return seal(key, enc.encode(JSON.stringify(obj || {}))); }
  function decJSON(key, box) { return unseal(key, box).then(function (b) { return JSON.parse(dec.decode(b)); }); }
  function importData(raw) { return subtle.importKey("raw", raw, { name: "AES-GCM" }, true, ["encrypt", "decrypt"]); }
  function makeRecovery() {
    var v = new Uint32Array(16), s = "";
    window.crypto.getRandomValues(v);
    for (var i = 0; i < 16; i++) s += String(v[i] % 10);
    return s;
  }
  function showRec(r) { return r.replace(/(\d{4})(?=\d)/g, "$1 "); }

  // Build a locked store (not written yet): returns { store, key, rec }.
  function buildLocked(code) {
    var raw = rnd(32), rec = makeRecovery(), saltC = rnd(16), saltR = rnd(16);
    return importData(raw).then(function (dk) {
      return Promise.all([kek(normCode(code), saltC, ITER), kek(rec, saltR, ITER)]).then(function (ks) {
        return Promise.all([seal(ks[0], raw), seal(ks[1], raw), encJSON(dk, entries)]).then(function (r) {
          raw.fill(0);
          return {
            store: { v: 1, enc: true, iter: ITER, saltC: b64(saltC), saltR: b64(saltR), wC: r[0], wR: r[1], data: r[2] },
            key: dk, rec: rec
          };
        });
      });
    });
  }
  // Unlock with the code ("c") or the recovery code ("r").
  function unlockWith(secret, which) {
    var salt = unb64(which === "r" ? store.saltR : store.saltC), box = which === "r" ? store.wR : store.wC;
    return kek(which === "r" ? normRec(secret) : normCode(secret), salt, store.iter || ITER)
      .then(function (k) { return unseal(k, box); })
      .then(function (raw) { return importData(raw); })
      .then(function (dk) { return decJSON(dk, store.data).then(function (obj) { dataKey = dk; entries = obj || {}; }); });
  }
  // Replace the code (diary must be open). The recovery code stays the same.
  function rewrapCode(code) {
    var saltC = rnd(16);
    return Promise.all([subtle.exportKey("raw", dataKey), kek(normCode(code), saltC, store.iter || ITER)])
      .then(function (r) { return seal(r[1], r[0]); })
      .then(function (wC) {
        var next = {}; for (var k in store) next[k] = store[k];
        next.saltC = b64(saltC); next.wC = wC;
        if (!write(next)) throw new Error("write");
        store = next;
      });
  }

  /* ---------- lock / idle ---------- */
  function lockNow() {
    dataKey = null; pending = null;
    if (store && store.enc) { entries = null; view = "locked"; selDay = null; shareDay = null; }
    clearTimeout(idleT); idleT = null;
  }
  function poke() {
    clearTimeout(idleT); idleT = null;
    if (store && store.enc && dataKey) idleT = setTimeout(function () { lockNow(); if (ov && !ov.hidden) render(); }, IDLE);
  }

  /* ---------- UI ---------- */
  function css() {
    if (d.getElementById("dyCss")) return;
    var s = d.createElement("style"); s.id = "dyCss";
    s.textContent =
      ".dy-ov{position:fixed;inset:0;z-index:2147483000;background:#0a14198c;display:flex;align-items:center;justify-content:center;padding:12px}" +
      ".dy-ov[hidden]{display:none}body.dy-lock{overflow:hidden}" +
      ".dy-dlg{background:var(--surface,#fff);color:var(--text,#1E3A44);width:min(560px,100%);max-height:min(94vh,860px);overflow:auto;border-radius:24px;padding:16px 18px 18px;box-shadow:0 20px 60px #00000059;font-family:Heebo,Rubik,Arial,sans-serif;line-height:1.6}" +
      ".dy-dlg:focus{outline:none}" +
      ".dy-head{display:flex;align-items:center;gap:10px;margin-bottom:6px}" +
      ".dy-head h2{margin:0;flex:1;font-size:1.3rem;color:var(--primary-ink,#13594F)}" +
      ".dy-x{min-width:44px;min-height:44px;border-radius:50%;border:2px solid rgba(var(--primary-rgb,27,122,112),.4);background:var(--surface,#fff);color:var(--text,#1E3A44);font-size:1.1rem;cursor:pointer}" +
      ".dy-p{margin:6px 0}.dy-small{font-size:.85rem;color:var(--muted,#4B6871)}" +
      ".dy-h3{margin:4px 0;font-size:1.05rem;font-weight:800}" +
      ".dy-moods{border:0;padding:0;margin:6px 0;display:grid;grid-template-columns:repeat(5,1fr);gap:6px;min-width:0}" +
      ".dy-moods legend{font-weight:800;margin-bottom:8px;font-size:1.05rem;padding:0}" +
      ".dy-mood{position:relative;display:block}" +
      ".dy-mood input{position:absolute;opacity:0;width:1px;height:1px;margin:0}" +
      ".dy-mood>span{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:8px 2px;border-radius:14px;border:2px solid rgba(var(--primary-rgb,27,122,112),.2);cursor:pointer;font-size:.76rem;text-align:center;min-height:68px}" +
      ".dy-mood b{font-size:1.6rem;line-height:1;font-weight:400}" +
      ".dy-mood input:checked+span{border-color:var(--primary,#1B7A70);box-shadow:inset 0 0 0 2px var(--primary,#1B7A70);font-weight:800}" +
      ".dy-mood input:focus-visible+span{outline:3px solid var(--primary-ink,#13594F);outline-offset:2px}" +
      ".dy-lbl{display:block;font-weight:700;margin:10px 0 4px}" +
      ".dy-ta,.dy-in{width:100%;box-sizing:border-box;border-radius:12px;border:2px solid rgba(var(--primary-rgb,27,122,112),.35);background:var(--bg,#F4FAFA);color:var(--text,#1E3A44);font:inherit;padding:8px 12px}" +
      ".dy-ta{min-height:96px;resize:vertical}.dy-in{min-height:46px}" +
      ".dy-ta:focus-visible,.dy-in:focus-visible,.dy-btn:focus-visible,.dy-x:focus-visible,.dy-day:focus-visible{outline:3px solid var(--primary-ink,#13594F);outline-offset:2px}" +
      ".dy-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}" +
      ".dy-btn{min-height:44px;padding:8px 18px;border-radius:999px;border:2px solid var(--primary,#1B7A70);background:var(--primary,#1B7A70);color:#fff;font:inherit;font-weight:700;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;text-align:center}" +
      ".dy-btn.sec{background:var(--surface,#fff);color:var(--primary-ink,#13594F);border-color:rgba(var(--primary-rgb,27,122,112),.45)}" +
      ".dy-btn[disabled],.dy-btn[aria-disabled=true]{opacity:.5;cursor:not-allowed}" +
      ".dy-msg{font-weight:700;margin:6px 0 0;min-height:1.2em}.dy-err{color:#B3261E}" +
      ".a11y-night .dy-err{color:#FF8A80}" +
      ".dy-risk{background:#FFF1D6;color:#3a2a00;border-radius:12px;padding:10px 12px;margin-top:8px}" +
      ".dy-risk a{color:inherit;font-weight:800}" +
      ".dy-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin-top:6px}" +
      ".dy-cal .h{font-size:.7rem;text-align:center;color:var(--muted,#4B6871);overflow:hidden;white-space:nowrap}" +
      ".dy-day{min-height:46px;border-radius:10px;border:1.5px solid rgba(var(--primary-rgb,27,122,112),.18);background:transparent;color:var(--text,#1E3A44);font:inherit;font-size:1.1rem;cursor:pointer;padding:0;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.1}" +
      ".dy-day small{font-size:.62rem;color:var(--muted,#4B6871)}" +
      ".dy-day.off{visibility:hidden}" +
      ".dy-day.today{border:2px solid var(--primary,#1B7A70)}" +
      ".dy-day[aria-pressed=true]{outline:3px solid var(--primary-ink,#13594F);outline-offset:1px}" +
      ".dy-m1{background:rgba(214,69,80,.22)}.dy-m2{background:rgba(236,140,60,.22)}.dy-m3{background:rgba(140,150,160,.22)}.dy-m4{background:rgba(80,175,115,.22)}.dy-m5{background:rgba(30,160,140,.32)}" +
      ".dy-detail{margin-top:10px;padding:10px 12px;border-radius:14px;background:var(--bg,#F4FAFA);border:1.5px solid rgba(var(--primary-rgb,27,122,112),.2)}" +
      ".dy-detail p{margin:6px 0}.dy-note{white-space:pre-wrap;overflow-wrap:anywhere}" +
      ".dy-sec{margin-top:14px;padding-top:10px;border-top:1px solid rgba(var(--primary-rgb,27,122,112),.18)}" +
      ".dy-rec{font-family:ui-monospace,Consolas,monospace;font-size:1.3rem;letter-spacing:.06em;text-align:center;direction:ltr;unicode-bidi:isolate;padding:12px;border-radius:12px;background:var(--bg,#F4FAFA);border:2px dashed var(--primary,#1B7A70);user-select:all;margin:10px 0}" +
      ".dy-chk{display:flex;gap:10px;align-items:center;margin-top:10px;font-weight:600;cursor:pointer}.dy-chk input{width:24px;height:24px;flex:none}" +
      ".dy-pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--bg,#F4FAFA);border-radius:12px;padding:10px 12px;border:1.5px solid rgba(var(--primary-rgb,27,122,112),.25);max-height:220px;overflow:auto;margin:8px 0}" +
      "button.btn-secondary[data-diary-open]{font:inherit;cursor:pointer}";
    d.head.appendChild(s);
  }

  function build() {
    if (ov) return;
    css();
    ov = el("div", "dy-ov"); ov.hidden = true;
    dlg = el("div", "dy-dlg");
    dlg.setAttribute("role", "dialog"); dlg.setAttribute("aria-modal", "true");
    dlg.setAttribute("aria-labelledby", "dyTitle"); dlg.tabIndex = -1;
    var head = el("div", "dy-head");
    titleEl = el("h2", null, T.title); titleEl.id = "dyTitle"; titleEl.tabIndex = -1;
    var x = el("button", "dy-x", "✕"); x.type = "button"; x.setAttribute("aria-label", T.close); x.onclick = function () { closeDiary(); };
    head.appendChild(titleEl); head.appendChild(x);
    body = el("div");
    dlg.appendChild(head); dlg.appendChild(body); ov.appendChild(dlg);
    // No "click outside to close": an accidental tap must not throw away a half-written note.
    ov.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeDiary(); return; }
      if (e.key === "Tab") {
        var f = Array.prototype.filter.call(dlg.querySelectorAll("button,a[href],input,textarea,[tabindex]:not([tabindex='-1'])"),
          function (n) { return !n.disabled && n.offsetParent !== null; });
        if (!f.length) return;
        if (e.shiftKey && d.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && d.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
    ["keydown", "pointerdown", "input"].forEach(function (t) { ov.addEventListener(t, poke, true); });
    ov.addEventListener("click", function (e) {
      var c = e.target.closest && e.target.closest("[data-diary-chat]");
      if (c) { e.preventDefault(); closeDiary(true); if (typeof window.toggleChat === "function" && !window.chatOpen) window.toggleChat(); }
    });
    d.body.appendChild(ov);
  }

  function focusFirst() {
    var f = body.querySelector("input:not([type=checkbox]):not([type=radio]),textarea,.dy-btn");
    if (view === "main" || view === "intro" || view === "nostore") f = titleEl;
    try { (f || titleEl).focus({ preventScroll: false }); } catch (e) { (f || titleEl).focus(); }
  }

  function render(keepFocus) {
    body.innerHTML = "";
    ({ intro: vIntro, nostore: vNoStore, main: vMain, locked: vLocked, recover: vRecover,
       setlock: vSetLock, showrec: vShowRec, newcode: vNewCode, share: vShare })[view]();
    if (!keepFocus) focusFirst();
  }

  function riskBox() {
    var r = el("div", "dy-risk"); r.setAttribute("role", "alert"); r.innerHTML = T.risk; r.hidden = true; return r;
  }

  /* intro: shown until the first entry is saved */
  function vIntro() {
    body.appendChild(el("p", "dy-h3", T.introH));
    T.intro.forEach(function (p) { body.appendChild(el("p", "dy-p", p)); });
    var r = row();
    r.appendChild(btn(T.start, "", function () { view = "main"; entries = {}; render(); }));
    if (typeof window.openNotebook === "function") r.appendChild(btn(T.toNotebook, "sec", goNotebook));
    body.appendChild(r);
    var s = el("div", "dy-sec"), m = msg(), r2 = row();
    s.appendChild(el("p", "dy-small", T.impIntro));
    r2.appendChild(btn(T.imp, "sec", function () { importCopy(m); }));
    s.appendChild(r2); s.appendChild(m); body.appendChild(s);
  }
  function vNoStore() {
    body.appendChild(el("p", "dy-p", T.noStore));
    if (typeof window.openNotebook === "function") { var r = row(); r.appendChild(btn(T.toNotebook, "sec", goNotebook)); body.appendChild(r); }
  }
  function goNotebook() { closeDiary(true); window.openNotebook(trigger); }

  /* main: today's form + last 4 weeks + settings */
  function vMain() {
    var tk = todayKey(), cur = entries[tk] || null;
    // today
    var fs = el("fieldset", "dy-moods"), lg = el("legend", null, T.q + " · " + fmtDay(tk));
    fs.appendChild(lg);
    var radios = [];
    for (var i = 1; i <= 5; i++) {
      var lab = el("label", "dy-mood"), inp = el("input");
      inp.type = "radio"; inp.name = "dyMood"; inp.value = String(i);
      if (cur && cur.m === i) inp.checked = true;
      var sp = el("span"), b = el("b", null, EMO[i - 1]); b.setAttribute("aria-hidden", "true");
      sp.appendChild(b); sp.appendChild(el("span", null, T.moods[i - 1]));
      lab.appendChild(inp); lab.appendChild(sp); fs.appendChild(lab); radios.push(inp);
    }
    body.appendChild(fs);
    var nl = el("label", "dy-lbl", T.noteL); nl.htmlFor = "dyNote";
    var ta = el("textarea", "dy-ta"); ta.id = "dyNote"; ta.maxLength = MAX; ta.placeholder = T.notePh;
    ta.value = cur && cur.t ? cur.t : "";
    var cnt = el("p", "dy-small"); cnt.setAttribute("aria-live", "off");
    var rb = riskBox();
    function upd() { cnt.textContent = "⁦" + ta.value.length + " / " + MAX + "⁩"; rb.hidden = !hasRisk(ta.value); }
    ta.addEventListener("input", upd); upd();
    body.appendChild(nl); body.appendChild(ta); body.appendChild(cnt); body.appendChild(rb);
    var m = msg(), r = row();
    r.appendChild(btn(T.save, "", function () {
      var pick = 0; radios.forEach(function (x) { if (x.checked) pick = +x.value; });
      if (!pick) { setMsg(m, T.pickMood, true); radios[0].focus(); return; }
      if (busy) return; busy = true;
      var e = { m: pick }; var t = ta.value.slice(0, MAX).trim(); if (t) e.t = t;
      entries[tk] = e;
      persist().then(function (ok) {
        busy = false;
        if (!ok) { setMsg(m, T.saveErr, true); return; }
        selDay = null; render(true);
        var mm = body.querySelector(".dy-msg"), sb = body.querySelector(".dy-row .dy-btn");
        if (mm) setMsg(mm, T.saved);
        if (sb) sb.focus();
      }, function () { busy = false; setMsg(m, T.saveErr, true); });
    }));
    body.appendChild(r); body.appendChild(m);

    // last 4 weeks (Sunday-first), ending with the current week
    var sec = el("div", "dy-sec");
    sec.appendChild(el("p", "dy-h3", T.weeks));
    sec.appendChild(el("p", "dy-small", T.pickDay));
    var cal = el("div", "dy-cal");
    T.days.forEach(function (n) { var h = el("div", "h", n); h.setAttribute("aria-hidden", "true"); cal.appendChild(h); });
    var now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() - 21);
    for (var k = 0; k < 28; k++) {
      var dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + k), key = dayKey(dt), en = entries[key];
      var c = el("button", "dy-day"); c.type = "button";
      if (key > tk) { c.className += " off"; c.disabled = true; c.setAttribute("aria-hidden", "true"); cal.appendChild(c); continue; }
      if (key === tk) c.className += " today";
      if (en) c.className += " dy-m" + en.m;
      var em = el("span", null, en ? EMO[en.m - 1] : "·"); em.setAttribute("aria-hidden", "true");
      var sm = el("small", null, String(dt.getDate())); sm.setAttribute("aria-hidden", "true");
      c.appendChild(em); c.appendChild(sm);
      c.setAttribute("aria-label", fmtDay(key) + ": " + (en ? T.moods[en.m - 1] : T.empty));
      c.setAttribute("aria-pressed", selDay === key ? "true" : "false");
      (function (kk) { c.onclick = function () { selDay = selDay === kk ? null : kk; render(true); var f = body.querySelector('.dy-day[aria-pressed="true"]') || body.querySelector(".dy-day.today"); f && f.focus(); }; })(key);
      cal.appendChild(c);
    }
    sec.appendChild(cal);
    if (selDay) sec.appendChild(detail(selDay));
    body.appendChild(sec);

    // settings
    var st = el("div", "dy-sec"), sr = el("div", "dy-row");
    if (subtle) {
      if (store && store.enc) {
        sr.appendChild(btn(T.lockChange, "sec", function () { view = "newcode"; render(); }));
        sr.appendChild(btn(T.lockOff, "sec", removeLock));
      } else {
        sr.appendChild(btn(T.lockOn, "sec", function () { view = "setlock"; render(); }));
      }
    }
    var xm = msg();
    sr.appendChild(btn(T.exp, "sec", function () { exportCopy(xm); }));
    sr.appendChild(btn(T.imp, "sec", function () { importCopy(xm); }));
    sr.appendChild(btn(T.delAll, "sec", deleteAll));
    st.appendChild(sr);
    st.appendChild(xm);
    st.appendChild(el("p", "dy-small", store && store.enc ? T.footLocked : T.foot));
    st.appendChild(el("p", "dy-small", T.expInfo));
    if (!subtle) st.appendChild(el("p", "dy-small", T.noCrypto));
    body.appendChild(st);
  }

  function detail(key) {
    var en = entries[key], box = el("div", "dy-detail");
    box.setAttribute("aria-live", "polite");
    box.appendChild(el("p", "dy-h3", fmtDay(key, true)));
    if (!en) { box.appendChild(el("p", null, T.empty)); return box; }
    box.appendChild(el("p", null, EMO[en.m - 1] + " " + T.moods[en.m - 1]));
    box.appendChild(el("p", "dy-note", en.t || T.noText));
    if (key === todayKey()) box.appendChild(el("p", "dy-small", T.editToday));
    var r = row();
    r.appendChild(btn(T.share, "sec", function () { shareDay = key; view = "share"; render(); }));
    r.appendChild(btn(T.delEntry, "sec", function () {
      if (!confirm(T.delEntryAsk)) return;
      delete entries[key]; selDay = null;
      persist().then(function () { render(true); titleEl.focus(); });
    }));
    box.appendChild(r);
    return box;
  }

  function shareText(key) {
    var en = entries[key];
    return T.shareHead + " — " + fmtDay(key, true) + "\n" + T.moodLbl + ": " + EMO[en.m - 1] + " " + T.moods[en.m - 1] + (en.t ? "\n\n" + en.t : "");
  }
  function vShare() {
    var key = shareDay; if (!key || !entries[key]) { view = "main"; return vMain(); }
    var text = shareText(key);
    body.appendChild(el("p", "dy-h3", T.shareH));
    body.appendChild(el("p", "dy-small", T.shareInfo));
    var pre = el("div", "dy-pre", text); pre.tabIndex = 0; body.appendChild(pre);
    var tooLong = encodeURIComponent(text).length > 1700, r = row();
    var mail = el("a", "dy-btn", T.byMail), wa = el("a", "dy-btn sec", T.byWa);
    if (tooLong) {
      [mail, wa].forEach(function (a) { a.setAttribute("role", "link"); a.setAttribute("aria-disabled", "true"); a.tabIndex = 0; a.onclick = function (e) { e.preventDefault(); }; });
      body.appendChild(el("p", "dy-small", T.tooLong));
    } else {
      mail.href = "mailto:" + EMAIL + "?subject=" + encodeURIComponent(T.shareHead) + "&body=" + encodeURIComponent(text);
      wa.href = "https://wa.me/" + WA + "?text=" + encodeURIComponent(text); wa.target = "_blank"; wa.rel = "noopener noreferrer";
    }
    r.appendChild(mail); r.appendChild(wa);
    var m = msg();
    r.appendChild(btn(T.copy, "sec", function () { copyText(text, function () { setMsg(m, T.copied); }); }));
    body.appendChild(r);
    body.appendChild(el("p", "dy-small", T.waNote));
    body.appendChild(m);
    var r2 = row(); r2.appendChild(btn(T.back, "sec", function () { view = "main"; render(); })); body.appendChild(r2);
  }
  function copyText(t, done) {
    function fb() { var a = el("textarea"); a.value = t; a.setAttribute("readonly", ""); a.style.position = "fixed"; a.style.opacity = "0"; dlg.appendChild(a); a.select(); try { d.execCommand("copy"); done(); } catch (e) {} a.remove(); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fb); else fb();
  }

  function codeFields(m) {
    var l1 = el("label", "dy-lbl", T.code1); l1.htmlFor = "dyC1";
    var c1 = el("input", "dy-in"); c1.id = "dyC1"; c1.type = "password"; c1.autocomplete = "new-password";
    var l2 = el("label", "dy-lbl", T.code2); l2.htmlFor = "dyC2";
    var c2 = el("input", "dy-in"); c2.id = "dyC2"; c2.type = "password"; c2.autocomplete = "new-password";
    body.appendChild(l1); body.appendChild(c1); body.appendChild(l2); body.appendChild(c2);
    return function check() {
      var a = normCode(c1.value), b = normCode(c2.value);
      if (Array.from ? Array.from(a).length < MINCODE : a.length < MINCODE) { setMsg(m, T.short, true); c1.focus(); return null; }
      if (a !== b) { setMsg(m, T.mismatch, true); c2.focus(); return null; }
      return a;
    };
  }

  /* set a code (diary currently unlocked / not encrypted) */
  function vSetLock() {
    body.appendChild(el("p", "dy-h3", T.setH));
    body.appendChild(el("p", "dy-p", T.setInfo));
    var m = msg(), check = codeFields(m), r = row();
    var go = btn(T.next, "", function () {
      var code = check(); if (!code || busy) return;
      busy = true; go.disabled = true; setMsg(m, T.busy);
      buildLocked(code).then(function (res) {
        busy = false; pending = res; view = "showrec"; render();
      }, function () { busy = false; go.disabled = false; setMsg(m, T.saveErr, true); });
    });
    r.appendChild(go); r.appendChild(btn(T.cancel, "sec", function () { view = "main"; render(); }));
    body.appendChild(r); body.appendChild(m);
  }
  function vShowRec() {
    body.appendChild(el("p", "dy-h3", T.recH));
    body.appendChild(el("p", "dy-p", T.recInfo));
    var rc = el("div", "dy-rec", showRec(pending.rec)); rc.tabIndex = 0; body.appendChild(rc);
    var chk = el("label", "dy-chk"), cb = el("input"); cb.type = "checkbox";
    chk.appendChild(cb); chk.appendChild(el("span", null, T.recCheck)); body.appendChild(chk);
    var m = msg(), r = row();
    var done = btn(T.recDone, "", function () {
      if (!cb.checked || !pending) return;
      if (!write(pending.store)) { setMsg(m, T.saveErr, true); return; }
      store = pending.store; dataKey = pending.key; pending = null; view = "main"; render(); poke();
    });
    done.disabled = true; cb.onchange = function () { done.disabled = !cb.checked; };
    r.appendChild(done); r.appendChild(btn(T.cancel, "sec", function () { pending = null; view = "main"; render(); }));
    body.appendChild(r); body.appendChild(m);
  }
  function vLocked() {
    body.appendChild(el("p", "dy-h3", T.lockedH));
    var l = el("label", "dy-lbl", T.codeL); l.htmlFor = "dyCode";
    var c = el("input", "dy-in"); c.id = "dyCode"; c.type = "password"; c.autocomplete = "current-password";
    body.appendChild(l); body.appendChild(c);
    var m = msg(), r = row();
    var go = btn(T.open, "", function () {
      if (!c.value || busy) return;
      busy = true; go.disabled = true; setMsg(m, T.busy);
      unlockWith(c.value, "c").then(function () { busy = false; view = "main"; render(); poke(); },
        function () { busy = false; go.disabled = false; setMsg(m, T.wrong, true); c.select(); c.focus(); });
    });
    c.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); go.click(); } });
    r.appendChild(go); r.appendChild(btn(T.forgot, "sec", function () { view = "recover"; render(); }));
    body.appendChild(r); body.appendChild(m);
  }
  function vRecover() {
    body.appendChild(el("p", "dy-h3", T.recoverH));
    var l = el("label", "dy-lbl", T.recoverL); l.htmlFor = "dyRec";
    var c = el("input", "dy-in"); c.id = "dyRec"; c.type = "text"; c.inputMode = "numeric"; c.autocomplete = "off"; c.dir = "ltr";
    body.appendChild(l); body.appendChild(c);
    var m = msg(), r = row();
    var go = btn(T.open, "", function () {
      if (normRec(c.value).length !== 16) { setMsg(m, T.recWrong, true); c.focus(); return; }
      if (busy) return; busy = true; go.disabled = true; setMsg(m, T.busy);
      unlockWith(c.value, "r").then(function () { busy = false; view = "newcode"; render(); poke(); },
        function () { busy = false; go.disabled = false; setMsg(m, T.recWrong, true); c.focus(); });
    });
    c.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); go.click(); } });
    r.appendChild(go); r.appendChild(btn(T.back, "sec", function () { view = "locked"; render(); }));
    body.appendChild(r); body.appendChild(m);
    var s = el("div", "dy-sec"); s.appendChild(el("p", "dy-small", T.lostAll));
    var r2 = row(); r2.appendChild(btn(T.delAll, "sec", deleteAll)); s.appendChild(r2); body.appendChild(s);
  }
  function vNewCode() {
    body.appendChild(el("p", "dy-h3", T.newCodeH));
    var m = msg(), check = codeFields(m), r = row();
    var go = btn(T.next, "", function () {
      var code = check(); if (!code || busy) return;
      busy = true; go.disabled = true; setMsg(m, T.busy);
      rewrapCode(code).then(function () { busy = false; view = "main"; render(true); titleEl.focus(); var mm = body.querySelector(".dy-msg"); mm && setMsg(mm, T.codeChanged); },
        function () { busy = false; go.disabled = false; setMsg(m, T.saveErr, true); });
    });
    r.appendChild(go); r.appendChild(btn(T.cancel, "sec", function () { view = "main"; render(); }));
    body.appendChild(r); body.appendChild(m);
  }

  function removeLock() {
    if (!confirm(T.offAsk)) return;
    var plain = { v: 1, enc: false, entries: entries || {} };
    if (!write(plain)) { alert(T.saveErr); return; }
    store = plain; dataKey = null; clearTimeout(idleT); render();
  }
  function deleteAll() {
    if (!confirm(T.delAllAsk)) return;
    try { localStorage.removeItem(KEY); } catch (e) {}
    store = null; entries = null; dataKey = null; pending = null; selDay = null; clearTimeout(idleT);
    view = "intro"; render();
  }

  /* ---------- open / close ---------- */
  function openDiary(from) {
    build();
    if (window.chatOpen && typeof window.toggleChat === "function") window.toggleChat();
    if (typeof window.closeA11yPanel === "function") window.closeA11yPanel();
    if (typeof window.closeNotebook === "function") window.closeNotebook(true);
    trigger = from || d.activeElement;
    store = load(); pending = null; selDay = null; shareDay = null;
    if (!canStore()) view = "nostore";
    else if (!store) { entries = null; view = "intro"; }
    else if (store.enc) { if (dataKey) view = "main"; else { entries = null; view = subtle ? "locked" : "nostore"; } }
    else { entries = store.entries || {}; view = "main"; }
    ov.hidden = false; d.body.classList.add("dy-lock");
    render(); poke();
  }
  function closeDiary(noFocus) {
    if (!ov || ov.hidden) return;
    lockNow();
    ov.hidden = true; body.innerHTML = ""; d.body.classList.remove("dy-lock");
    if (noFocus !== true && trigger && trigger.focus && d.contains(trigger)) trigger.focus();
  }
  function makeDiaryChip() {
    var b = el("button", "calm-chip", T.chip); b.type = "button";
    b.onclick = function () { openDiary(d.getElementById("chatToggle")); };
    return b;
  }
  // Button under a chat topic's reply, next to the notebook button (same look: "calm-btn").
  function makeDiaryBtn() {
    var b = el("button", "calm-btn", T.chatBtn); b.type = "button";
    b.style.marginTop = "8px"; b.style.marginInlineStart = "6px";
    b.onclick = function () { openDiary(d.getElementById("chatToggle")); };
    return b;
  }

  d.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-diary-open]");
    if (t) { e.preventDefault(); openDiary(t); }
  });
  window.addEventListener("pagehide", function () { lockNow(); if (ov && !ov.hidden) closeDiary(true); });
  // Switching apps for a moment (a notification) must not erase a half-written note, so a short
  // absence doesn't lock. Coming back after 5 minutes or more counts as idle and locks.
  var hiddenAt = 0;
  d.addEventListener("visibilitychange", function () {
    if (d.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt >= IDLE && store && store.enc && dataKey) { lockNow(); if (ov && !ov.hidden) render(); }
    hiddenAt = 0;
  });

  window.openDiary = openDiary;
  window.closeDiary = closeDiary;
  window.makeDiaryChip = makeDiaryChip;
  window.makeDiaryBtn = makeDiaryBtn;
})();
