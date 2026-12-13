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

כל מה שהשלט בדפדפן עושה זמין גם ב־HTTP עם JSON. התיעוד באנגלית, ומקורו אחד: כל תחום מתאר את הנתיבים שלו ב־`src/<תחום>/core/api-doc.ts`, ליד הקוד שמטפל בהם.

| מה | איפה |
|---|---|
| מפרט OpenAPI 3.1 של הנתיבים הפעילים | `GET /api/openapi.json` |
| אינדקס המדריכים לסוכנים | `GET /llms.txt` |
| מדריך אחד, ב־Markdown | `GET /api/docs/<name>`. המקור: [`docs/agents/`](docs/agents/getting-started.md) |
| מיומנות (skill) לסוכנים | [`skills/lg-tv-remote/SKILL.md`](../../skills/lg-tv-remote/SKILL.md) |

טבלאות העיון במדריכים ובמיומנות נבנות מהמפרט. אחרי שינוי בתיאור של נתיב, או במדריך, מריצים:

```bash
bun run --cwd packages/app docs:agents
```

הפקודה ממלאת את הטבלאות ומטמיעה את המדריכים בשרת (`src/api/core/guides.generated.ts`). הבדיקות נכשלות אם משהו לא עודכן, אם נתיב רשום בשרת בלי תיאור, או אם דוגמה במפרט נדחית על ידי הקוד.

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
