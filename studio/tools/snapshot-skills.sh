#!/usr/bin/env bash
# Keep a dated copy of the six skills + council before changing them (so any change can be rolled back).
set -e
cd "$(dirname "$0")/../.."
D="studio/evolution/versions/$(date +%Y-%m-%d_%H%M)"; mkdir -p "$D"
for s in starnet-creative-director starnet-brand-identity starnet-copywriting starnet-motion-design starnet-quality-control starnet-creative-memory; do mkdir -p "$D/$s"; cp ".claude/skills/$s/SKILL.md" "$D/$s/"; done
cp .claude/agents/starnet-review-council.md "$D/"; cp studio/CLAUDE.md "$D/"
echo "snapshot saved in $D"
