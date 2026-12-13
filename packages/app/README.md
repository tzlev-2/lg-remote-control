# app

שרת אחד לשלט, להדלקת מסכים ולניגון DLNA. כל מודול אפשר להפעיל או לכבות.

הקוד מחולק לפי תחומי אחריות תחת `src/`. תרחיש ההדלקה והניגון נמצא ב־`playback`, והחוזה המשותף עם השלט מיוצא דרך `app/contract`.

### Bun

משורש הריפו:

```bash
bun run --cwd packages/app start
```

### Node.js 24 ומעלה

מתקינים את תלויות ה־workspace עם Bun, בונים את הכניסה ל־Node ומריצים את התוצר עם Node. הנתיב `packages/app/dist` שומר על ברירות המחדל של נתיבי הקונפיגורציה ביחס לשורש הריפו.

```bash
bun install --frozen-lockfile --linker hoisted
bun build packages/app/src/main.node.ts --target=node --conditions=bun --outfile=packages/app/dist/main.node.mjs
node packages/app/dist/main.node.mjs
```

הדגל `--conditions=bun` מאפשר לבונה להשתמש בקוד המקור של התלות המוצמדת ב־`dlna.js`, כי עותק ה־Git מגיע בלי `dist`. התוצר מיועד ל־Node. לשתי הכניסות אותם משתני סביבה.

| משתנה | ברירת מחדל | |
|---|---|---|
| `PORT` | `3006` | |
| `MODULES` | `ui,webos,wol,dlna,presets` | המודולים הפעילים |
| `TVS_FILE` | `data/tvs.json` | רשימת המסכים |
| `PRESETS_FILE` | `data/presets.json` | הפריסטים הקיימים |
| `UI_DIR` | `packages/webos-remote-ui/build` | הממשק הבנוי |
| `DLNA_INTERFACES` | כל הרשתות | כתובת המחשב ברשת של המסכים, למשל `192.168.1.50` |

מומלץ לקבוע `DLNA_INTERFACES` במחשב עם VPN או מכונות וירטואליות. אחרת שרת קבצים שרץ על אותו מחשב עלול להימצא בכתובת שהמסך לא מגיע אליה.

## רשימת המסכים

```json
[
  {
    "name": "Living-Room",
    "label": "סלון",
    "ip": "192.168.1.42",
    "mac-address": "AA:BB:CC:DD:EE:FF",
    "wol_broadcast": "192.168.1.255",
    "client-key": "נשמר אוטומטית אחרי אישור על המסך",
    "udn": "לא חובה. בלעדיו המסך מזוהה ב־DLNA לפי ה־IP"
  }
]
```

קובץ `tv-list.json` מהשרת הישן מתאים כמו שהוא. השרת כותב לקובץ כשמסך נותן מפתח חדש, וכשעורכים את הרשימה במסך ההגדרות.

`name` הוא מזהה קבוע, ו־`label` הוא השם שמוצג בשלט. שינוי שם בהגדרות משנה את `label`.

**השרת לא בודק מי מתחבר.** אם הוא נגיש מהאינטרנט, צריך לפניו שירות כניסה, כמו Cloudflare Access.

## API לסוכנים ולסקריפטים

כל מה שהשלט בדפדפן עושה זמין גם ב־HTTP עם JSON. הדוגמאות מניחות `BASE=http://<השרת>:3005`.

### ניגון, הדלקה ופריסטים

| בקשה | מה עושה |
|---|---|
| `GET /api/tvs` | המסכים. ה־`id` של כל מסך משמש בשאר הנתיבים |
| `POST /api/wake` עם `{"macAddress":"…","ipAddress":"…","broadcast":"…"}` | מדליק מסך ומחכה עד 45 שניות שיענה. מחזיר `{"status":"awake"}` או `offline`. הערכים נמצאים ב־`/api/tvs` (`mac-address`, ‏`wol_broadcast`) |
| `GET /api/media`, ‏`GET /api/media/:id/items?folder=…` | שרתי המדיה ותוכן תיקייה. בלי `folder` מקבלים את השורש |
| `POST /api/players/:id` עם `{"action":"play","server":"…","folder":"…"}` | מנגן תיקייה במסך. פעולות נוספות: `add`, ‏`pause`, ‏`resume`, ‏`stop`, ‏`next`, ‏`previous`, ‏`seek` (`seconds`), ‏`jump`, ‏`remove`, ‏`move`, ‏`clear`, ‏`cancel` |
| `GET /api/players/:id/events` | מצב הניגון כזרם SSE |
| `GET /api/presets`, ‏`GET /api/play-preset/:name` | הפריסטים. קריאה לפריסט מפעילה אותו, או עוצרת אם כבר מתנגן |

### שלט: סשן לכל חיבור

פותחים חיבור למסך ומקבלים מזהה סשן. כל פקודה נשלחת עם המזהה, ובסוף סוגרים. חיבור שלא השתמשו בו 5 דקות נסגר לבד. אפשר עד 4 חיבורים לכל מסך.

