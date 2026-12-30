#!/bin/sh
# Rebuild font.woff2 with only the characters the game uses.
# Needs: pip install fonttools brotli, and LXGWWenKaiLite-Medium.ttf from github.com/lxgw/LxgwWenKai-Lite/releases
# Usage: tools/font.sh path/to/LXGWWenKaiLite-Medium.ttf
set -e
cd "$(dirname "$0")/.."
cat index.html levels.js game.js > /tmp/jieying-chars.txt
python3 -m fontTools.subset "$1" --text-file=/tmp/jieying-chars.txt --unicodes="U+0020-007E,U+3001,U+3002,U+300A-300D,U+FF0C,U+FF1A" --flavor=woff2 --layout-features='*' --output-file=font.woff2
rm /tmp/jieying-chars.txt
ls -la font.woff2
