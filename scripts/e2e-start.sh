#!/bin/sh
# 讓微信開發者工具在背景開好自動化埠（整個工作階段只需跑一次）。
# 之後 npm run e2e 只連線、不重新啟動，不會把畫面切走。
# 開啟自動化時工具可能短暫搶前景，結束後把原本在前面的程式還回去。
PORT="${E2E_PORT:-9420}"
if lsof -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then echo "自動化埠 $PORT 已開"; exit 0; fi
FRONT=$(osascript -e 'tell application "System Events" to get name of first application process whose frontmost is true')
/Applications/wechatwebdevtools.app/Contents/MacOS/cli auto --project "$(cd "$(dirname "$0")/.." && pwd)" --auto-port "$PORT"
osascript -e "tell application \"System Events\" to set frontmost of process \"$FRONT\" to true" >/dev/null 2>&1
osascript -e 'tell application "System Events" to set visible of (every process whose name is "wechatwebdevtools" or name is "Electron") to false' >/dev/null 2>&1
echo "自動化埠 $PORT 已在背景開好"
