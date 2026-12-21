"""PinFlow clear acrylic robot kits, in mm. Python 3.11, bpy 4.3 and Three.js.
The supplied photographs show several different kits. Dimensions here are
fitted to PinFlow's existing TT gearbox and 65 mm tyre. No photo textures.
"""
import power_parts as hw
from power_parts import p,mat,box,cyl,ring,rings,add,silver,steel,gold,absblack,rubber,pi,cos,sin
import json,subprocess,sys
clear=mat('Cast acrylic','E4F2F5',.015,.12)
edge=mat('Polished acrylic edge','C8DDE2',.16,.17)
for m,a in [(clear,.17),(edge,.68)]:
    bs=m.node_tree.nodes['Principled BSDF']
    bs.inputs['Alpha'].default_value=a
    m.surface_render_method='DITHERED'
white=mat('Ivory nylon','F6F3DC',0,.38)
nickel=mat('Nickel plated','D1D3D6',.68,.26)
dark=mat('Phosphate steel','33333C',.36,.42)
def oval(x,y,w,h,r=None,angle=0,n=6):
    r=min(w,h)*.5 if r==None else r
    c,s=cos(angle),sin(angle)
    out=[]
    for i,(a,b) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
        for j in range(n+1):
            u=a*(w/2-r)+r*cos((i+j/n)*pi/2)
            v=b*(h/2-r)+r*sin((i+j/n)*pi/2)
            pt=(x+u*c-v*s,y+u*s+v*c)
            if not out or sum(abs(a-b) for a,b in zip(out[-1],pt))>1e-6:out.append(pt)
    if sum(abs(a-b) for a,b in zip(out[0],out[-1]))<1e-6:out.pop()
    return out
def circle(x,y,r,n=28):
    return [(x+r*cos(i*2*pi/n),y+r*sin(i*2*pi/n)) for i in range(n)]
def sheet(out,holes,z,h,face=clear,side=edge):
    loops=[out]+[list(reversed(a)) for a in holes]
    # Use exactly the same constrained triangulation for the two polished faces.
    js="""import {ShapeUtils,Vector2} from 'three';
import fs from 'node:fs';
let [edge,...holes]=JSON.parse(fs.readFileSync(0,'utf8')).map(l=>l.map(p=>new Vector2(...p)));
console.log(JSON.stringify(ShapeUtils.triangulateShape(edge,holes)));"""
    faces=json.loads(subprocess.check_output(['node','--input-type=module','-e',js],input=json.dumps(loops).encode()))
    pts=sum(loops,[])
    def area(loop):
        return sum(x*v-y*u for (x,y),(u,v) in zip(loop,loop[1:]+loop[:1]))*.5
    assert abs(sum(area([pts[i] for i in f]) for f in faces)-sum(area(l) for l in loops))<.01,'overlapping cuts'
    for t in [0,h]:
        add(face,[(x,y,z+t) for x,y in pts],faces if t else [f[::-1] for f in faces])
    for loop in loops:
        count=len(loop)
        add(side,[(x,y,z+t) for t in [0,h] for x,y in loop],
            [(i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count)])
