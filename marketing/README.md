# STAR NET marketing system

A small creative team of Claude Code subagents (`.claude/agents/`) that turns a one-paragraph brief into
finished ads, in Arabic + French, in the owner's brand. Humans keep the final say.

## The team
| Agent | Job |
|---|---|
| `marketing-director` | Reads the brief, sets the angle, runs the others in order, reports to the owner |
| `marketing-copywriter` | Hooks, headlines, captions, WhatsApp texts (Arabic/French) |
| `marketing-designer` | Static ads from `templates/` (HTML -> PNG), brand-correct |
| `marketing-video-planner` | 15-25 s scripts, shot lists, prompts for Higgsfield, with **price quote first** |
| `marketing-critic` | Reviews every output against the checklist and rejects weak work |

## Flow
1. Owner writes a brief (`briefs/_template.md`) or just tells the director what to promote.
2. Director: audience, angle, offer, channels -> `briefs/<date>-<name>.md`.
3. Copywriter: 5 hooks + captions. Designer: ads. Video planner: script + shot list.
4. Critic: score /10 on the checklist; < 8 goes back once.
5. Director shows the owner the best option **and the price of anything paid**; owner approves.
6. Only then Higgsfield generation. Results land in `output/` (not committed if they show people).
7. Owner publishes (checklist at the end of the director's report).

## Render a template
`node marketing/tools/render.js marketing/templates/product.html "?p=battery" marketing/output/ad.png 1080 1350`
(add `v=1` to the query for 1080x1920). Brand rules: `brand.md`. Past decisions: `.claude/skills/starnet/references/business.md`.

## Daily production (3-5 videos, free)
See `daily/README.md` and `playbook.md` (hooks, rhythm, follower-growth rules). Engine: `templates/reel.html` + `tools/render-reel.js`.
