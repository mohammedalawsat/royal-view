"""يبني نسخة الموقع (web/) اللي تشتغل على Supabase وتنرفع على Netlify أو Vercel أو GitHub Pages.
الاستعمال: python3 web-src/build_web.py
"""
import os, shutil, base64
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..') + '/'
OUT = R + 'web/'

css = open(R + 'public/style.css').read()
app = open(R + 'public/app.js').read()
schema = open(R + 'schema.js').read()
demo = open(R + 'demo/demo.js').read()
html = open(R + 'public/index.html').read()
shutil_files = ['i18n-dict.js', 'i18n.js']
LOGO = 'data:image/svg+xml;base64,' + base64.b64encode(open(R + 'public/logo.svg', 'rb').read()).decode()

def rep(s, a, b, count=1):
    assert a in s, a[:60]
    return s.replace(a, b) if count == 0 else s.replace(a, b, count)

def cut(s, start, end):
    i = s.index(start); j = s.index(end, i)
    return s[:i] + s[j:]

app = rep(app, "\nboot();\n", "\n")
app = rep(app, 'href="#/${k}"', 'href="#"', 0)
app = rep(app, '⬇️ تصدير Excel', '📋 نسخ لإكسل')
schema = rep(schema, "module.exports = { modules, ACTIONS, PERMISSION_MODULES, CURRENCIES };", "return { modules, ACTIONS, PERMISSION_MODULES, CURRENCIES };")

# بالموقع الحقيقي نستعمل خريطة البرنامج الأصلية (OpenStreetMap / كوكل) والطباعة الحقيقية
demo = cut(demo, 'function setupPicker(', 'async function setupMedia(')
demo = cut(demo, '// ---- الطباعة والتنزيل', "document.addEventListener('click', async (e) => {\n  const a = e.target.closest('a[href^=\"#doc-\"]');")
demo = demo.replace('<p class="muted" style="font-size:13px">بالنسخة الكاملة هذي الصفحة تصير رابط مستقل تنشره على الفيسبوك أو ترسله للزبون، ويفتحه بدون تسجيل دخول.</p>', '')

demo += '\n' + open(R + 'public/plus.js').read()

body = html.split('<body>')[1].split('<script')[0]
body = body.replace('/logo.svg', 'logo.svg')
body = rep(body, '<span class="name" id="userName"></span>', '<span class="sync-state" id="syncState">☁️ محفوظ</span><span class="name" id="userName"></span>')

extra_css = """
body{font-family:'Tajawal','Segoe UI',Tahoma,Arial,sans-serif}
.sync-state{font-size:12px;color:#1e8e4e;background:#e9f6ef;border-radius:20px;padding:3px 10px;white-space:nowrap}
.sync-state.bad{color:#b3261e;background:#fdecea}
.first-hint{background:#fff7e0;border:1px solid #f0dca0;color:#7a5a00;border-radius:9px;padding:8px 10px;font-size:13px;margin-bottom:12px;line-height:1.8}
#cloudScreen{position:fixed;inset:0;z-index:9999;background:linear-gradient(135deg,#0f5c4d,#0b3b33);display:flex;align-items:center;justify-content:center;padding:20px}
#cloudScreen .cloud-box{background:#fff;border-radius:18px;padding:28px 22px;text-align:center;max-width:380px;width:100%}
#cloudScreen h2{margin:8px 0 4px;color:#0f5c4d}
#cloudScreen .input{margin:6px 0;direction:ltr;text-align:left}
input,select,textarea{font-size:16px}
@media(max-width:600px){.toolbar .input{max-width:none!important;flex:1 1 140px}.modal-bg{padding:8px 4px}.modal-body{padding:14px}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.stat .value{font-size:19px}}
"""

setup_js = r"""
// إذا ما انضبط ملف config.js، نطلب رابط ومفتاح Supabase مرة وحدة ونحفظهم بهذا الجهاز
(function () {
  const c = window.RV_CONFIG || {};
  if (c.supabaseUrl && c.supabaseKey) return;
  try { const s = JSON.parse(localStorage.getItem('rv-config') || 'null'); if (s && s.supabaseUrl && s.supabaseKey) window.RV_CONFIG = s; } catch { /* */ }
})();
function rvSetupScreen() {
  const el = document.createElement('div'); el.id = 'cloudScreen';
  el.innerHTML = `<form class="cloud-box" id="rvSetup"><img src="logo.svg" alt="" width="72"><h2>ربط قاعدة البيانات</h2>
    <p class="muted" style="font-size:13px">من Supabase: Project Settings ← API، انسخ Project URL و anon public key.</p>
    <input class="input" name="u" placeholder="https://xxxx.supabase.co" required>
    <input class="input" name="k" placeholder="anon public key" required>
    <button class="btn primary block" style="margin-top:10px">حفظ</button></form>`;
  document.body.appendChild(el);
  el.querySelector('#rvSetup').onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    localStorage.setItem('rv-config', JSON.stringify({ supabaseUrl: f.u.value.trim().replace(/\/+$/, ''), supabaseKey: f.k.value.trim() }));
    location.reload();
  };
}
"""

out = f"""<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>رويال فيو</title>
<link rel="icon" href="logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="vendor/leaflet/leaflet.css">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700&display=swap" rel="stylesheet">
<style>{css}{extra_css}</style>
</head>
<body>{body}
<script src="vendor/leaflet/leaflet.js"></script>
<script src="vendor/supabase.js"></script>
<script src="config.js"></script>
<script>window.LOGO_URL = 'logo.svg'; window.HTML2PDF_SRC = 'vendor/html2pdf/html2pdf.bundle.min.js';</script>
<script>{setup_js}</script>
<script src="i18n-dict.js"></script>
<script src="i18n.js"></script>
<script src="rv-supabase.js"></script>
<script>
const SCHEMA = (function () {{
{schema}
}})();
{app}
{demo}
if (window.RV_AUTH) rvStart(); else rvSetupScreen();
</script>
</body>
</html>
"""

os.makedirs(OUT + 'vendor/leaflet', exist_ok=True)
os.makedirs(OUT + 'vendor/html2pdf', exist_ok=True)
open(OUT + 'index.html', 'w').write(out)
shutil.copy(R + 'public/logo.svg', OUT + 'logo.svg')
shutil.copy(R + 'web-src/rv-supabase.js', OUT + 'rv-supabase.js')
for f in shutil_files: shutil.copy(R + 'public/' + f, OUT + f)
if not os.path.exists(OUT + 'config.js'):
    open(OUT + 'config.js', 'w').write("// رابط ومفتاح Supabase (المفتاح العام anon مخصص للمتصفح وآمن ينحط هنا)\nwindow.RV_CONFIG = {\n  supabaseUrl: '',\n  supabaseKey: '',\n};\n")
NM = R + 'node_modules/'
for f in ['leaflet.css', 'leaflet.js']:
    shutil.copy(NM + 'leaflet/dist/' + f, OUT + 'vendor/leaflet/' + f)
shutil.copytree(NM + 'leaflet/dist/images', OUT + 'vendor/leaflet/images', dirs_exist_ok=True)
shutil.copy(NM + 'html2pdf.js/dist/html2pdf.bundle.min.js', OUT + 'vendor/html2pdf/')
SB = os.environ.get('SUPABASE_UMD') or NM + '@supabase/supabase-js/dist/umd/supabase.js'
shutil.copy(SB, OUT + 'vendor/supabase.js')
print('built', OUT, len(out))
