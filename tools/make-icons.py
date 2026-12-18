# Draws the app icon (horizon line + rising sun) at several sizes.
# Run with: python3 tools/make-icons.py   (needs Pillow)
from PIL import Image, ImageDraw, ImageFilter

S = 1024            # draw big, then scale down for smooth edges
HY = int(S * 0.64)  # horizon height

def lerp(a, b, k):
    return tuple(round(a[i] + (b[i] - a[i]) * k) for i in range(3))

def hexrgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

TOP, MID, HOR = hexrgb('#101a44'), hexrgb('#3a3f86'), hexrgb('#f0906a')
SEA_TOP, SEA_BOT = hexrgb('#1a2258'), hexrgb('#0a0f2a')

img = Image.new('RGB', (S, S))
px = img.load()
for y in range(S):
    if y < HY:
        k = y / HY
        c = lerp(TOP, MID, k / 0.6) if k < 0.6 else lerp(MID, HOR, (k - 0.6) / 0.4)
    else:
        c = lerp(SEA_TOP, SEA_BOT, (y - HY) / (S - HY))
    for x in range(S):
        px[x, y] = c

d = ImageDraw.Draw(img, 'RGBA')
cx, r = S // 2, int(S * 0.21)
# soft glow: a blurred disc on its own layer
glow = Image.new('L', (S, S), 0)
gr = int(r * 1.55)
ImageDraw.Draw(glow).ellipse([cx - gr, HY - gr, cx + gr, HY + gr], fill=110)
glow = glow.filter(ImageFilter.GaussianBlur(S * 0.06))
img = Image.composite(Image.new('RGB', (S, S), (255, 196, 120)), img, glow)
d = ImageDraw.Draw(img, 'RGBA')
# redraw sea over the glow so the sun reads as rising
for y in range(HY, S):
    c = lerp(SEA_TOP, SEA_BOT, (y - HY) / (S - HY))
    d.line([(0, y), (S, y)], fill=c)
# sun (top half)
d.pieslice([cx - r, HY - r, cx + r, HY + r], 180, 360, fill=hexrgb('#ffd27a'))
# reflection stripes
for i, w in enumerate([0.30, 0.22, 0.15, 0.09]):
    y = HY + int(S * 0.05) + i * int(S * 0.055)
    half = int(S * w / 2)
    d.rounded_rectangle([cx - half, y, cx + half, y + int(S * 0.016)], radius=8, fill=(255, 210, 122, 150 - i * 30))
# horizon line
lw = int(S * 0.018)
d.rectangle([int(S * 0.1), HY - lw // 2, int(S * 0.9), HY + lw // 2], fill=hexrgb('#f6f1e6'))

for name, size in [('icon-1024.png', 1024), ('icon-512.png', 512), ('icon-192.png', 192),
                   ('apple-touch-icon.png', 180), ('favicon-32.png', 32)]:
    img.resize((size, size), Image.LANCZOS).save(f'icons/{name}', optimize=True)
print('icons written')
