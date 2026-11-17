import re,sys
def apply(changes):
    d=open('design.py').read()
    for ref,(x,y,rot) in changes.items():
        pat=re.compile(r"((?:part|R|C)\('%s',.*?)\(([-0-9.]+),([-0-9.]+)\),(-?\d+)"%re.escape(ref),re.S)
        m=pat.search(d); assert m,ref
        d=d[:m.start()]+m.group(1)+f"({x},{y}),{rot}"+d[m.end():]
    open('design.py','w').write(d)
