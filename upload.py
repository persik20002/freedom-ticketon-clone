import urllib.request, uuid, json, sys

path = r"C:\Users\manul\Desktop\сайттт\preview.png"
boundary = "----WebKitFormBoundary" + uuid.uuid4().hex
with open(path, "rb") as f:
    data = f.read()

parts = []
parts.append(("--" + boundary + "\r\n").encode())
parts.append(b'Content-Disposition: form-data; name="reqtype"\r\n\r\nfileupload\r\n')
parts.append(("--" + boundary + "\r\n").encode())
parts.append(('Content-Disposition: form-data; name="fileToUpload"; filename="preview.png"\r\n').encode())
parts.append(b"Content-Type: image/png\r\n\r\n")
parts.append(data)
parts.append(("\r\n--" + boundary + "--\r\n").encode())
body = b"".join(parts)

req = urllib.request.Request(
    "https://catbox.moe/user/api.php",
    data=body,
    headers={"Content-Type": "multipart/form-data; boundary=" + boundary, "User-Agent": "Mozilla/5.0"},
    method="POST",
)
try:
    with urllib.request.urlopen(req, timeout=90) as r:
        print(r.status, r.read().decode("utf-8", "replace")[:1000])
except Exception as e:
    print("ERR", repr(e))
