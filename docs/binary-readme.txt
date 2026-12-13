lg-remote-control

חלצו את הארכיון לתיקייה והשאירו את ui/ לצד קובץ ההרצה.
ב־Linux הפעילו ./lg-remote-control וב־Windows הפעילו .\lg-remote-control.exe.
פתחו את הממשק בכתובת http://localhost:3006.
אם יש לכם רשימת מסכים או הגדרות ניגון, צרו לצד קובץ ההרצה את data/
ושמרו בו את tvs.json ואת presets.json בהתאמה. הארכיון מגיע ללא נתוני משתמש.

משתני סביבה אופציונליים

PORT — הפורט של השרת (ברירת מחדל 3006).
MODULES — רשימת מודולים מופרדת בפסיקים (ui,webos,wol,dlna,presets).
TVS_FILE — נתיב לרשימת המסכים (ברירת מחדל data/tvs.json).
PRESETS_FILE — נתיב להגדרות הניגון (ברירת מחדל data/presets.json).
UI_DIR — נתיב לקבצי הממשק (ברירת מחדל ui/).
DLNA_INTERFACES — רשימת ממשקי רשת לגילוי DLNA, מופרדת בפסיקים.

נתיבים יחסיים נפתרים ביחס לתיקייה של קובץ ההרצה.
