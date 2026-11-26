#!/usr/bin/env python3
"""把自架的中文字型切成小塊（unicode-range），放在 fonts/<key>/ 給網頁用。
切法沿用 Google Fonts 對 Noto Serif TC 的分塊（常用字集中在前幾塊），一封信通常只會下載少數幾塊；
常用字（Big5 常用字）再細切成每塊 40 字，一封短信只會抓到幾塊小檔；
沒落在任何分塊裡的字另外收成最後一塊。執行：python3 tools/split-fonts.py <key> <字型檔> [...]
"""
import io, json, re, sys, urllib.request
from fontTools import subset
from fontTools.ttLib import TTFont

UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'

def google_ranges():
    css = urllib.request.urlopen(urllib.request.Request('https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@400', headers={'User-Agent': UA})).read().decode()
    out = []
    for rng in re.findall(r'unicode-range:\s*([^;]+);', css):
        cps = set()
        for part in rng.split(','):
            part = part.strip().upper().replace('U+', '')
            if '-' in part:
                a, b = part.split('-'); cps.update(range(int(a, 16), int(b, 16) + 1))
            elif '?' in part:
                a = int(part.replace('?', '0'), 16); b = int(part.replace('?', 'F'), 16); cps.update(range(a, b + 1))
            else:
                cps.add(int(part, 16))
        out.append(cps)
    return out

def to_range(cps):
    cps = sorted(cps); parts = []; i = 0
    while i < len(cps):
        j = i
        while j + 1 < len(cps) and cps[j + 1] == cps[j] + 1: j += 1
        parts.append(f'U+{cps[i]:X}' if i == j else f'U+{cps[i]:X}-{cps[j]:X}')
        i = j + 1
    return ', '.join(parts)

def big5_common():
    out = set()
    for hi in range(0xA4, 0xC7):
        for lo in list(range(0x40, 0x7F)) + list(range(0xA1, 0xFF)):
            try: out.add(ord(bytes([hi, lo]).decode('big5')))
            except Exception: pass
    return out

def split(key, path, ranges, fine=40):
    font = TTFont(path)
    have = set(font.getBestCmap())
    common = big5_common()
    groups = []
    for g in ranges:
        g = g & have
        hot = sorted(g & common); cold = g - common
        groups += [set(hot[i:i + fine]) for i in range(0, len(hot), fine)]
        if cold: groups.append(cold)
    left = have - set().union(*groups)
    groups = [g for g in groups if g] + ([left] if left else [])
    meta = []
    import os
    os.makedirs(f'fonts/{key}', exist_ok=True)
    total = 0
    for n, g in enumerate(groups):
        f = TTFont(path)
        s = subset.Subsetter(subset.Options(layout_features=['*'], name_IDs=['*'], notdef_outline=True))
        s.populate(unicodes=g); s.subset(f)
        f.flavor = 'woff2'; b = io.BytesIO(); f.save(b); data = b.getvalue()
        open(f'fonts/{key}/{n}.woff2', 'wb').write(data)
        total += len(data)
        meta.append({'file': f'{n}.woff2', 'range': to_range(g), 'bytes': len(data)})
    json.dump(meta, open(f'fonts/{key}/slices.json', 'w'), ensure_ascii=False)
    print(key, len(groups), 'slices', round(total / 1e6, 2), 'MB')

if __name__ == '__main__':
    ranges = google_ranges()
    args = sys.argv[1:]
    for i in range(0, len(args), 2):
        split(args[i], args[i + 1], ranges)
