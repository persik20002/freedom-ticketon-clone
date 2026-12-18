import re, html, sys
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
t = open(r"C:\Users\manul\Desktop\сайттт\yandex_url.html", encoding="utf-8", errors="replace").read()
u = html.unescape(t)
for m in re.finditer(r"Real sister blowjob", u):
    s = max(0, m.start()-300); e = min(len(u), m.end()+300)
    print("...", u[s:e].replace("\n"," "), "...")
    print("-"*80)
