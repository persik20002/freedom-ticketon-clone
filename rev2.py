import urllib.request, urllib.parse, http.cookiejar, re, html, json, uuid, sys
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
IMG_URL = "https://files.catbox.moe/vaujeu.png"
OUT = r"C:\Users\manul\Desktop\сайттт"

cj = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
opener.addheaders = [("User-Agent", UA), ("Accept-Language", "en-US,en;q=0.9,ru;q=0.8")]

def fetch(url, timeout=60):
    try:
        with opener.open(url, timeout=timeout) as r:
            return r.status, r.read().decode("utf-8", "replace"), r.geturl()
    except Exception as e:
        return None, repr(e), url

def text_of(t):
    x = re.sub(r"<script.*?</script>", " ", t, flags=re.S)
    x = re.sub(r"<style.*?</style>", " ", x, flags=re.S)
    x = re.sub(r"<[^>]+>", " ", x)
    return html.unescape(re.sub(r"\s+", " ", x))

def report(name, st, txt, url):
    print("=" * 20, name, st, len(txt) if txt else 0, url[:200])
    if txt and len(txt) > 200:
        open(OUT + "\\" + name + ".html", "w", encoding="utf-8").write(txt)
        print(text_of(txt)[:1500])
        print("--- links ---")
        seen = set()
        for u in re.findall(r'https?://[^"\\<> ]+', txt):
            u = u.replace("\\u003d", "=").replace("\\u0026", "&")
            if any(x in u for x in ["google.", "gstatic", "googleusercontent", "schema.org", "yandex.", "yastatic", "bing.com", "microsoft"]):
                continue
            if u in seen: continue
            seen.add(u)
            print(u[:250])
            if len(seen) > 60: break

# Yandex by URL
st, txt, url = fetch("https://yandex.com/images/search?rpt=imageview&url=" + urllib.parse.quote(IMG_URL, safe=""))
report("yandex_url", st, txt, url)

# Google Lens redirect follow
st, txt, url = fetch("https://lens.google.com/uploadbyurl?url=" + urllib.parse.quote(IMG_URL, safe=""))
report("lens2", st, txt, url)
if st == 200:
    st2, txt2, url2 = fetch(url)
    report("lens_final", st2, txt2, url2)

# TinEye
st, txt, url = fetch("https://tineye.com/search?url=" + urllib.parse.quote(IMG_URL, safe=""))
report("tineye", st, txt, url)
