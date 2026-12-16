# Staging (بيئة الاختبار)

> **16-12-2026: أُعيد إنشاء البيئة بموافقة المالك** لتجربة «رفيق المعتمر». القاعدة الجديدة `siraj-staging` (79d34bde…) فيها مخطط الـ43 ترحيلًا كاملًا وبيانات وهمية، ومنها الهواتف وبيانات البنك. تُبنى من الفرع `feat/rafiq-companion` وحده.
>
> **الحالة الفعلية للرمز (16-12-2026):** بقي فيه Workers Scripts › Edit، وAccount Settings › Read، وUser Details › Read، وMemberships › Read، وينتهي بعد 90 يومًا. حُذفت كل صلاحيات المواقع والمسارات وKV وR2. نموذج رموز المستخدم لا يسمح بحصر Workers Scripts في Worker واحد، فالخطوة 7 أدناه غير ممكنة من هناك: يبقى الرمز قادرًا نظريًا على رفع كود على Worker الإنتاج. ما يمنع ذلك الآن هو أمر النشر المثبّت على `--env staging` وعلى الفرع.

| | Production | Staging |
|---|---|---|
| Worker | `siraj-umrah` | `siraj-umrah-staging` |
| Domain | sirajumrah.com | staging.sirajumrah.com (behind Cloudflare Access) |
| D1 | `siraj` (f647e64b…) | `siraj-staging` (79d34bde…) |
| R2 | `siraj-files` | `siraj-files-staging` |
| Session key | own `session_key` / `SESSION_SECRET` | its own, generated in its own D1 |
| Connector key | own | its own, generated in its own D1 |
| Build | `npx opennextjs-cloudflare build` | `NEXT_PUBLIC_APP_ENV=staging npx opennextjs-cloudflare build` |
| Deploy | `npx opennextjs-cloudflare deploy` | `npx opennextjs-cloudflare deploy -- --env staging` |
| Branch | `main` | `feat/rafiq-companion` (منذ 16 ديسمبر 2026، والأمران يبدآن بـ `test "$WORKERS_CI_BRANCH" = "feat/rafiq-companion"`) |

On staging every page shows a band («بيئة اختبار · بيانات اصطناعية فقط»), search engines are told not to index,
and every link that would reach a real person or site (WhatsApp, calls, e-mail, maps, other sites) is stopped.
The platform sends no e-mail or SMS of its own; WhatsApp messages are links staff open, and those are stopped.

Data: synthetic only. Real pilgrim lists must never be imported here.

Schema: all 25 migrations applied to `siraj-staging` (recorded in its `d1_migrations`).

Visa centre switch: `visa_centre_enabled = 1` on staging (seed); `connector_enabled = 0` everywhere until the official portal is known.

## العزل الفعلي لصلاحية النشر (جاهز، ينتظر الرمز)

منذ 15 سبتمبر 2026 يقبل Cloudflare رمزًا محصورًا في Worker واحد بدور **Editor**، لكن من **Account API Tokens** لا من رموز المستخدم. وWorkers Builds لا يقبل هذا النوع بعد، فالنشر ينتقل إلى GitHub Actions (`.github/workflows/staging.yml`).

1. المالك ينشئ الرمز: Manage Account ← Account API Tokens ← Create. النطاق: Specified Workers ← `siraj-umrah-staging` وحده. الدور: Editor. لا D1 ولا R2 ولا Zone. الانتهاء: 90 يومًا.
2. يحفظه بنفسه في GitHub ← Settings ← Secrets and variables ← Actions باسم `STAGING_DEPLOY_TOKEN`. لا يُرسل في محادثة ولا يُكتب في ملف.
3. عند أول push يعمل `scripts/staging/check-token.mjs` قبل الرفع: قراءات فقط، ويجب أن يُرفض الرمز (401 أو 403) عند Worker الإنتاج وقاعدته وملفاته. أي إجابة أخرى توقف النشر.
4. `scripts/staging/deploy.sh` يرفع نسخة ويحوّل إليها زيارات Staging. لا يكتب نطاقات ولا جداول زمنية.
5. بعد نجاحه مرة: فصل Workers Builds عن `siraj-umrah-staging` وحذف رمزه القديم. عندها لا يبقى لمسار Staging أي رمز يصل إلى الإنتاج.

المراجع: developers.cloudflare.com/workers/authorization/workers وdevelopers.cloudflare.com/workers/ci-cd/builds/configuration (16-12-2026).

رموز البناء القديمة لمشاريع أخرى في الحساب نفسه واسعة الصلاحية أيضًا. لم تُمس، وتضييقها قرار منفصل.

## رمز البناء (Build token) بأقل صلاحيات — يعمله أحمد بنفسه

