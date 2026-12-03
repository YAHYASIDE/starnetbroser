#!/usr/bin/env bash
# Studio self-test: structure, skills, tools, engine formats. usage: bash studio/tests/run-checks.sh
cd "$(dirname "$0")/../.."; ok=0; bad=0
pass(){ echo "  PASS $1"; ok=$((ok+1)); }; fail(){ echo "  FAIL $1"; bad=$((bad+1)); }
echo "[1] structure"; for f in studio/CLAUDE.md studio/memory/{brand-identity,user-preferences,approved-designs,rejected-designs,lessons-learned,creative-ideas,content-history,quality-standards}.md studio/memory/{feedback-log,performance-log,content-index}.json studio/library/README.md studio/evolution/log.md; do [ -s "$f" ] && pass "$f" || fail "$f missing"; done
echo "[2] skills (frontmatter)"; for s in creative-director brand-identity copywriting motion-design quality-control creative-memory; do f=".claude/skills/starnet-$s/SKILL.md"; head -1 "$f" | grep -q '^---$' && grep -q "^name: starnet-$s$" "$f" && grep -q '^description:' "$f" && pass "$s" || fail "$s"; done
[ -s .claude/agents/starnet-review-council.md ] && pass "review council" || fail "review council"
echo "[3] tools"
node studio/tools/check-repeat.js "ظهرت لك رسالة مقيد في ستارلينك" "restricted devices" | tail -1 | grep -q SIMILAR && pass "check-repeat flags a repeat" || fail "check-repeat repeat"
node studio/tools/check-repeat.js "كيف تحمي حسابك من الاختراق" "security tips" | tail -1 | grep -q '^OK' && pass "check-repeat accepts a new idea" || fail "check-repeat new"
cp studio/memory/performance-log.json /tmp/perf.bak; node studio/tools/log-result.js --id charge-arabic-35 --platform test --views 1 >/dev/null && node -e "const l=require('./studio/memory/performance-log.json');process.exit(l.entries.length===1?0:1)" && pass "log-result writes" || fail "log-result"; cp /tmp/perf.bak studio/memory/performance-log.json
node studio/tools/insights.js | grep -q "Not enough real results" && pass "insights refuses thin data" || fail "insights"
node studio/tools/studio-status.js | grep -q "completed" && pass "studio-status" || fail "studio-status"
echo "[4] engine formats (low fps)"
mkdir -p /tmp/studio-test; for k in vertical-stars square-tech wide-tech vertical-fr-tech; do node studio/tools/render-reel.js studio/tests/engine-$k.json /tmp/studio-test/$k.mp4 4 >/dev/null 2>&1 && ffprobe -v error -show_entries stream=width,height -of csv=p=0 /tmp/studio-test/$k.mp4 | head -1 | grep -q "," && pass "render $k $(ffprobe -v error -show_entries stream=width,height -of csv=p=0 /tmp/studio-test/$k.mp4 | head -1)" || fail "render $k"; done
echo "[5] motion engine v3"
(cd studio/engine && [ -d node_modules/gsap ] || npm ci >/dev/null 2>&1; node test-determinism.js | tee /tmp/motion-det.txt >/dev/null) && pass "motion engine: all motions build + deterministic" || fail "motion engine determinism"
echo "[6] creative phase (003) + intelligence center (005)"
cat > /tmp/g-bad.json <<'J'
{"format":"vertical","duration":2,"scenes":[{"at":0,"dur":2,"motion":"text.wordRise","params":{"text":"عرض محدود 8000"}}]}
J
node studio/engine/render-motion.js /tmp/g-bad.json /tmp/g-bad.mp4 >/dev/null 2>&1; [ $? -eq 3 ] && pass "facts guard blocks unapproved price/phrase" || fail "facts guard"
cat > /tmp/g-ok.json <<'J'
{"format":"vertical","duration":2,"scenes":[{"at":0,"dur":2,"motion":"text.wordRise","params":{"text":"شحن ستارلينك"}}]}
J
node -e "require('./studio/engine/facts-guard').check(JSON.parse(require('fs').readFileSync('/tmp/g-ok.json')))" >/dev/null 2>&1 && pass "facts guard accepts clean text" || fail "facts guard clean"
node studio/engine/check-rhythm.js studio/engine/specs/t1-luxury-mini.json >/dev/null 2>&1; [ $? -eq 1 ] && pass "rhythm check rejects a spec without a plan" || fail "rhythm check"
node studio/engine/check-variety.js studio/engine/specs/t2-kinetic-numbers.json >/dev/null 2>&1; [ $? -eq 1 ] && pass "variety check flags repeated tech background" || fail "variety check"
[ "$(grep -c "^  STY(" studio/engine/motions/styles.js)" -eq 12 ] && [ "$(grep -c "M.style({ id:" studio/engine/motions/styles.js)" -eq 12 ] && [ -s studio/library/creative-styles.md ] && pass "12 styles + principles doc present" || fail "styles"
bash studio/engine/../playground/../tests/pg-check.sh >/dev/null 2>&1 && pass "playground: sounds + ratings + combine" || fail "playground"
node studio/intel/tools/validate-intel.js >/dev/null 2>&1 && pass "intel data validates" || fail "intel data"
node studio/intel/tools/fetch-feeds.js --selftest >/dev/null 2>&1 && pass "feed parsers (offline fixtures)" || fail "feed parsers"
node studio/intel/tools/idea-bank.js dedupe | grep -q "^0 similar" && pass "idea bank has no near-duplicates" || fail "idea dupes"
node studio/engine/import-ratings.js /tmp/work/rt.json --out /tmp/rt-out.json >/dev/null 2>&1 || { echo '{"exportedAt":"2026-12-03","ratings":{"text.glitch":{"m":6}},"favorites":[]}' > /tmp/rt.json; node studio/engine/import-ratings.js /tmp/rt.json --out /tmp/rt-out.json >/dev/null 2>&1; }; [ -s /tmp/rt-out.json ] && pass "ratings importer" || fail "ratings importer"
bash studio/tests/qa-motion-classes.sh >/dev/null 2>&1 && pass "qa-motion v2 classes (static/slow/fast known clips)" || fail "qa-motion classes"
bash studio/tests/pg-e2e.sh 2>&1 | grep -q "imported:.*hint" && pass "playground e2e: rate+sound+note+fav+combine+export+import" || fail "playground e2e"
node studio/engine/invent.js --seed 11 --out /tmp/inv11a.json >/dev/null && node studio/engine/invent.js --seed 11 --out /tmp/inv11b.json >/dev/null && cmp -s /tmp/inv11a.json /tmp/inv11b.json && pass "invent.js reproducible (same seed -> identical spec)" || fail "invent reproducibility"
node studio/engine/record-taste.js >/dev/null 2>&1; [ $? -eq 2 ] && pass "record-taste validates input" || fail "record-taste"
echo "result: $ok passed, $bad failed"; [ $bad -eq 0 ]
