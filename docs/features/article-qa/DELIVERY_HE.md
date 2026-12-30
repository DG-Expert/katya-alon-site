# מסירת Article Q&A — 30.12.2026

## מצב מסירה

הבדיקה המקומית הסתיימה בהצלחה בענף `feature/article-qa`; ה־HEAD המדויק יופיע ב־`HANDOFF.md` לאחר הקומיט הסופי. סטטוס workflow: `done` — ממתין לקבלת orchestrator. לא בוצעו push, PR, merge, deploy, שינוי Production, שינוי SEO agency או הפעלת ספק.

## מה נבדק

- רגרסיית האתר: `TMPDIR="$PWD/.codex-tmp" node --test test/*.test.mjs` — 107/107.
- Article Q&A: `TMPDIR="$PWD/.codex-tmp" node --test qa/test/article-qa.test.mjs qa/test/dispatcher-seo.test.mjs qa/test/dashboard.test.mjs qa/test/config.test.mjs qa/test/release-acceptance.test.mjs` — 35/35, including the new release-gate assertions.
- בדיקות תחביר — עברו; build — 51 עמודי HTML קנוניים ו־53 קבצים.
- השירות הפרטי הופעל מחדש לאחר טעינת קוד המקור, מאופשר, מאזין רק ב־`127.0.0.1:18787`, ו־API התחברות ללא סשן מחזיר `401`.
- `AQA_MAIL_ENABLED=false`, משתני D1 אינם מוגדרים, ושני משתני הנמענים קיימים ונבדקו כשונים — ללא הצגת הערכים.

## גישה לבעלים בלבד

ב־Windows PowerShell פתחו חלון SSH והשאירו אותו פתוח:

```powershell
ssh.exe -N -L 18787:127.0.0.1:18787 ubuntu@dev-server.tail6972d4.ts.net
```

פתחו רק `http://127.0.0.1:18787`. בדיקת ההאזנה המקומית:

```powershell
Get-NetTCPConnection -LocalPort 18787 -State Listen
```

ה־SSH והדפדפן של הבעלים עצמם לא נבדקו בהרצה זו. Android מופיע ב־`ADMIN_ACCESS.md`.

לשליפת הסיסמה, רק במסוף SSH מקומי נפרד ועל המכשיר המורשה, בלי להדפיס אותה:

```sh
CFG="$HOME/.local/share/katya-article-qa/article-qa.env"
read -r -s AQA_OWNER_SECRET < <(sed -n 's/^AQA_OWNER_SECRET=//p' "$CFG")
```

השתמשו ב־`$AQA_OWNER_SECRET` רק בטופס הכניסה המקומי. אין לשמור אותו בהיסטוריה, בצילום מסך, בלוג או במסמך.

## ניהול בטוח

```sh
systemctl --user status article-qa-dashboard.service --no-pager
systemctl --user restart article-qa-dashboard.service
journalctl --user -u article-qa-dashboard.service --since today --no-pager
```

לפני migration או עדכון: יש לעצור, לגבות את `~/.local/share/katya-article-qa/article-qa.sqlite` לנתיב פרטי עם הרשאות בעלים בלבד, להריץ את בדיקות ה־QA, ואז להפעיל מחדש. שחזור נבדק תחילה בעותק מבודד. הסרה מתבצעת רק לאחר גיבוי ובפקודות המפורשות ב־`DEPLOYMENT.md`.

## שערים שעדיין דורשים אישור/בדיקה

בוצעה הרצת browser עדכנית ומבודדת עם Playwright/Chromium זמניים: `ok:true`, public/dashboard desktop+mobile, inert preview, validation, submit, publish/edit/unpublish, loopback-only ו־0 console errors. ההתקנה וה־cache נמצאים זמנית תחת `.codex-tmp/browser/` וניתנים לשחזור בפקודות שב־`TESTING.md`. owner-device SSH, remote D1, ספק/דואר אמיתי, deploy, production ו־orchestrator acceptance לא הורצו. אין להפעיל delivery, D1, Worker ציבורי או SEO job בלי אישור בעלים נפרד.

## מסמכים

התחילו ב־`HANDOFF.md`, המשיכו ל־`TESTING.md`, `SECURITY.md`, `ADMIN_ACCESS.md`, `DEPLOYMENT.md`, `DECISIONS.md` ו־`SEO_INTEGRATION.md`. כל הקבצים נמצאים בענף ובנתיב `docs/features/article-qa/` וניתנים לאיתור גם באמצעות `git show <HEAD>:docs/features/article-qa/DELIVERY_HE.md`.
