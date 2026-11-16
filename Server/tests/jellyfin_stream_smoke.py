"""Stream authorization regression: set PLATEA_TEST_URL, PLATEA_TEST_TOKEN and PLATEA_TEST_ITEM."""

import json
import os
import urllib.error
import urllib.parse
import urllib.request

base = os.environ["PLATEA_TEST_URL"].rstrip("/")
token = os.environ["PLATEA_TEST_TOKEN"]
item = os.environ["PLATEA_TEST_ITEM"]


def request(path, auth=None, payload=None):
    headers = {"Range": "bytes=0-65535"}
    if auth is not None:
        headers["X-Emby-Token"] = auth
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(base + path, data=data, headers=headers), timeout=20) as response:
            return response.status, response.read(65537)
    except urllib.error.HTTPError as error:
        return error.code, b""


status, body = request(f"/Items/{item}/PlaybackInfo", token, {"EnableTranscoding": False})
assert status == 200, f"PlaybackInfo: HTTP {status}"
source = json.loads(body)["MediaSources"][0]
params = {"static": "true", "mediaSourceId": source["Id"], "tag": source["ETag"]}
path = f"/Videos/{item}/stream?"
url = path + urllib.parse.urlencode(params)

# SDK callers construct their own URL and send the ETag without the login header.
status, original = request(url, token)
assert status == 206 and len(original) == 65536, f"Authenticated stream: HTTP {status}"
for name, candidate in [("SDK URL", url), ("DirectStreamUrl", source["DirectStreamUrl"])]:
    status, body = request(candidate)
    assert status == 206 and body == original, f"{name} without Authorization: HTTP {status}"

for name, candidate in [
    ("missing tag", path + urllib.parse.urlencode({k: v for k, v in params.items() if k != "tag"})),
    ("changed tag", path + urllib.parse.urlencode(dict(params, tag=params["tag"] + "0"))),
    ("changed file", path + urllib.parse.urlencode(dict(params, mediaSourceId="0000000000000001"))),
    ("other endpoint", f"/Items/{item}?" + urllib.parse.urlencode({"tag": source["ETag"]})),
]:
    status, _ = request(candidate)
    assert status == 401, f"{name}: HTTP {status}, expected 401"
status, _ = request(url, "invalid-explicit-token")
assert status == 401, f"Invalid login token must not fall back to the tag: HTTP {status}"
print("Video bytes match with and without the login header; invalid and out-of-scope access returns 401.")
