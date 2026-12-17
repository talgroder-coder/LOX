# בונה את האתר המוכן (docs/) מקבצי המקור (src/). הרצה: python3 build.py
import hashlib, json, os, re, shutil
R = os.path.dirname(os.path.abspath(__file__)); S = R + '/src'; O = R + '/docs'
os.makedirs(O + '/assets', exist_ok=True)
rd = lambda p: open(S + '/' + p, encoding='utf-8').read()
logo = rd('assets/logo.svg').replace('<svg ', '<svg aria-hidden="true" ', 1)
open(O + '/lox.js', 'w', encoding='utf-8').write('window.LOX=Object.assign({logo:' + json.dumps(logo, ensure_ascii=False) + '},window.LOX||{});\n' + rd('app.js'))
open(O + '/lox.css', 'w', encoding='utf-8').write(rd('base.css') + '\n' + rd('d1.css') + '\n' + rd('d1-desktop.css') + '\n.r-img,.tstrip,.mcta{display:none}\n')
for f in os.listdir(S + '/assets'):
    if f.endswith(('.jpg', '.png')) or f == 'favicon.svg': shutil.copy(S + '/assets/' + f, O + '/assets/' + f)
ver = lambda f: hashlib.sha256(open(O + '/' + f, 'rb').read()).hexdigest()[:8]
fonts = 'Rubik:wght@300;400;500;700;800&family=IBM+Plex+Sans+Hebrew:wght@200;300;400;500;700'
cfg = json.dumps({'fitGrid': True, 'howTitle': 'איך זה עובד?', 'howSteps': ['מזמינים מנעול + התקנה', 'נכנסים לבית ללא מפתח', 'מקבלים אחריות ותמיכה לשנה'], 'howImgs': ['box', 'pad', 'real'], 'shopBuy': True, 'noFit': True, 'noCheck': True, 'twoPlans': True, 'leadsUrl': 'https://script.google.com/macros/s/AKfycbxS3x0BUPnJ5VnvGK_6i8nZO6iU3FC8K-kdjKf1WUvfGiVAP8DZ3cm1ZHFThO3P6QPYxg/exec', 'colorPick': True, 'noCta': True, 'planLabel': 'בחרו חבילה', 'planNames': {'install': 'כולל התקנה', 'cyl': 'כולל החלפת צילינדר'}, 'buyFaq': True, 'optH2': True, 'colorLabel': 'בחרו צבע', 'planRows': [['מנעול חכם LOX', 0], ['משלוח עד הבית', 6], ['12 חודשי אחריות', 10], ['התקנה על ידי מנעולן מקצועי', 7]]}, ensure_ascii=False)
open(O + '/index.html', 'w', encoding='utf-8').write(f'''<!DOCTYPE html>
<html lang="he" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#ffffff">
<title>LOX</title>
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
<link rel="icon" href="assets/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="assets/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family={fonts}&display=swap" rel="stylesheet">
<link rel="stylesheet" href="lox.css?v={ver('lox.css')}">
<style>{rd('d1-light.css')}</style></head>
<body class="js-anim v-light"><div id="app"></div>
<script>window.LOX={cfg};</script><script src="lox.js?v={ver('lox.js')}"></script></body></html>''')
open(O + '/.nojekyll', 'w').close()
open(O + '/CNAME', 'w').write('loxsmartlock.com\n')
print('built', sorted(os.listdir(O)))
