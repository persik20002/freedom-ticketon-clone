import re, html
t = open(r"C:\Users\manul\Desktop\сайттт\lens.html", encoding="utf-8", errors="replace").read()
# strip tags
txt = re.sub(r"<script.*?</script>", " ", t, flags=re.S)
txt = re.sub(r"<style.*?</style>", " ", txt, flags=re.S)
txt = re.sub(r"<[^>]+>", " ", txt)
txt = html.unescape(re.sub(r"\s+", " ", txt))
print(txt[:3000])
print("-----LINKS-----")
urls = re.findall(r'https?://[^"\\<> ]+', t)
seen=set()
for u in urls:
    u=u.replace("\\u003d","=").replace("\\u0026","&")
    if any(x in u for x in ["google","gstatic","googleusercontent","schema.org","youtube.com/img"]): continue
    if u in seen: continue
    seen.add(u)
    print(u[:220])