نموذج «Create an app» لا يقبل لصق رمز: يعرض رموز البناء الموجودة أو «Create new token» فقط.
لذلك الطريقة الأسلم: Cloudflare يصنع الرمز بنفسه ويحفظه عنده (لا يظهر لأحد، لا يُنسخ، لا يمر بالمحادثة ولا GitHub)،
ثم نضيّق صلاحياته فورًا.

**لا تختر أي رمز موجود** (المختار الآن «trakova build token»، وهو لمشروع آخر). كل رمز لمشروعه.

1. في تبويب **Create an app** المفتوح ← Advanced settings ← **API token** ← **Create new token**. ثم **Deploy**.
2. بعد النشر: صورتك أعلى اليمين ← **My Profile** ← **API Tokens** ← الرمز الجديد (اسمه فيه siraj-umrah-staging) ← **Edit**.
3. اجعل الصلاحيات هذه فقط:
   - Account › Workers Scripts › Edit
   - Account › Account Settings › Read
   - Zone › Workers Routes › Edit
   - User › User Details › Read
   - User › Memberships › Read
   - **احذف** Workers KV Storage وWorkers R2 Storage (النشر بروابط D1 وR2 لا يحتاج صلاحية عليها).
4. Zone Resources: Include › Specific zone › **sirajumrah.com** فقط (بدل كل المواقع).
5. TTL: حتى بعد 60 يومًا. Continue ← Update token.
6. Worker **siraj-umrah-staging** ← Settings ← Builds: فرع البناء `main`، وPreview builds مطفأة. ثم Retry build للتأكد أن الرمز المضيّق يكفي.
7. **إلزامي** بعد أول نشر: غيّر Workers Scripts من «كل الحساب» إلى Worker واحد `siraj-umrah-staging`.
   بدون ذلك يستطيع الرمز نظريًا نشر كود على Worker الإنتاج `siraj-umrah`.
8. **إلزامي** بعد أن يعمل الدومين staging.sirajumrah.com: احذف Zone › Workers Routes من الرمز، ثم Retry build.
   النشر بلا تغيير في الدومين لا يحتاجها، وبدونها لا يستطيع الرمز تغيير مسارات sirajumrah.com.
   (إن فشل البناء لأن wrangler يعيد تسجيل الدومين، نرجعها ونقيّدها على sirajumrah.com فقط، ونذكر ذلك في التقرير.)

### بعد التضييق، صلاحيات الرمز على موارد الإنتاج
| المورد | صلاحية الكتابة |
|---|---|
| Worker الإنتاج `siraj-umrah` | ممكن نظريًا، لأن الحصر في Worker واحد غير متاح في رموز المستخدم |
| D1 `siraj` | لا (لا صلاحية D1 أصلًا) |
| R2 `siraj-files` | لا (لا صلاحية R2) |
| مسارات sirajumrah.com | لا بعد الخطوة 8 |

إذا فشل البناء بعد التضييق، أرسل لي سطر الخطأ من سجل البناء فقط.

## حماية الموقع التجريبي
النموذج مفعّل فيه «Protect with Cloudflare Access» لكل الزيارات، بسياسة «Cloudflare account» (أعضاء حسابك فقط).
موظفو الحملة ليسوا أعضاء في الحساب، فبعد النشر: Zero Trust ← Access ← Applications ← تطبيق staging ← Policies ←
أضف سياسة Allow بـ Emails: بريد صاحب الحملة والموظفين المشاركين، وطريقة الدخول One-time PIN (رمز يصل لبريدهم).
لا تضف «Everyone» أبدًا. من ليس في القائمة يقف عند صفحة Cloudflare ولا يصل للموقع.

## روابط أخرى للموقع
- `workers_dev: false` و`preview_urls: false` في إعداد staging، فلا يوجد رابط workers.dev ولا روابط Preview.
- في نموذج الإنشاء: «Enable Preview builds» مطفأة، والحماية على «All traffic».
- الفحص الحي بعد التشغيل يجرّب الرابطين مباشرة ويؤكد أنهما لا يفتحان.

## قفل R2 على Staging (قبل الإنتاج)
R2 ← `siraj-files-staging` ← Settings ← Bucket lock rules ← Add rule: الاسم `keep-35-days`، بلا prefix، Retention 35 يومًا.
ثم في الفحص الحي: رفع مستند، استبداله، رفع ختم واستبداله، والتأكد أن كل شيء يعمل والملف القديم باقٍ.

## بعد التشغيل
1. افتح https://staging.sirajumrah.com/admin/setup واعمل حساب المدير الأول (لا ترسل كلمة المرور لأحد).
2. أضف الموظفين من صفحة الموظفين بكلمات مرور مؤقتة؛ كل واحد يغيرها أول دخول.
3. أخبرني، وأتحقق من: الشريط، منع الروابط الخارجية، الحماية، الفصل عن الإنتاج.
