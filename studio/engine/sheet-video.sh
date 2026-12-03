#!/bin/bash
# usage: sheet-video.sh video.mp4 out.png [fps=2] [cols=8] -> contact sheet of the whole video (phone-size thumbnails)
F=${3:-2}; C=${4:-8}; D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$1"); R=$(python3 -c "import math;print(math.ceil($D*$F/$C))")
ffmpeg -v error -y -i "$1" -vf "fps=$F,scale=216:384,tile=${C}x${R}:padding=4:color=black" -frames:v 1 "$2"
