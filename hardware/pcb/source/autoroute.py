# Simple 2-layer grid router (A*/Dijkstra with rip-up by reordering) for the VBT board.
import pcbnew, sys, heapq, math, random, json, os
import numpy as np
from scipy import ndimage

def pip(pts,P):
    x=P[:,0];y=P[:,1];n=len(pts);ins=np.zeros(len(P),bool)
    for k in range(n):
        x1,y1=pts[k];x2,y2=pts[(k+1)%n]
        c=((y1>y)!=(y2>y))&(x<(x2-x1)*(y-y1)/((y2-y1) if y2!=y1 else 1e-12)+x1)
        ins^=c
    return ins
sys.path.insert(0,'.')
from make_pcb import build, V, mm, OX, OY
from design import power_nets, BOARD, ANT_Y as _ANT, HOLE_KEEPOUT
G=0.05                    # grid mm
CLR=0.15; MARG=0.04       # clearance + raster margin
W_SIG=0.2; W_PWR=0.3; VIA_D=0.6; VIA_DR=0.3
EDGE=0.3
X0,X1,Y0,Y1=BOARD['x0'],BOARD['x1'],BOARD['y0'],BOARD['y1']
NX=int(round((X1-X0)/G))+1; NY=int(round((Y1-Y0)/G))+1
ANT_Y=_ANT
def cell(x,y): return int(round((y-Y0)/G)), int(round((x-X0)/G))
def coord(iy,ix): return X0+ix*G, Y0+iy*G
yy,xx=np.mgrid[0:NY,0:NX]; PX=X0+xx*G; PY=Y0+yy*G
# board interior mask (edge clearance handled via distance)
inside=(PX>=X0)&(PX<=X1)&(PY>=Y0)&(PY<=Y1)
edge_dist=ndimage.distance_transform_edt(np.pad(inside,1))[1:-1,1:-1]*G - G/2
ant=PY<ANT_Y+0.0

def poly_mask(pts):
    pts=np.array(pts); xmin,ymin=pts.min(0); xmax,ymax=pts.max(0)
    m=np.zeros((NY,NX),bool)
    i0,j0=cell(xmin,ymin); i1,j1=cell(xmax,ymax)
    i0=max(i0-1,0);j0=max(j0-1,0);i1=min(i1+1,NY-1);j1=min(j1+1,NX-1)
    if i1<i0 or j1<j0: return m
    sub=np.c_[PX[i0:i1+1,j0:j1+1].ravel(),PY[i0:i1+1,j0:j1+1].ravel()]
    inside_=pip([tuple(p) for p in pts],sub).reshape(i1-i0+1,j1-j0+1)
    m[i0:i1+1,j0:j1+1]=inside_
    if not m.any():  # tiny pad: mark nearest cell
        c=pts.mean(0); i,j=cell(*c); m[i,j]=True
    return m
def disk(r):
    n=int(math.ceil(r/G)); y,x=np.mgrid[-n:n+1,-n:n+1]; return (x*x+y*y)*G*G<=r*r+1e-9

