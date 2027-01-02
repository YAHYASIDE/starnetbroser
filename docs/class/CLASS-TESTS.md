# اختبارات CLASS

| النوع | ماذا يثبت | ماذا لا يثبت |
|---|---|---|
| آلي (Vitest، JUnit) | القواعد: المال، الصلاحيات، السجل، القراءة | شكل الشاشة، والهاتف |
| محاكي (Robolectric) | النوافذ واليدان بكود التطبيق الحقيقي، ببيانات مخترعة | خزنة Keystore نفسها، وتطبيقات البنوك وواتساب الحقيقية، والنموذج الحقيقي |
| هاتف حقيقي | أنه يعمل فعلًا | — |

لا تُستعمل بيانات حقيقية ولا عملية مالية حقيقية في أي اختبار. «نجح في CI» لا تعني «نجح على هاتفه».

## التشغيل

```bash
bash .claude/skills/starnet/scripts/check.sh
packages/local-browser-plugin/android/emulator-tests/run.sh fetch && packages/local-browser-plugin/android/emulator-tests/run.sh all
```

## CLASS-001

| المجموعة | قبل | بعد |
|---|---|---|
| التطبيق (`apps/web`) | 3370 ناجح | 3407 ناجح |
| الإضافة (`local-browser-plugin`) | 360 ناجح | 360 ناجح |
| المشترك (`shared`) | 9 ناجح | 9 ناجح |
| نوافذ «كلاص» على المحاكي | 65، خارج المستودع | داخل المستودع وفي CI |
| أيقونات المال على المحاكي | 14، خارج المستودع | داخل المستودع وفي CI |
| خزنة الهاتف على المحاكي | — | 4 جديدة |
| على هاتف حقيقي | — | **لم تُجرَّب بعد** |

الجديد في هذه المرحلة: `klasMoney.test.ts` و`klasTools.test.ts` (التكرار والسيفا والمصروف والسجلات القديمة)، `klasPhone.test.ts` (إعادة المهمة، الحفظ الفاشل، الإيقاف، سبب الفشل)، `klasPolicy.test.ts`، `klasTasks.test.ts`، `claudeKey.test.ts`، `PhoneVaultTest.java`، `VaultTest.java`.
