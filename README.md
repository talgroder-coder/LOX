# LOX

האתר של LOX, גרסת Light: מנעול חכם עם התקנה.

## מה יש כאן

- `docs/` – האתר המוכן. פותחים את `docs/index.html` דרך שרת, וזה עובד. כל התמונות בתוך `docs/assets/`.
- `src/` – קבצי המקור: `app.js` (התוכן והמסכים), `base.css` + `d1.css` + `d1-desktop.css` (העיצוב המשותף), `d1-light.css` (העיצוב של Light), ותמונות.
- `build.py` – בונה מחדש את `docs/` מתוך `src/`.

## בנייה מחדש

```
python3 build.py
```

## צפייה במחשב

```
cd docs
python3 -m http.server 8000
```

ואז לפתוח בדפדפן: http://localhost:8000

## העלאה לאוויר

אפשר להפעיל GitHub Pages מתוך התיקייה `docs/` (Settings ← Pages ← Branch: main, Folder: /docs).
