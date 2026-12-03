#!/usr/bin/env bash
# Known-clip test for qa-motion v2: static / slow / fast must land in their classes. usage: bash studio/tests/qa-motion-classes.sh
cd "$(dirname "$0")/../.."; d=$(mktemp -d); bad=0
mk(){ ffmpeg -v error -y -f lavfi -i "color=c=0x202830:s=1080x1920:r=30:d=5,drawtext=text='STAR NET':fontsize=160:fontcolor=white:x=(w-tw)/2+$2:y=800" -vf "format=yuv420p" "$d/$1.mp4" 2>/dev/null || ffmpeg -v error -y -f lavfi -i "color=c=0x202830:s=1080x1920:r=30:d=5,drawbox=x=100+$2:y=800:w=400:h=240:color=white:t=fill" -vf format=yuv420p "$d/$1.mp4"; }
mk static "0"; mk slow "t*18"; mk fast "sin(t*9)*300"
chk(){ c=$(node studio/engine/qa-motion.js "$d/$1.mp4" | tr -d ' \n' | grep -o '"classPerSecond":\[[^]]*\]'); echo "$c" | grep -q "$2" && echo "  PASS $1 -> $2" || { echo "  FAIL $1 expected $2 got $c"; bad=1; }; }
chk static '"static"'; chk slow '"gentle"\|"subtle"'; chk fast '"active"\|"dynamic"'
node studio/engine/qa-motion.js "$d/static.mp4" | grep -q "unintended stillness" && echo "  PASS static flagged as unintended" || { echo "  FAIL static not flagged"; bad=1; }
rm -rf "$d"; exit $bad
