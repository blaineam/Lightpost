#!/bin/sh
# Lighthouse (performance, accessibility, best practices, SEO) for the public pages, in a throwaway container on the NAS.
#   scripts/funnel-lighthouse.sh [base-url]      default https://lightpost.wemiller.com
set -eu
BASE="${1:-https://lightpost.wemiller.com}"
DOCKER_HOST=ssh://fort docker run --rm node:24-bookworm sh -c '
  set -e
  mkdir /w && cd /w && npm init -y >/dev/null
  npm i --no-audit --no-fund lighthouse @playwright/test >/dev/null 2>&1
  npx playwright install --with-deps chromium >/dev/null 2>&1
  export CHROME_PATH=$(node -e "console.log(require(\"@playwright/test\").chromium.executablePath())")
  for form in mobile desktop; do
    for path in "/" "/pricing" "/compare" "/faq" "/?lang=de"; do
      if [ $form = desktop ]; then preset="--preset=desktop"; else preset=""; fi
      npx lighthouse "$0$path" $preset --quiet --chrome-flags="--headless --no-sandbox" --only-categories=performance,accessibility,best-practices,seo --output=json --output-path=/w/r.json >/dev/null 2>&1 || true
      node -e "const r=require(\"/w/r.json\");const c=r.categories;const f=Object.values(r.audits).filter(a=>a.score!==null&&a.score<1&&a.scoreDisplayMode===\"binary\"||(a.score!==null&&a.score<0.9&&a.scoreDisplayMode===\"numeric\")).map(a=>a.id).slice(0,8).join(\",\");console.log(process.argv[1],process.argv[2],Object.entries(c).map(([k,v])=>k.slice(0,4)+\"=\"+Math.round(v.score*100)).join(\" \"),\"LCP=\"+r.audits[\"largest-contentful-paint\"].displayValue,\"CLS=\"+r.audits[\"cumulative-layout-shift\"].displayValue,\"TBT=\"+r.audits[\"total-blocking-time\"].displayValue,\"|\",f)" "$form" "$path"
    done
  done
' "$BASE"
