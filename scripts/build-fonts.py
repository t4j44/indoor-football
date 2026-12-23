"""Rebuilds public/fonts from the open-licensed originals in node_modules. Needs: pip install fonttools brotli"""
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

SIGN = 'মায়ের দোয়া এরিনা'
def save(src, out, limit=None, unicodes=None, text=None):
    f = TTFont(src)
    if limit:
        f = instancer.instantiateVariableFont(f, limit)
    o = subset.Options(); o.flavor = 'woff2'; o.hinting = False
    s = subset.Subsetter(o)
    if text: s.populate(text=text)
    else: s.populate(unicodes=unicodes or f.getBestCmap().keys())
    s.subset(f); f.flavor = 'woff2'; f.save(out)

A = 'node_modules/@fontsource-variable/anek-bangla/files/anek-bangla-%s-wght-normal.woff2'
LATIN = list(range(0x20, 0x7f)) + [0x2013, 0x2019, 0xb7]
# Two fixed weights are smaller than one variable file, and load side by side.
for w in (400, 700):
    save(A % 'bengali', f'public/fonts/anek-bn-{w}.woff2', limit={'wght': w})
    save(A % 'latin', f'public/fonts/anek-lat-{w}.woff2', limit={'wght': w}, unicodes=LATIN)
save(A % 'bengali', 'public/fonts/extra.woff2', limit={'wght': 700}, text='৳বাংলা')
save('node_modules/@fontsource/galada/files/galada-bengali-400-normal.woff2', 'public/fonts/sign.woff2', text=SIGN)
save('node_modules/@fontsource/galada/files/galada-latin-400-normal.woff2', 'public/fonts/sign-lat.woff2', text='Mayer Dua Arena')
