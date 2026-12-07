# 写真から測った点と抽出した線から、盤面パーツの SVG パスを生成する
# 使い方: python3 tools/jankenman/art.py tools/jankenman/led.json src/games/JankenJackpotArt.js
# 必要: numpy, opencv-python-headless（LED の線の簡略化に使用）
# led.json は実機写真の LED（パー）の点の並びから抽出した中心線の座標
# 座標系は写真の盤面切り出し（530x530）そのまま。左右対称パーツは x=264 で反転
import json, sys
import numpy as np, cv2

AX = 264
def mirror(pts): return [(2 * AX - x, y) for x, y in pts]
def f(v): return f'{v:.1f}'.rstrip('0').rstrip('.')

def smooth(pts, closed=True, t=0.5):
    """Catmull-Rom を 3次ベジェに変換した path 文字列"""
    p = [np.array(q, float) for q in pts]
    n = len(p)
    d = f'M{f(p[0][0])} {f(p[0][1])}'
    rng = range(n) if closed else range(n - 1)
    for i in rng:
        p0, p1, p2, p3 = p[i - 1], p[i], p[(i + 1) % n], p[(i + 2) % n]
        if not closed:
            p0 = p[max(i - 1, 0)]; p3 = p[min(i + 2, n - 1)]
        c1 = p1 + (p2 - p0) * t / 3; c2 = p2 - (p3 - p1) * t / 3
        d += f'C{f(c1[0])} {f(c1[1])} {f(c2[0])} {f(c2[1])} {f(p2[0])} {f(p2[1])}'
    return d + ('Z' if closed else '')

def poly(pts): return 'M' + 'L'.join(f'{f(x)} {f(y)}' for x, y in pts) + 'Z'

# ---- 手袋（かち）: 左を測定、右は反転
GLOVE = [(98,230),(80,231),(66,229),(55,232),(40,230),(28,222),(24,212),(30,203),(40,199),(48,195),
         (40,192),(26,190),(16,182),(14,170),(20,162),(32,160),(52,164),(60,163),(45,150),(34,138),
         (32,126),(38,118),(50,116),(62,122),(74,132),(84,140),(78,120),(72,104),(72,92),(80,88),
         (90,90),(96,98),(104,110),(114,122),(120,112),(128,103),(140,98),(152,100),(158,110),(156,122),
         (148,132),(147,142),(152,160),(140,190),(120,222)]
# ---- 靴（まけ / あいこ）: 赤いアッパーと白いソール。右側はルーレットの下にもぐらせる
SHOE = [(20,322),(35,315),(55,315),(67,322),(80,334),(96,362),(114,392),(132,420),(150,442),(156,456),
        (147,472),(130,487),(110,500),(100,501),(96,499),(80,485),(60,460),(42,430),(30,400),(22,375),(19,350),(19,332)]
SOLE = [(x - 7, y + 5) for x, y in SHOE]
# ---- 稲妻
BOLT_SIDE = [(0,263),(28,263),(30,255),(96,259),(96,288),(54,289),(52,299),(0,301)]
BOLT_BOT = [(168,452),(194,460),(187,492),(196,495),(184,530),(146,530),(157,500),(149,497)]
def bolt_small(x, y, sx, rot):
    base = [(0,0),(24,6),(21,0),(48,15),(20,10),(23,16),(0,5)]
    a = np.radians(rot); c, s = np.cos(a), np.sin(a)
    return [(x + sx * (px * c - py * s) * 1.5, y + (px * s + py * c) * 1.5) for px, py in base]
BOLT_TOP = bolt_small(126, 58, 1, 18)

# ---- LED の手（パー）: 写真の点の並びから抽出
led = json.load(open(sys.argv[1]))
h = np.array(led['hand'], np.int32).reshape(-1, 1, 2)
PAPER = cv2.approxPolyDP(h, 2.6, True)[:, 0, :].tolist()
CUFF = [(316,380),(292,383),(289,391),(279,384),(258,384),(251,387),(249,400),(246,401),(248,392),(244,382),
        (223,379),(217,372),(216,361),(224,353),(222,344),(204,335)]
ROCK = [(205,240),(210,222),(228,213),(244,222),(262,211),(282,213),(292,224),(307,214),(326,217),(334,230),
        (349,226),(364,237),(368,257),(360,282),(350,318),(334,338),(322,352),(322,369)] + CUFF + \
       [(186,323),(176,302),(184,283),(200,276),(201,258)]
SCISSORS = [(214,268),(200,226),(192,204),(198,190),(214,186),(228,196),(246,228),(262,242),(272,212),(282,192),
            (298,182),(314,188),(316,206),(306,234),(300,262),(318,256),(336,262),(350,278),(352,302),(340,327),(330,338),
            (322,352),(322,369)] + CUFF + [(185,328),(175,312),(181,292),(197,283)]
EYES = ['M255 278L263 326', 'M295 278L286 326']

art = {
  'gloveL': smooth(GLOVE), 'gloveR': smooth(mirror(GLOVE)),
  'shoeL': smooth(SHOE), 'shoeR': smooth(mirror(SHOE)),
  'soleL': smooth(SOLE), 'soleR': smooth(mirror(SOLE)),
  'bolts': [poly(BOLT_SIDE), poly(mirror(BOLT_SIDE)), poly(BOLT_BOT), poly(mirror(BOLT_BOT)),
            poly(BOLT_TOP), poly(mirror(BOLT_TOP))],
  'hands': [smooth(ROCK), smooth(SCISSORS), smooth(PAPER)],
  'eyes': EYES,
}
out = '// ジャンケンマン盤面のパス。写真（530x530 の切り出し）をトレースして生成したもの\n'
out += '// 生成: python3 tools/jankenman/art.py tools/jankenman/led.json src/games/JankenJackpotArt.js\n'
out += 'export const ART = ' + json.dumps(art, ensure_ascii=False, indent=2) + ';\n'
open(sys.argv[2], 'w').write(out)
print('ok', len(out))
