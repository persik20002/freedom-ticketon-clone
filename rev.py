import urllib.request, urllib.parse, uuid, json, ssl, re

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
IMG = r"C:\Users\manul\Desktop\сайттт\preview.png"

def get(url, timeout=60, headers=None):
    h = {"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9,ru;q=0.8"}
    if headers: h.update(headers)
    req = urllib.request.Request(url, headers=h)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read().decode("utf-8", "replace"), r.geturl()

def post_file(url, field, path, extra_fields=None):
    boundary = "----WebKitFormBoundary" + uuid.uuid4().hex
    with open(path, "rb") as f: data = f.read()
    parts = []
    for k, v in (extra_fields or {}).items():
        parts.append(("--" + boundary + "\r\n").encode())
        parts.append((f'Content-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n').encode())
    parts.append(("--" + boundary + "\r\n").encode())
    parts.append((f'Content-Disposition: form-data; name="{field}"; filename="preview.png"\r\n').encode())
    parts.append(b"Content-Type: image/png\r\n\r\n")
    parts.append(data)
    parts.append(("\r\n--" + boundary + "--\r\n").encode())
    body = b"".join(parts)
    req = urllib.request.Request(url, data=body, headers={"User-Agent": UA, "Content-Type": "multipart/form-data; boundary=" + boundary}, method="POST")
    with urllib.request.urlopen(req, timeout=90) as r:
        return r.status, r.read().decode("utf-8", "replace"), r.geturl()

# Yandex CBIR upload
try:
    st, txt, url = post_file("https://yandex.com/images-apphost/image-download?cbird=111&images_avatars_size=preview&images_avatars_namespace=images-cbir", "upfile", IMG)
    print("YANDEX UPLOAD", st, txt[:800])
    open(r"C:\Users\manul\Desktop\сайттт\yandex_upload.json", "w", encoding="utf-8").write(txt)
except Exception as e:
    print("YANDEX UPLOAD ERR", repr(e))

# Google Lens by URL
try:
    st, txt, url = get("https://lens.google.com/uploadbyurl?url=" + urllib.parse.quote("https://files.catbox.moe/vaujeu.png", safe=""))
    print("LENS", st, url, len(txt))
    open(r"C:\Users\manul\Desktop\сайттт\lens.html", "w", encoding="utf-8").write(txt)
except Exception as e:
    print("LENS ERR", repr(e))

# Bing visual search by URL
try:
    st, txt, url = get("https://www.bing.com/images/search?view=detailv2&iss=sbi&form=SBIIDP&sbisrc=UrlPaste&q=imgurl:" + urllib.parse.quote("https://files.catbox.moe/vaujeu.png", safe=""))
    print("BING", st, url, len(txt))
    open(r"C:\Users\manul\Desktop\сайттт\bing.html", "w", encoding="utf-8").write(txt)
except Exception as e:
    print("BING ERR", repr(e))
