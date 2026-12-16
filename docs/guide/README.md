# رفيق المعتمر: دليل العمل

القرار وأسبابه في `.10x/adrs/014-guide-approval-and-offline.md`.

## من المسودة إلى النشر

| حالة V2 | في الكود | ما يجعلها كذلك |
|---|---|---|
| Draft | `draft` | نص جديد أو معدّل، أو مصدره لم يُفتح |
| Source verified وAwaiting religious review | `source-checked` | كل مصادره مفتوحة أو مقتطعة من النص الأصلي |
| Religiously approved وPublished | `approved` | اعتمده مراجع مسجل لكل دور مطلوب. يظهر عند النشر التالي للموقع |
| Withdrawn | `withdrawn` | سُحب بسبب مكتوب |
| — | `rejected`، `expired` | رفضه المراجع، أو مضى 90 يومًا على التحقق من اشتراط رسمي |

الاعتماد مرتبط ببصمة النص. تغيير حرف واحد يعيده مسودة.

```bash
npm run guide status
npm run guide report                        # docs/guide/review/religious-review.html، يفتحه المراجع على جواله ويختار قراره
npm run guide import-review <file> "<من أدخله>" # القرارات التي صدّرها المراجع ← السجل
npm run guide audio                         # AUDIO-SCRIPTS.md، ما يقرؤه المعلّق
npm run guide reviewer <id> "<الاسم>" sharia "<المؤهل>" "<من أضافه>"
npm run guide approve chapter:6 <id> sharia
npm run guide withdraw tawaf.start "<من>" "<السبب>"
npm run guide sync                          # بعد كل تعديل في النصوص
npm run guide pdf                           # نسخ مراجعة في dist/guide، و--published للمعتمد وحده
npm run guide visuals
```

لا تسجّل مراجعًا إلا شخصًا حقيقيًا قرأ النص ووافق. فحص المصادر الآلي ليس اعتمادًا شرعيًا.

## الترجمة

الإنجليزية والأردية مسودتان مولّدتان آليًا في `scripts/guide/translations/*.txt`. بعد تعديلهما: `import-translations.py`، وهو يطابق البنية والأرقام مع العربية. لكل ترجمة اعتمادها، وتسقط إن تغير النص العربي.

## أين الأشياء

- النصوص: `src/content/guide/records`. الآيات والأحاديث مقتطعة آليًا في `data/texts.json` ولا تُكتب باليد.
- الشاشة: `/guide/learn`، وفيها خمسة تبويبات (`GuideApp.tsx`)، وعدّادا الطواف والسعي في `/guide/umrah`. غير موجودة على الموقع الحي ما دام لا شيء معتمدًا. مسودات Staging عليها تنبيه.
- الحفظ دون إنترنت: `public/sw.js` و`/api/guide/manifest`.
- ملفات PDF: `scripts/guide/booklets.ts`، ويصلح `pdf-text.py` البحث والنسخ بالعربية، ويفحص `pdf-check.py` النتيجة. تحتاج: `pip install pikepdf pypdfium2` وGoogle Chrome.
- الصور: `VISUAL-ASSET-MANIFEST.md` و`VISUAL-PRODUCTION-COSTS.md`.

## الصوت

البنية جاهزة (`audio.ts`)، ولا تسجيلات. لا يظهر تسجيل إلا برخصة مكتوبة واعتماد، وبنص لم يتغير منذ تسجيله. القرآن بصوت قارئ بشري برخصة، لا بصوت مولّد.

## مراجعة ما هو منشور الآن

لم يمر الدليل الحالي على `/guide` بهذه الدورة، ولا نعدّه معتمدًا. أربعة تصحيحات جاهزة في `records/corrections.ts`، ويأخذ كل منها مكانه وحده حين يُعتمد. وبقي أمران يحتاجان قرارًا:

1. جملة الأركان (`guide.steps.note`) لا تذكر أن السعي واجب عند الحنفية، وأن الحلق ركن عند الشافعية.
2. رابط الوزارة في آخر الدليل يفتح صفحتها الرئيسية لا مصدر المعلومة.

## مقترح يحتاج موافقة منفصلة

لم ننفذ شيئًا منه، لأنه يمس الإدارة وقاعدة البيانات:

- عنوان الفندق ورابط خريطته: عمودان في `hotels` وحقلان في شاشة الفنادق. الآن نفتح بحثًا بالاسم في الخرائط.
- ترتيب الرحلة (مكة أولًا أو المدينة أولًا): عمود في `trips` وحقل في شاشة الرحلة. الآن يعرض الفصل الرابع الحالتين جنبًا إلى جنب ولا يفترض إحداهما.
