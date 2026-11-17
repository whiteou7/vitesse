import pcbnew, sys, importlib
sys.path.insert(0,'.')
import design; importlib.reload(design)
from design import parts, BOARD, power_nets, ANT_Y, U1_BOX
FPL='/usr/share/kicad/footprints/'
import os
LOCAL=os.path.join(os.path.dirname(os.path.abspath(__file__)),'lib','vbt')
OX,OY=100.0,100.0
mm=pcbnew.FromMM
def V(x,y): return pcbnew.VECTOR2I(mm(x+OX),mm(y+OY))
def build(path=None, check=True):
    b=pcbnew.NewBoard(path or 'out/tmp.kicad_pcb')
    ds=b.GetDesignSettings()
    ds.SetCopperLayerCount(2)
    nets={}
    def net(n):
        if n not in nets:
            ni=pcbnew.NETINFO_ITEM(b,n); b.Add(ni); nets[n]=ni
        return nets[n]
    fps={}
    for p in parts:
        lib,name=p['fp'].split(':')
        fp=pcbnew.FootprintLoad((LOCAL if lib=='vbt' else FPL+lib)+'.pretty',name)
        fp.SetReference(p['ref']); fp.SetValue(p['value'])
        b.Add(fp)
        fp.SetPosition(V(*p['pos'])); fp.SetOrientationDegrees(p['rot'])
        for pad in fp.Pads():
            n=p['pins'].get(pad.GetNumber())
            if n: pad.SetNet(net(n))
        fp.SetField('LCSC',p['lcsc']) if hasattr(fp,'SetField') else None
        if p['dnp']:
            fp.SetAttributes(fp.GetAttributes()|pcbnew.FP_EXCLUDE_FROM_BOM|pcbnew.FP_EXCLUDE_FROM_POS_FILES)
        fps[p['ref']]=fp
    # outline
    x0,x1,y0,y1=[BOARD[k] for k in ('x0','x1','y0','y1')]
    pts=[(x0,y0),(x1,y0),(x1,y1),(x0,y1)]
    for i in range(len(pts)):
        s=pcbnew.PCB_SHAPE(b); s.SetShape(pcbnew.SHAPE_T_SEGMENT); s.SetLayer(pcbnew.Edge_Cuts); s.SetWidth(mm(0.1))
        s.SetStart(V(*pts[i])); s.SetEnd(V(*pts[(i+1)%len(pts)])); b.Add(s)
    return b,fps,nets,pts
def courtyard(fp):
    xs=[];ys=[]
    for g in fp.GraphicalItems():
        if g.GetLayer() in (pcbnew.F_CrtYd,):
            bb=g.GetBoundingBox(); xs+=[bb.GetLeft(),bb.GetRight()]; ys+=[bb.GetTop(),bb.GetBottom()]
    if not xs:
        bb=fp.GetBoundingBox(False,False); xs=[bb.GetLeft(),bb.GetRight()]; ys=[bb.GetTop(),bb.GetBottom()]
    t=lambda v,o:pcbnew.ToMM(v)-o
    return (t(min(xs),OX),t(max(xs),OX),t(min(ys),OY),t(max(ys),OY))
def inside(x,y):
    B=BOARD
    if not (B['x0']<=x<=B['x1'] and B['y0']<=y<=B['y1']): return False
    return True
if __name__=='__main__':
    b,fps,nets,pts=build()
    boxes={}
    for r,fp in fps.items():
        c=courtyard(fp)
        if r=='U1': c=U1_BOX
        if r[0]=='J':   # side-entry connectors: the mating side may stick out past the edge
            B=BOARD; c=(max(c[0],B['x0']),min(c[1],B['x1']),max(c[2],B['y0']),min(c[3],B['y1']))
        boxes[r]=c
    bad=0
    for r,(a,b2,c,d) in boxes.items():
        for (x,y) in [(a,c),(a,d),(b2,c),(b2,d)]:
            if not inside(x,y): print('OUT',r,round(x,2),round(y,2)); bad+=1; break
        if r!='U1' and r[0]!='H' and c< ANT_Y: print('ANTENNA KEEPOUT',r,round(c,2)); bad+=1
    rs=list(boxes)
    for i in range(len(rs)):
        for j in range(i+1,len(rs)):
            A=boxes[rs[i]];B=boxes[rs[j]]
            ox=min(A[1],B[1])-max(A[0],B[0]); oy=min(A[3],B[3])-max(A[2],B[2])
            if ox>0.01 and oy>0.01: print('OVERLAP',rs[i],rs[j],round(ox,2),round(oy,2)); bad+=1
    for r in sorted(boxes,key=lambda r:boxes[r][2]):
        print(r, [round(v,2) for v in boxes[r]])
    for r in ('J1','J2','J4','J6'):
        print(r,[(p.GetNumber(),round(pcbnew.ToMM(p.GetPosition().x)-OX,2),round(pcbnew.ToMM(p.GetPosition().y)-OY,2)) for p in fps[r].Pads()])
    print('problems',bad)