def chassis(four):
    # Draw the outline seen from above, with cut-away wheel wells. The
    # bow is a shallow ellipse, not a rounded rectangle.
    p.part='Upper deck'
    def bow(x,depth,width):
        return [(x+depth*cos(i*pi/64),width*sin(i*pi/64)) for i in range(-32,33)]
    def cross(x,y):
        v=[(-4,-9),(4,-9),(4,-4),(9,-4),(9,4),(4,4),(4,9),(-4,9),(-4,4),(-9,4),(-9,-4),(-4,-4)]
        return [(x+a,y+b) for a,b in v]
    # Keep the stock 65 mm tyre, TT shaft, bracket and screw dimensions.
    # The wheel openings start just beyond the outer clip tabs.
    if four:
        nose=bow(100,25,75)
        side=[(98,73),(98,51.6),(97,50.6),(27,50.6),(26,51.6),(26,73),(24,75)]
        upper=side+[(-x,y) for x,y in side[::-1]]
        outline=nose+upper+[(-x,-y) for x,y in nose]+[(-x,-y) for x,y in upper]
    else:
        end=bow(80,20,47.6)
        upper=[(-78,47.6),(-79,48.6),(-79,69)]
        outline=end+upper+[(-x,-y) for x,y in bow(80,20,70)]+[(x,-y) for x,y in upper[::-1]]
    holes=[]
    for k in ([-1,1] if four else [-1]):
        center=100 if four else 80
        holes.append(oval(k*(119 if four else 94),0,3.2,66))
        for s in [-1,1]:
            holes.append(oval(k*(center+(15 if four else 11)),s*46,3.2,23,angle=k*s*.32))
            for y in [15,24,33]:
                holes.append(oval(k*(center-6),s*y,7.8,4.3,.45))
            for y in [38,60]:
                holes.append(circle(k*(center+3),s*y,1.44))
            if four:
                holes.append(circle(k*91,s*45,1.71))
                holes.append(cross(k*61,s*9.6))
                for x in [46,76]:holes.append(circle(k*x,s*10,1.71))
                holes.append(oval(k*19,s*32,12,3.6,.46))
                holes.append(circle(k*36,s*6,1.68))
            else:
                for x in [-64,-51,-39,-22,-6]:
                    holes.append(circle(x,36*s,1.64))
                for x in [-66,-26]:
                    holes.append(oval(x,s*15,6,3,.4))
                holes.append(oval(-2,s*25,3.2,12,.45))
            x=k*(40 if four else 20)
            motor_z=38.5 if four else 35.5
            for j in [-1,1]:
                for u in [-8,5]:
                    holes.append(oval(x+u*s*j,s*(motor_z+j*10.55),5.8,2.35,.22))
            holes.append(oval(x+k*22,s*(motor_z-15.2),24,3.8,.38))
        holes.append(circle(k*88,0,9) if four else oval(-72,0,11,18,.62))
    if four:
        for s in [-1,1]:
            for x in [-16,16]: holes.append(circle(x,s*64,1.65))
            holes.append(circle(0,s*63,1.72))
            holes.append(oval(0,s*48,4.2,11,.35))
            for x in [-11,11]:holes.append(circle(x,s*16,1.4))
        for x in [-24,0,24]: holes.append(circle(x,0,1.65))
    else:
        holes.append(circle(4,0,10.25))
        holes.append(oval(-36,0,19.4,12.7,.84))
        holes.append(oval(24,0,7.75,25,.75))
        for s in [-1,1]:
            for x in [9,19,29,39,49,59,69,79]:
                holes.append(circle(x,42*s,1.62))
            for x in [30,43,56,69]:
                holes.append(oval(x,32*s,6.3,8.1,.38))
            for x in [36,52,68,84]:
                holes.append(circle(x,22*s,1.68))
            for x in [52,78]:holes.append(circle(x,s*12,1.65))
            for x in [42,90]:holes.append(circle(x,s*8,1.7))
            holes.append(circle(10,23*s,1.72))
        holes.append(circle(65,0,5.04))
    sheet(outline,holes,44,3)
    if four:
        p.part='Lower deck'
        sheet(outline,holes,18,3)
def disc():
    p.part='Slotted encoder'
    cuts=[oval(0,0,3.85,5.55,1.1)]
    for i in range(20):
        a=i*pi/10
        cuts.append(oval(8.04*cos(a),8.04*sin(a),4.85,1.12,.26,a,3))
    sheet(circle(0,0,11.6,96),cuts,-.75,1.5,absblack,dark)
    ring(absblack,0,0,0,4.32,3.48,3.1)
    ring(dark,0,0,0,11.57,11.23,1.63)
    for (name,m),(vs,_,_) in p.groups.items():
        vs[:]=[(x,-z,11.6+y) for x,y,z in vs]
def screw(x,y,z):
    ring(steel,x,y,z+.26,3.24,1.46,.52)
    cyl(nickel,x,y,z+1.27,2.67,1.55,'z',.49)
    for a in [.32,1.89]:box(dark,x,y,z+2.05,3,.53,.04,.01,a)
