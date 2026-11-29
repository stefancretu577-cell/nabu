#!/bin/sh
# Runs the browser test page in headless Chrome (no Node needed) and prints the results.
# Usage: sh tools/run-tests.sh [guardian-test.js,privacy-test.js]
cd "$(dirname "$0")/.." || exit 1
PORT=8799
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
python3 -m http.server $PORT >/dev/null 2>&1 & SRV=$!
sleep 1
OUT=$("$CHROME" $CHROME_FLAGS --use-fake-ui-for-media-stream --use-fake-device-for-media-stream --autoplay-policy=no-user-gesture-required --headless=new --disable-gpu --virtual-time-budget=${BUDGET:-40000} --dump-dom "http://localhost:$PORT/tools/test.html?t=${1:-guardian-test.js,privacy-test.js,baseline-test.js,safety-test.js,features-test.js}" 2>/dev/null)
kill $SRV
echo "$OUT" | sed -n '/<pre id="out">/,/<\/pre>/p' | sed 's/<[^>]*>//g' | sed 's/&quot;/"/g; s/&amp;/\&/g; s/&lt;/</g; s/&gt;/>/g'
echo "$OUT" | grep -q "ALL PASS"
