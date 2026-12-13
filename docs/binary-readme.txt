lg-remote-control

חלצו את הארכיון לתיקייה והשאירו את ui/ לצד קובץ ההרצה.
ב־Linux x64 או arm64 עם glibc הפעילו ./lg-remote-control.
ב־Windows x64 הפעילו lg-remote-control.exe והשאירו את חלון הקונסול פתוח בזמן השימוש.
פתחו את הממשק בכתובת http://localhost:3006.
אם יש לכם רשימת מסכים או הגדרות ניגון, צרו לצד קובץ ההרצה את data/
ושמרו בו את tvs.json ואת presets.json בהתאמה. הארכיון מגיע ללא נתוני משתמש.
אפשר לשמור ב־data/pages.json רשימת דפים לפתיחה בדפדפן הטלוויזיה.
מבנה לדוגמה
[{ "name": "Example", "url": "https://example.com" }]
כל כתובת צריכה להתחיל ב־http:// או ב־https://. הרשימה ריקה כשהקובץ חסר.

משתני סביבה אופציונליים

PORT — הפורט של השרת (ברירת מחדל 3006).
MODULES — רשימת מודולים מופרדת בפסיקים (ui,webos,wol,dlna,presets).
TVS_FILE — נתיב לרשימת המסכים (ברירת מחדל data/tvs.json).
PRESETS_FILE — נתיב להגדרות הניגון (ברירת מחדל data/presets.json).
PAGES_FILE — נתיב לדפים השמורים (ברירת מחדל data/pages.json).
UI_DIR — נתיב לקבצי הממשק (ברירת מחדל ui/).
DLNA_INTERFACES — רשימת ממשקי רשת לגילוי DLNA, מופרדת בפסיקים.

נתיבים יחסיים נפתרים ביחס לתיקייה של קובץ ההרצה.