def post():
    p.part='M3 brass spacer'
    ring(gold,0,0,11.5,3.23,1.51,23,n=6)
    ring(gold,0,0,22.97,2.78,1.43,.18)
    cyl(steel,0,0,11.5,1.44,29)
    screw(0,0,26)
    cyl(nickel,0,0,-3.9,2.89,1.8,n=6)
# The common primitive helper only distinguishes X and Z. Rotate an
# X-axis profile into Y so the fork, tyre and hub share a transverse axle.
def transverse(fn,m,x,y,z,*args):
    start=len(p.groups.get((p.part,m),([],))[0])
    fn(m,0,0,0,*args)
    pts=p.groups[(p.part,m)][0]
    pts[start:]=[(x-b,y+a,z+c) for a,b,c in pts[start:]]
def bracket():
    p.part='TT mounting tab'
    sheet(oval(0,0,20,23,1.8),[circle(0,y,1.65) for y in [-6,6]],0,2)
    for x in [-8,5]:box(clear,x,13,1,5.4,3,2,.11)
    for (name,m),(vs,_,_) in p.groups.items():
        vs[:]=[(x,-z+1,y+11.5) for x,y,z in vs]
    for z in [5.5,17.5]:
        transverse(ring,steel,0,-1.25,z,2.93,1.46,.5,'y')
        transverse(cyl,nickel,0,-2.1,z,2.52,1.34,'y',.4)
        for w,h in [(2.72,.55),(.55,2.72)]:box(dark,0,-2.78,z,w,.04,h)
def caster():
    p.part='Swivel plate'
    sheet(oval(0,0,34,32,4),[circle(x,y,1.7) for x in [-13,13] for y in [-12,12]],42.45,1.55,silver,steel)
    for x in [-13,13]:
        for y in [-12,12]:
            cyl(steel,x,y,44.2,1.39,5.6)
            cyl(steel,x,y,41,2.84,2.7,n=6)
            screw(x,y,47)
    for z,r,h,m in [(41.6,11,2,steel),(40,9.2,1.9,dark),(38.6,10,1.7,nickel),(36,8,4,steel)]:
        cyl(m,0,0,z,r,h,'z',.43)
    p.part='Yoke'
    box(nickel,2,0,33.6,20,19.3,2,.6)
    for s in [-1,1]:
        box(steel,5.6,s*8.8,24.3,14.6,1.85,19,.78)
        transverse(cyl,nickel,6,s*8.8,14.3,7.1,1.85,'y',.42)
        transverse(cyl,dark,6,s*10,13,4,.9,'y',.18)
        transverse(cyl,nickel,6,s*11,13,3.45,1.64,'y',.58)
    transverse(cyl,steel,6,0,13,2,22,'y')
    p.part='Idler'
    transverse(cyl,white,6,0,13,13,14,'y',1.62,72)
    for s in [-1,1]:transverse(ring,white,6,s*7,13,10,6,.68,'y')
if __name__=='__main__':
    camera,floor=p.studio(480,5)
    p.scene.view_settings.exposure=-.5
    grey=floor.data.materials[0]
    graphite=mat('Graphite studio','30373F',0,.62)
    for name,make in [('chassis-four',lambda:chassis(True)),('chassis-two',lambda:chassis(False)),('encoder-disc',disc),('tt-bracket',bracket),('brass-spacer',post),('swivel-caster',caster)]:
        if sys.argv[1:] and name not in sys.argv[1:]:continue
        floor.data.materials[0]=graphite if name.startswith("chassis") or name=="tt-bracket" else grey
        make()
        objs=p.commit()
        for m in [absblack,nickel,steel,gold,white]:
            if any(o.data.materials[0]==m for o in objs):hw.finish(objs,m,.13,5)
        p.export(name,objs)
        p.render(objs,camera,floor,(.46,-1,.99 if name.startswith('chassis') else .54),.94,p.out/(name+'.png'))
