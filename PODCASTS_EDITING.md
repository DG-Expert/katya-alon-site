# הוספת פודקאסט או ראיון

המקור היחיד לפרקי המרכז הוא `content/podcasts.yaml`.

1. הוסיפו פריט חדש ל־`episodes` עם `slug` ייחודי באנגלית, מזהה YouTube בן 11 תווים, קישור המקור ומלל בשלוש השפות.
2. ציינו `start_seconds` לכל שפה. השתמשו רק בעובדות שסופקו על ידי בעלת האתר; אין להוסיף תאריך, משך, שם מארח או נתוני YouTube שלא אומתו.
3. לכל פרק נוצר עמוד צפייה משלו בכתובת `/podcasts/<slug>/`, כי גוגל מכניסה סרטון לאינדקס רק מעמוד שהסרטון הוא עיקרו. מלאו `seo_title` ו־`meta_description`, וגם `uploaded`: תאריך ההעלאה ל־YouTube בפורמט `YYYY-MM-DD`. בלי `uploaded` העמוד עולה ללא סימון הסרטון לגוגל.
4. עדכנו את `sitemap.xml` בעזרת `node scripts/build-pages.mjs --write-sitemap`.
5. הריצו `node scripts/build-pages.mjs "$(mktemp -d)"` ואת בדיקות ה־Node. הפרקים יופיעו ככרטיסים נוספים באותו מרכז.
