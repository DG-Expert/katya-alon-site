# התראות Q&A במייל דרך Google Apps Script: התקנה, בדיקה מוקדמת וביטול

כל מה שכאן מבוצע ידנית על ידי בעל המערכת. שום שלב לא רץ אוטומטית מ-Release או מ-merge.

## איך זה עובד

- שאלה חדשה: מייל ל-Ariel ומייל ל-Katya. תשובה שפורסמה ואומתה בעמוד הציבורי: מייל לשואל/ת.
- ה-dispatcher (`qa/scripts/dispatch-notifications.mjs`) קורא את תור ההתראות ב-D1 ושולח בקשה חתומה (HMAC-SHA256, חותמת זמן, nonce) לפרויקט Apps Script נפרד (`qa/mail-gas/`).
- כתובות Ariel ו-Katya קבועות בתוך ה-Apps Script. רק כתובת השואל/ת עוברת בבקשה.
- ב-Apps Script נשמר יומן שליחות ל-30 יום (מזהה התראה ומצב בלבד, בלי כתובות ותוכן), כך שניסיון חוזר לא שולח פעמיים.
- כשאין מכסה יומית ההתראות נשארות `pending`, לא נספר ניסיון, ונבדק שוב בכל הרצה של הטיימר (15 דקות). אין הנחה שהמכסה מתאפסת בחצות.
- תוצאה לא ודאית מסומנת לבדיקה ידנית ולא נשלחת שוב אוטומטית.

## 1. פרויקט Apps Script (נפרד לגמרי מפרויקט ההרשמה לסדנה)

1. ב-`script.google.com`, בחשבון שממנו יישלחו המיילים, יוצרים **פרויקט חדש**. ב-Project Settings מסמנים הצגת `appsscript.json`, ומעתיקים את `qa/mail-gas/Code.gs` ואת `qa/mail-gas/appsscript.json`.
2. ב-Project Settings ← Script Properties מוסיפים:
   - `AQA_MAIL_GAS_SECRET`: מחרוזת אקראית של 32 תווים לפחות (למשל `openssl rand -base64 48` במסוף פרטי). לא שולחים אותה בצ'אט ולא שומרים ב-Git.
   - `AQA_ARIEL_TO`, `AQA_KATYA_TO`: כתובת אחת בכל שדה.
3. מריצים פעם אחת את `doPost` מהעורך כדי לאשר את הרשאת השליחה (לא נשלח מייל). אחר כך Deploy ← New deployment ← Web app, עם Execute as: **Me** ו-Who has access: **Anyone**. שומרים את הכתובת שמסתיימת ב-`/exec`.

בעדכון קוד בעתיד משתמשים ב-Manage deployments ← Edit ← New version, כדי שהכתובת לא תשתנה.

## 2. קובץ תצורה פרטי בשרת

```sh
F="$HOME/.local/share/katya-article-qa/dispatcher.env"
[ -e "$F" ] || install -m 600 /dev/null "$F"
nano "$F"
```

```text
AQA_DISPATCHER_ENABLED=false
AQA_MAIL_ENABLED=true
AQA_MAIL_PROVIDER=gas
AQA_GAS_URL=<כתובת ה-/exec>
AQA_GAS_SECRET=<אותו ערך כמו AQA_MAIL_GAS_SECRET>
AQA_D1_ACCOUNT_ID=<...>
AQA_D1_DATABASE_ID=<...>
AQA_D1_API_TOKEN=<טוקן שמוגבל ל-D1 של Q&A>
AQA_PUBLIC_BASE_URL=https://katya-alon.com
AQA_DISPATCH_LIMIT=10
```

`AQA_MAIL_PROVIDER` חובה (`gas` או `resend`). אין מעבר אוטומטי בין ספקים.

## 3. בדיקה מוקדמת (preflight): לא שולחת ולא משנה כלום

```sh
cd ~/projects/katya-alon-site
(set -a; . ~/.local/share/katya-article-qa/dispatcher.env; set +a; node qa/scripts/dispatch-notifications.mjs --preflight)
```

תוצאה תקינה: `"provider":"gas"`, שדה `remainingQuota`, ורשימת `jobs` לפי נמען ומצב. אם מופיע `blocked`:

