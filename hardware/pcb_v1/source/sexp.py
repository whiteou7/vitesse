import re
def parse(s):
    tok=re.compile(r'\(|\)|"(?:[^"\\]|\\.)*"|[^\s()"]+')
    stack=[[]]
    for m in tok.finditer(s):
        t=m.group(0)
        if t=='(':stack.append([])
        elif t==')':x=stack.pop();stack[-1].append(x)
        else:stack[-1].append(t)
    return stack[0]
def dump(e,ind=0):
    if not isinstance(e,list): return e
    if all(not isinstance(x,list) for x in e): return '('+' '.join(e)+')'
    out='('
    first=True
    for x in e:
        if isinstance(x,list): out+='\n'+'  '*(ind+1)+dump(x,ind+1)
        else: out+=('' if first else ' ')+x
        first=False
    return out+')'
def q(s): return '"'+s.replace('\\','\\\\').replace('"','\\"')+'"'
def uq(s): return s[1:-1] if s.startswith('"') else s
_cache={}
def lib(name):
    if name not in _cache:
        path=name if name.endswith('.kicad_sym') else f'/usr/share/kicad/symbols/{name}.kicad_sym'
        _cache[name]=parse(open(path).read())[0]
    return _cache[name]
def find_sym(libname,sym):
    L=lib(libname)
    for e in L:
        if isinstance(e,list) and e[0]=='symbol' and uq(e[1])==sym: return e
    raise KeyError(sym)
import copy
def flat_sym(libname,sym):
    e=copy.deepcopy(find_sym(libname,sym))
    ext=[x for x in e if isinstance(x,list) and x[0]=='extends']
    if ext:
        parent=flat_sym(libname,uq(ext[0][1]))
        props={uq(x[1]):x for x in e if isinstance(x,list) and x[0]=='property'}
        new=[ 'symbol', q(sym)]
        for x in parent[2:]:
            if isinstance(x,list) and x[0]=='property' and uq(x[1]) in props: new.append(props[uq(x[1])])
            elif isinstance(x,list) and x[0]=='symbol':
                y=copy.deepcopy(x); y[1]=q(uq(x[1]).replace(uq(parent[1]),sym,1)); new.append(y)
            else: new.append(x)
        return new
    return e
def pins(symexpr):
    out=[]
    def walk(e):
        for x in e:
            if isinstance(x,list):
                if x[0]=='pin':
                    at=[y for y in x if isinstance(y,list) and y[0]=='at'][0]
                    ln=[y for y in x if isinstance(y,list) and y[0]=='length'][0]
                    nm=[y for y in x if isinstance(y,list) and y[0]=='name'][0]
                    nu=[y for y in x if isinstance(y,list) and y[0]=='number'][0]
                    out.append(dict(type=x[1],x=float(at[1]),y=float(at[2]),a=float(at[3]) if len(at)>3 else 0,len=float(ln[1]),name=uq(nm[1]),num=uq(nu[1])))
                else: walk(x)
    walk(symexpr); return out
