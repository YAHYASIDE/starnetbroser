# الأوامر المستقبلية -> ما يحدث (مركز الاستخبارات)
| تقول | يُشغَّل |
|---|---|
| ما جديد ستارلينك اليوم؟ | `starlink-intelligence` + `news-editor`: بحث جديد، تحديث `news.json`، نشرة قصيرة بالعربية (مع الفرز: رسمي/مستقل/تجربة/إشاعة/قديم) |
| اكتشف منتجات جديدة / ابحث عن إكسسوارات | `product-discovery` ثم `asset-rights-inspector` |
| اجلب لي صوراً جديدة | `visual-asset-hunter` (مرجعي منفصل عن المسموح تجارياً) |
| ابحث عن أفضل فيديوهات ستارلينك / حلل هذا الفيديو | `social-content-researcher` (يُصرَّح بمستوى الوصول؛ الرابط منك يساعد) |
| ما أكثر المشاكل انتشاراً؟ | `trend-detector` |
| أعطني 10 أفكار فيديوهات | `node studio/intel/tools/idea-bank.js rank 10` + أفكار جديدة من `creative-opportunity-finder` |
| ماذا ننشر اليوم؟ | `content-strategist` (أفضل 5 مع الأسباب؛ لا نشر دون إذنك) |
| أنشئ إعلاناً من أفضل فكرة | الفكرة -> تحقق الحقائق -> المواد المسموحة -> brief -> spec -> `check-variety` + `check-rhythm` -> رندر -> QA |
| اصنع نشرة أخبار ستارلينك | `news-editor` من بنود verified فقط، بتاريخ ومصدر |
| أنشئ فيديو تعليمياً من معلومة جديدة | `creative-opportunity-finder` -> المحرك |
بعد أي بحث: `node studio/intel/tools/validate-intel.js && node studio/intel/tools/build-dashboard.js` ثم افتح `studio/intel/dashboard/index.html`.
