"""Rebuilds public/fonts from the open-licensed originals in node_modules. Needs: pip install fonttools brotli"""
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

SIGN = 'মায়ের দোয়া এরিনা'
def save(src, out, limit=None, unicodes=None, text=None):
    f = TTFont(src)
    if limit:
        f = instancer.instantiateVariableFont(f, limit)
        for g in f.getGlyphOrder(): f['gvar'].variations.setdefault(g, [])
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['*']; o.hinting = False
    s = subset.Subsetter(o)
    if text: s.populate(text=text)
    else: s.populate(unicodes=unicodes or f.getBestCmap().keys())
    s.subset(f); f.flavor = 'woff2'; f.save(out)

A = 'node_modules/@fontsource-variable/anek-bangla/files/anek-bangla-%s-wght-normal.woff2'
save(A % 'bengali', 'public/fonts/anek-bn.woff2', limit={'wght': (400, 800)})
save(A % 'latin', 'public/fonts/anek-lat.woff2', limit={'wght': (400, 800)}, unicodes=list(range(0x20, 0x7f)) + [0x2013, 0x2019, 0xb7])
save('node_modules/@fontsource/galada/files/galada-bengali-400-normal.woff2', 'public/fonts/sign.woff2', text=SIGN)