```bash
S=$(curl -s -X POST "$BASE/api/tvs/Turciz-Basement/sessions" | jq -r .session)
curl -s -X POST "$BASE/api/sessions/$S" -H 'content-type: application/json' -d '{"action":"toast","message":"שלום"}'
curl -s -X POST "$BASE/api/sessions/$S" -H 'content-type: application/json' -d '{"action":"press","name":"HOME"}'
curl -s -X POST "$BASE/api/sessions/$S" -H 'content-type: application/json' -d '{"action":"screenshot"}'   # מחזיר url לתמונה בשרת
curl -s -X DELETE "$BASE/api/sessions/$S"
```

| בקשה | תשובה |
|---|---|
| `POST /api/tvs/:id/sessions` | ‏201 עם `{"session":"…","tv":"…","expiresIn":300}` |
| `POST /api/sessions/:sid` עם `{"action":…}` | `{"ok":true}`, ולפעמים תוצאה |
| `DELETE /api/sessions/:sid` | `{"ok":true}` |
| `GET /api/sessions` | הסשנים הפתוחים |

| `action` | שדות | תוצאה |
|---|---|---|
| `press` | `name`: ‏`HOME`, ‏`BACK`, ‏`UP`, ‏`DOWN`, ‏`LEFT`, ‏`RIGHT`, ‏`ENTER`, ‏`EXIT`, ‏`MENU` ועוד | |
| `move`, ‏`scroll` | `dx`, ‏`dy`: מספרים בין ‎-64 ל־64, יחסית למיקום הנוכחי. ‏x חיובי ימינה ו־y חיובי מטה | צעד אחד של הסמן או של גלילה. צעד גדול יותר נבלע במסך, ולכן הזזה ארוכה היא כמה בקשות. אחרי כמה שניות בלי תנועה הסמן נעלם, וכנראה חוזר למרכז המסך |
| `click` | | לחיצה במקום שבו הסמן נמצא |
| `volume` | | `volume`, ‏`muted` |
| `setVolume` | `volume` (0–100) | |
| `volumeUp`, ‏`volumeDown` | | |
| `mute` | `mute`: ‏`true` או `false` | |
| `media` | `media`: ‏`play`, ‏`pause`, ‏`stop`, ‏`rewind`, ‏`fastForward` | |
| `launch` | `id` של אפליקציה, ‏`contentId` ו־`params` לא חובה | |
| `closeApp` | `id` | |
| `foregroundApp` | | `payload.appId` הוא האפליקציה הפתוחה |
| `listApps` | | `apps`: ‏`id` ו־`title` |
| `text`, ‏`enter`, ‏`delete` | `text` (ל־`text`) | הקלדה בשדה פתוח במסך |
| `toast` | `message` | הודעה קצרה על המסך |
| `screenshot` | | `imageUri` במסך, ו־`url` דרך השרת (`/proxy?url=…`) |
| `turnOff` | | כיבוי. הסשן נסגר |
| `call` | `uri` שמתחיל ב־`ssap://`, ‏`payload` לא חובה | `payload`: התשובה של המסך כמו שהיא |

שגיאות מחזירות `{"error":"…"}`:

| קוד | מתי |
|---|---|
| 400 | גוף בקשה או פקודה לא תקינים |
| 404 | המסך או הסשן לא נמצאו |
| 409 | המסך לא צומד, או שהמפתח השמור לא התקבל. צימוד נעשה פעם אחת מהשלט בדפדפן, ליד המסך |
| 410 | הסשן נסגר: אחרי 5 דקות בלי שימוש, או כי המסך סגר את החיבור. פותחים חדש |
| 429 | כבר פתוחים 4 חיבורים למסך |
| 502 | המסך סירב לפקודה |
| 504 | המסך לא ענה. בפתיחה זה לרוב מסך כבוי: מדליקים ב־`/api/wake` |

## בדיקת גבולות הקוד

```bash
bun install --frozen-lockfile --linker hoisted
bun test packages/app packages/wake-on-lan
bun run --cwd packages/app lint:deps
bun run --cwd packages/app check:scriptc
```

בדיקות הטוהר סורקות את הליבות ואת `app/contract`. ‏`runtime-boundary.test.ts` ו־`lint:deps` אוכפים את גבול סביבת הריצה. הקוד הייעודי ל־Bun נמצא ב־`src/main.bun.ts` וב־`src/runtime/bun.ts`, והקוד הייעודי ל־Node נמצא ב־`src/main.node.ts` וב־`src/runtime/node.ts`. השרת המשותף מקבל את הממשק `Runtime` מ־`src/runtime/ports.ts`. ‏`lint:deps` בודק גם את גבולות התחומים. התקנה עם `--linker hoisted` מאפשרת ל־dependency-cruiser לטעון את קומפיילר TypeScript של ה־workspace.

## תלות ב־dlna.js

התלות מוצמדת לקומיט של התג [v0.4.0-build.1](https://github.com/MusiCode1/DLNA.js/tree/v0.4.0-build.1), שכולל את `dist` עבור Node ו־scriptc. ההתקנה מ־Git נשארת עד פרסום `dlna.js@0.4.0` ב־npm. לאחר הפרסום אפשר לעדכן את התלות ל־`^0.4.0`, לחדש את `bun.lock` ולהריץ את בדיקות ה־CI.
