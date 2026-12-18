import re, html, json, sys
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
t = open(r"C:\Users\manul\Desktop\сайттт\yandex_url.html", encoding="utf-8", errors="replace").read()
# find all site entries with title/url
for m in re.finditer(r'"title":"([^"]{5,300})".{0,400}?"url":"(https?://[^"]+)"', t):
    title = m.group(1).encode().decode("unicode_escape", "ignore")
    url = m.group(2)
    print(title[:160], "|", url[:200])
print("=== count:", len(re.findall(r'"title":"', t)))