class Router:
    def __init__(s,b,fps,nets):
        s.b=b; s.fps=fps; s.nets=nets
        s.owner=[np.zeros((NY,NX),np.int16) for _ in range(2)]   # 0 free, -1 foreign obstacle, k net id
        s.netid={n:i+1 for i,n in enumerate(sorted(nets))}; s.idnet={v:k for k,v in s.netid.items()}
        s.pads=[]  # (net, layers, mask, ref, num)
        for r,fp in fps.items():
            for p in fp.Pads():
                ps=p.GetEffectivePolygon(); o=ps.Outline(0)
                pts=[(pcbnew.ToMM(o.CPoint(i).x)-OX,pcbnew.ToMM(o.CPoint(i).y)-OY) for i in range(o.PointCount())]
                m=poly_mask(pts)
                ls=[l for l,L in ((0,pcbnew.F_Cu),(1,pcbnew.B_Cu)) if p.GetLayerSet().Contains(L)]
                net=p.GetNetname()
                if p.GetAttribute()==pcbnew.PAD_ATTRIB_NPTH:
                    mh=ndimage.binary_dilation(m,structure=disk(HOLE_KEEPOUT-1.1 if r.startswith('H') else 0.1))
                    for l in (0,1): s.owner[l][mh]=-1
                    continue
                if p.GetDrillSize().x>0: ls=[0,1]
                k=s.netid.get(net,-1) if net else -1
                mo=ndimage.binary_dilation(m)  # conservative obstacle raster
                for l in ls: s.owner[l][mo]=np.where(s.owner[l][mo]==0,k,s.owner[l][mo])
                s.pads.append(dict(net=net,layers=ls,mask=m,ref=r,num=p.GetNumber()))
        s.smdpad_zone=np.zeros((NY,NX),bool)
        for p in s.pads:
            if p['layers']==[0]: s.smdpad_zone|=p['mask']
        s.smdpad_zone=ndimage.binary_dilation(s.smdpad_zone,structure=disk(VIA_D/2+0.05))
        s.tracks=[]; s.vias=[]; s.viamask=np.zeros((NY,NX),bool)
    def width(s,net): return W_PWR if net in power_nets else W_SIG
    def free_maps(s,net,w):
        k=s.netid[net]; fr=[]
        for l in (0,1):
            other=(s.owner[l]!=0)&(s.owner[l]!=k)
            d=ndimage.distance_transform_edt(~other)*G
            f=(d>w/2+CLR+MARG)&inside&(edge_dist>EDGE+w/2+MARG)&(PY>ANT_Y+w/2+0.05)
            fr.append(f)
        vf=np.ones((NY,NX),bool)
        for l in (0,1):
            other=(s.owner[l]!=0)&(s.owner[l]!=k)
            d=ndimage.distance_transform_edt(~other)*G
            vf&=(d>VIA_D/2+CLR+MARG)
        vf&=inside&(edge_dist>EDGE+VIA_D/2+MARG)&(PY>ANT_Y+VIA_D/2+0.05)
        if s.viamask.any(): vf&=ndimage.distance_transform_edt(~s.viamask)*G>VIA_D+0.3
        # no vias inside any SMD pad (no via-in-pad)
        vf&=~s.smdpad_zone
        return fr,vf
    def mark(s,path,net,w):
        k=s.netid[net]; dk=disk(w/2+0.02); dv=disk(VIA_D/2)
        m=[np.zeros((NY,NX),bool) for _ in range(2)]
        for (l,i,j) in path: m[l][i,j]=True
        for l in (0,1):
            mm_=ndimage.binary_dilation(m[l],structure=dk) if m[l].any() else m[l]
            s.owner[l][mm_ & (s.owner[l]==0)]=k
        for (l1,i1,j1),(l2,i2,j2) in zip(path,path[1:]):
            if l1!=l2:
                s.viamask[i1,j1]=True
                vm=np.zeros((NY,NX),bool); vm[i1,j1]=True; vm=ndimage.binary_dilation(vm,structure=dv)
                for l in (0,1): s.owner[l][vm&(s.owner[l]==0)]=k
    def search(s,sources,targets,fr,vf,bcost=2.0,viacost=12.0):
        # sources: set of (l,i,j); targets: bool masks per layer
        dist={}; prev={}; h=[]
        H=ndimage.distance_transform_edt(~(targets[0]|targets[1]))
        for st in sources:
            dist[st]=0; heapq.heappush(h,(H[st[1],st[2]],st))
        nb=[(0,1,1),(0,-1,1),(1,0,1),(-1,0,1),(1,1,1.414),(1,-1,1.414),(-1,1,1.414),(-1,-1,1.414)]
        while h:
            f,u=heapq.heappop(h)
            l,i,j=u
            d=dist[u]
            if f>d+H[i,j]+1e-9: continue
            if targets[l][i,j] and u not in sources:
                path=[u]
                while path[-1] in prev: path.append(prev[path[-1]])
                return path[::-1]
            lc=bcost if l==1 else 1.0
            for di,dj,c in nb:
                ii,jj=i+di,j+dj
                if 0<=ii<NY and 0<=jj<NX and (fr[l][ii,jj] or targets[l][ii,jj]):
                    v=(l,ii,jj); nd=d+c*lc
                    if nd<dist.get(v,1e18): dist[v]=nd; prev[v]=u; heapq.heappush(h,(nd+H[ii,jj],v))
            if vf[i,j]:
                v=(1-l,i,j); nd=d+viacost
                if (fr[1-l][i,j]) and nd<dist.get(v,1e18): dist[v]=nd; prev[v]=u; heapq.heappush(h,(nd+H[i,j],v))
        return None
    def route_net(s,net):
        w=s.width(net); fr,vf=s.free_maps(net,w)
        pads=[p for p in s.pads if p['net']==net]
        if len(pads)<2: return True
        # group pads that already touch (same footprint same net overlapping) -> treat individually anyway
        tree=set()
        first=pads[0]
        for l in first['layers']:
            for (i,j) in zip(*np.nonzero(first['mask'])): tree.add((l,i,j))
        remaining=pads[1:]; ok=True
        while remaining:
            def touching(p):
                for l in p['layers']:
                    for (i,j) in zip(*np.nonzero(p['mask'])):
                        if (l,i,j) in tree: return True
                return False
            for p in [p for p in remaining if touching(p)]:
                remaining=[q for q in remaining if q is not p]
                for l in p['layers']:
                    for (i,j) in zip(*np.nonzero(p['mask'])): tree.add((l,i,j))
            if not remaining: break
            tg=[np.zeros((NY,NX),bool) for _ in range(2)]
            for p in remaining:
                for l in p['layers']: tg[l]|=p['mask']
            # allow entering pad cells even if marked non-free by own-net neighbours
            path=s.search(tree,tg,fr,vf)
            if path is None: ok=False; s.failed.append((net,[(p['ref'],p['num']) for p in remaining])); break
            end=path[-1]
            hit=[p for p in remaining if end[0] in p['layers'] and p['mask'][end[1],end[2]]]
            for p in hit:
                remaining=[q for q in remaining if q is not p]
                for l in p['layers']:
                    for (i,j) in zip(*np.nonzero(p['mask'])): tree.add((l,i,j))
            for c in path: tree.add(c)
            s.paths.append((net,w,path)); s.mark(path,net,w)
            fr,vf=s.free_maps(net,w)
        return ok
    def gnd_stubs(s):
        net='GND'; w=W_PWR; fr,vf=s.free_maps(net,w)
        k=s.netid[net]
        for p in s.pads:
            if p['net']!=net or 1 in p['layers']: continue
            own=ndimage.binary_dilation(p['mask'],structure=disk(VIA_D/2+0.1))
            allow_in=False
            vt=vf.copy()
            if not allow_in: vt&=~own
            tg=[vt&fr[0],np.zeros((NY,NX),bool)]
            src=set((0,i,j) for (i,j) in zip(*np.nonzero(p['mask'])))
            path=s.search(src,tg,fr,vf,viacost=1e9)
            if path is None: s.failed.append(('GNDSTUB',p['ref'],p['num'])); continue
            if len(path)>40: s.failed.append(('GNDSTUB-long',p['ref'],p['num'],len(path)))
            end=path[-1]; via=(1,end[1],end[2])
            s.paths.append((net,w,path+[via])); s.mark(path+[via],net,w)
            fr,vf=s.free_maps(net,w)
    def rebuild(s):
        s.owner=[o.copy() for o in s.base_owner]; s.viamask=np.zeros((NY,NX),bool)
        for net,w,path in s.paths: s.mark(path,net,w)
    def route_one(s,net):
        # route net from scratch (remove its existing paths first)
        s.paths=[p for p in s.paths if p[0]!=net]; s.rebuild()
        nf=len(s.failed); s.route_net(net)
        return len(s.failed)==nf
    def blockers(s,net):
        # which nets' tracks sit in the way: route ignoring all other-net tracks, see whose copper we cross
        saved=s.owner; s.owner=[o.copy() for o in s.base_owner]
        keep=s.paths; s.paths=[p for p in keep if p[0]==net or p[0]=='GND']; s.rebuild()
        trial_paths_before=len(s.paths); nf=len(s.failed); s.route_net(net)
        newp=s.paths[trial_paths_before:]; s.failed=s.failed[:nf]
        s.paths=keep; s.owner=saved; s.rebuild()
        cells=set()
        for _,w,path in newp: cells.update(path)
        hit={}
        for n2,w2,path in s.paths:
            if n2 in (net,'GND'): continue
            dil=set()
            for (l,i,j) in path:
                for di in range(-6,7):
                    for dj in range(-6,7): dil.add((l,i+di,j+dj))
            c=len(cells & dil)
            if c: hit[n2]=c
        return sorted(hit,key=lambda k:-hit[k])
    def run_ripup(s,order,max_iter=60):
        s.paths=[]; s.failed=[]
        s.base_owner=[o.copy() for o in s.owner]
        s.gnd_stubs()
        s.base_owner=[o.copy() for o in s.base_owner]
        gnd=[p for p in s.paths]
        queue=list(order); rips={}
        it=0
        while queue and it<max_iter:
            it+=1; n=queue.pop(0)
            if n not in s.netid: continue
            s.failed=[]
            if s.route_one(n): continue
            bl=[b2 for b2 in s.blockers(n) if rips.get(b2,0)<4][:2]
            print('  rip',n,'blocked by',bl,flush=True)
            if not bl: continue
            for b2 in bl:
                rips[b2]=rips.get(b2,0)+1
                s.paths=[p for p in s.paths if p[0]!=b2]
            s.rebuild(); s.failed=[]
            s.route_one(n)
            queue+= bl
        # final status
        s.failed=[]
        conn={}
        for n in order:
            if n not in s.netid: continue
            if not s.net_complete(n): s.failed.append((n,'incomplete'))
        return s.failed
    def net_complete(s,net):
        pads=[p for p in s.pads if p['net']==net]
        if len(pads)<2: return True
        cells=set()
        for nn,w,path in s.paths:
            if nn==net: cells.update(path)
        # union-find over pads via path cells adjacency (approx: each path touches pads at ends)
        groups=[]
        for nn,w,path in s.paths:
            if nn!=net: continue
            touched=set()
            for k,p in enumerate(pads):
                for c in (path[0],path[-1]):
                    if c[0] in p['layers'] and p['mask'][c[1],c[2]]: touched.add(k)
            groups.append(touched)
        # paths also connect to each other; approximate by assuming tree growth correctness: count pads touched overall
        allt=set().union(*groups) if groups else set()
        # pads overlapping each other count as touched
        return len(allt)>=len(pads)-sum(1 for p in pads if any((p is not q) and (p['mask']&q['mask']).any() for q in pads))
    def run(s,order):
        s.paths=[]; s.failed=[]
        s.gnd_stubs()
        for n in order:
            if n in s.netid: s.route_net(n)
        return s.failed

