#!/bin/bash
# 雙擊這個檔：在本機開「人臉解鎖車」網頁（鏡頭和 USB 要從 localhost 開才能用）。關掉這個終端機視窗，網頁就停了。
cd "$(dirname "$0")"
URL="http://localhost:3012/"
if lsof -ti tcp:3012 >/dev/null; then
  open -a "Google Chrome" "$URL" || open "$URL"
  echo "網頁已經在跑了：$URL"
  exit 0
fi
(sleep 1; open -a "Google Chrome" "$URL" || open "$URL") &
echo "網頁開好了：$URL ，請用 Chrome。測試中不要關這個視窗。"
python3 -m http.server 3012 --bind 127.0.0.1 >/dev/null 2>&1
