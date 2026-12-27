import re
import os
A=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..') + '/'
D=os.path.dirname(os.path.abspath(__file__)) + '/'
css=open(A+'public/style.css').read()
app=open(A+'public/app.js').read()
schema=open(A+'schema.js').read()
demo=open(D+'demo.js').read()
demo+='\n'+open(A+'public/plus.js').read()
html=open(A+'public/index.html').read()
i18n=open(A+'public/i18n-dict.js').read()+'\n'+open(A+'public/i18n.js').read()
import base64
LOGO='data:image/svg+xml;base64,'+base64.b64encode(open(A+'public/logo.svg','rb').read()).decode()
def rep(s,a,b,count=1):
    assert a in s, a[:60]
    return s.replace(a,b) if count==0 else s.replace(a,b,count)
app=rep(app,"\nboot();\n","\n")
app=rep(app,'href="#/${k}"','href="#"',0)
app=rep(app,'<button class="btn" onclick="window.print()">🖨️ طباعة</button>','',0)
app=rep(app,'⬇️ تصدير Excel','📋 نسخ لإكسل')
schema=schema.replace("module.exports = { modules, ACTIONS, PERMISSION_MODULES, CURRENCIES };","return { modules, ACTIONS, PERMISSION_MODULES, CURRENCIES };"); assert "module.exports" not in schema
body=html.split('<body>')[1].split('<script')[0]
body=body.replace('<div id="printArea"></div>','').replace('/logo.svg', LOGO)
body=rep(body,'<span class="name" id="userName"></span>','<span class="sync-state" id="syncState">☁️ محفوظ</span><span class="name" id="userName"></span>')
extra_css="""
:root{color-scheme:light}
body{font-family:'Tajawal','Segoe UI',Tahoma,Arial,sans-serif}
.sync-state{font-size:12px;color:#1e8e4e;background:#e9f6ef;border-radius:20px;padding:3px 10px;white-space:nowrap}
.sync-state.bad{color:#b3261e;background:#fdecea}
#cloudScreen{position:fixed;inset:0;z-index:9999;background:linear-gradient(135deg,#0f5c4d,#0b3b33);display:flex;align-items:center;justify-content:center;padding:20px}
#cloudScreen .cloud-box{background:#fff;border-radius:18px;padding:28px 22px;text-align:center;max-width:360px;width:100%}
#cloudScreen h2{margin:8px 0 4px;color:#0f5c4d}
.demo-hint{background:#fff7e0;border:1px solid #f0dca0;color:#7a5a00;border-radius:9px;padding:8px 10px;font-size:13px;margin-bottom:12px;line-height:1.8}
.demo-bar{background:#fff7e0;color:#7a5a00;font-size:13px;padding:6px 22px;border-bottom:1px solid #f0dca0}
svg.iraq{direction:ltr;width:100%;height:auto;display:block;max-height:520px}
.map-pick{height:auto}
input,select,textarea{font-size:16px}
@media(max-width:600px){.toolbar .input{max-width:none!important;flex:1 1 140px}.modal-bg{padding:8px 4px}.modal-body{padding:14px}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.stat .value{font-size:19px}}
"""
out=f"""<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>رويال فيو</title>
<link rel="icon" href="{LOGO}" type="image/svg+xml">
<meta name="claude:search" content="برنامج رويال فيو لإدارة شركة عقارية باللغة العربية. يسجل المستخدم دخوله ويتابع العقارات والعروض والخصومات وعقود الإيجار وتواريخ انتهائها والمبيعات والعمولات والملاك والمستأجرين وعقود التخويل وطلبات الزبائن ووصولات العربون والمتابعة اليومية وسلة المحذوفات، مع خريطة العراق وصلاحيات المستخدمين. واجهة لوحة تحكم خضراء من اليمين لليسار.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700&display=swap" rel="stylesheet">
<style>{css}{extra_css}</style>
</head>
<body>{body}
<script>window.LOGO_URL = '{LOGO}';</script>
<script>window.HTML2PDF_SRC = 'https://cdn.jsdelivr.net/npm/html2pdf.js@0.14.0/dist/html2pdf.bundle.min.js';</script>
<script>{i18n}</script>
<script>
const SCHEMA = (function () {{
{schema}
}})();
{app}
{demo}
rvStart();
</script>
</body>
</html>
"""
open(D+'index.html','w').write(out)
print(len(out))