| ערך | מה לבדוק |
|---|---|
| `gas_unauthorized` | הסוד בשרת שונה מהסוד ב-Apps Script |
| `gas_not_configured` | חסרה Script Property או שכתובת לא תקינה |
| `gas_stale_timestamp` | שעון השרת לא מסונכרן |
| `gas_unreachable` | כתובת `/exec` שגויה, או שהגישה אינה Anyone |

**לפני ההפעלה בודקים את `jobs`:** כל התראה שב-`pending` **תישלח**. כדי לא לשלוח התראות ישנות, מריצים ב-D1 Console (החליפו את התאריך):

```sql
UPDATE notifications SET state='failed', last_error='rollout_skipped'
WHERE state='pending' AND available_at < '2027-01-01T00:00:00.000Z';
```

אפשר להחזיר כל אחת מהן לתור בכפתור "ניסיון חוזר לשליחה" בלוח.

## 4. הפעלה

מייל לשואל/ת יוצא רק אם התשובה מופיעה בעמוד הציבורי, כלומר ה-Worker של Q&A פעיל (`AQA_ENABLED=true` ו-Release). עד אז ההתראה ממתינה.

1. בקובץ התצורה משנים ל-`AQA_DISPATCHER_ENABLED=true`.
2. מתקינים ומריצים פעם אחת, ובודקים את הפלט ואת תיבות המייל:
   ```sh
   cd ~/projects/katya-alon-site
   cp qa/dashboard/article-qa-dispatcher.{service,timer} ~/.config/systemd/user/
   systemctl --user daemon-reload
   systemctl --user start article-qa-dispatcher.service
   journalctl --user -u article-qa-dispatcher.service -n 5 --no-pager
   ```
3. רק אם תקין: `systemctl --user enable --now article-qa-dispatcher.timer`. כדי שהטיימר ירוץ גם בלי התחברות: `loginctl enable-linger "$USER"`.

כדי לראות מצבי שליחה בלוח מפעילים אותו מחדש (ההתחברות הקיימת תתנתק): `systemctl --user restart article-qa-dashboard.service`.

## בדיקה ידנית של "לא ודאי"

```sql
SELECT id, question_id, recipient FROM notifications WHERE last_error='ambiguous_provider_failure';
```

בודקים בתיקיית "נשלחו" של החשבון השולח (ב-Resend: ביומן הספק). אחר כך, לפי הממצא:

```sql
-- נשלח
UPDATE notifications SET state='sent', sent_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), ambiguous_until=NULL, last_error='' WHERE id='<id>';
-- לא נשלח: מזהה חדש, כדי שיומן השליחות לא יחסום
UPDATE notifications SET state='pending', attempts=0, available_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), ambiguous_until=NULL, last_error='', idempotency_key=idempotency_key||':r1' WHERE id='<id>';
```

## ביטול (rollback)

- **עצירה מיידית:** `systemctl --user disable --now article-qa-dispatcher.timer` וגם `AQA_DISPATCHER_ENABLED=false`. ההתראות נשארות בתור.
- **סגירת נקודת הקצה:** ב-Apps Script, Manage deployments ← Archive.
- **חזרה ל-Resend:** קודם עוצרים, ומוודאים שאין שורות `processing` או `pending` עם `last_error` מסוג `gas_unreachable` / `lease_expired` (ייתכן שכבר נשלחו). אחר כך `AQA_MAIL_PROVIDER=resend` עם משתני Resend מ-`DISPATCHER_SEO.md`, ו-preflight.
- **ביטול הקוד:** revert ל-PR. אין migration ואין שינוי במבנה הנתונים.

## מגבלות

- מכסת MailApp נקבעת על ידי Google (בחשבון Gmail רגיל כ-100 נמענים ביום, ב-Workspace יותר) ומשותפת לכל הסקריפטים של אותו חשבון.
- נקודת הקצה פתוחה לאינטרנט (כך עובד Web app); ההגנה היא החתימה. אם הסוד דלף, מחליפים אותו בשני הצדדים.
- ההתראה לשואל/ת נשלחת בעברית ופעם אחת בלבד; עריכת תשובה לא שולחת שוב.
- אם ה-dispatcher נעצר באמצע שליחה ולא רץ יותר מ-7 ימים, ההתראה עוברת לבדיקה ידנית.