def to_items(paths):
    segs=[];vias=[]
    for net,w,path in paths:
        run=[path[0]]
        def flush(run):
            if len(run)<2: return
            # simplify collinear
            pts=[run[0]]
            for a,b2,c in zip(run,run[1:],run[2:]):
                if (b2[1]-a[1],b2[2]-a[2])!=(c[1]-b2[1],c[2]-b2[2]): pts.append(b2)
            pts.append(run[-1])
            for a,b2 in zip(pts,pts[1:]): segs.append((net,w,a[0],coord(a[1],a[2]),coord(b2[1],b2[2])))
        for a,b2 in zip(path,path[1:]):
            if a[0]!=b2[0]:
                flush(run); vias.append((net,coord(a[1],a[2]))); run=[b2]
            else: run.append(b2)
        flush(run)
    return segs,vias

if __name__=='__main__':
    name='vbt-tracker'; os.makedirs(f'out/{name}',exist_ok=True)
    path=f'out/{name}/{name}.kicad_pcb'
    sig_order=json.loads(sys.argv[1]) if len(sys.argv)>1 else None
    b,fps,nets,pts=build(path)
    order=sig_order or ['USB_DP','USB_DN','CC1','CC2','SW_BOOST','FB_BOOST','BATN','PROT_D','DW_OD','DW_OC','DW_VCC','DW_CS','VBUS','VSYS','VBAT','VSYS_SW','+5V_ENC','+3V3','EN','IO0','ENC_A','ENC_B','SDA','SCL','VBAT_ADC','PROG','CHRG_N','STDBY_N']
    best=None
    for it in range(int(os.environ.get('ITERS','1'))):
        r=Router(b,fps,nets)
        failed=r.run_ripup(order)
        fn=[f[0] for f in failed if not str(f[0]).startswith('GNDSTUB')]
        print('pass',it,'failed',failed,flush=True)
        if best is None or len(failed)<len(best[1]): best=(r.paths,failed)
        if not fn: break
        order=fn+[n for n in order if n not in fn]
    paths,failed=best
    segs,vias=to_items(paths)
    json.dump(dict(segs=segs,vias=vias,failed=[str(f) for f in failed]),open(f'out/{name}/route.json','w'))
    print('segs',len(segs),'vias',len(vias))
