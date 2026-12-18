"""Original TT drivetrain in mm. Python 3.11 + bpy 4.3, like power_parts.py."""
import power_parts as hw
import bpy, sys
from math import hypot,atan2
from power_parts import p,mat,box,cyl,ring,rings,lathe,add,finish,label,outline,smd,silver,steel,gold,pcb,trace,absblack,rubber,silk,ceramic,pi,cos,sin
yellow=mat('Gearcase ABS','FFE20C',0,.39)
amber=mat('Recess','CF8708',0,.56)
rim=mat('Injection moulded hub','FFBB05',0,.32)
nylon=mat('Nylon','F8F6DF',0,.44)
tread=mat('Tyre blocks','242429',0,.63)
green=mat('Terminal green','239561',.02,.42)
strap=mat('Retaining clip','D7E1DB',0,.35)
strap.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=.32
strap.surface_render_method='DITHERED'
# Draw round parts on X then turn their axes towards the camera.
def across(name,x,h,build):
    p.part=name
    build()
    for (part,_),(vs,_,_) in p.groups.items():
        if part==name: vs[:]=[(x+v,-u,h+w) for u,v,w in vs]

def axle():
    def row(t):
        return [(t,max(-1.85,min(1.85,2.7*cos(i*pi/24))),2.7*sin(i*pi/24)) for i in range(48)]
    rings(nylon,[row(-18.6),row(18.6)],smooth=False)
    for side in (-1,1):cyl(nylon,side*10,0,0,3.2,.8,'x',.13)

def motor():
    p.part='Transmission'
    # Continuous top wall, joint recessed on the underside of the gearbox.
    p.part='Drilled shell'
    box(yellow,-15,0,11.5,38,19.6,23,.65)
    p.part='Transmission'
    box(yellow,-36.1,.95,11.5,5,2.5,2.6,.19)
    box(yellow,-15,0,.1,36.6,17.85,.18,.08)
    cyl(yellow,9.25,.82,11.5,8.96,13.6,'x',.35)
    # Flat faces of the 130-size can and the two keys of its black endbell.
    def profile(x,r,h):
        return [(x,.82+r*cos(i*pi/32),11.5+max(-h,min(h,r*sin(i*pi/32)))) for i in range(64)]
    rings(silver,[profile(14,8.18,6.82),profile(16,8.5,7.28),
                  profile(24.6,8.5,7.28),profile(24.86,8.32,7.1)])
    rings(absblack,[profile(24.74,8.35,7.16),profile(28.64,8.35,7.16),
                    profile(29.5,8.05,6.84),profile(30.37,7.18,6.06),
                    profile(30.97,5.96,5.36),profile(31.18,4,4)])
    for side in (-1,1):
        box(absblack,26.22,.82,11.5+side*7.28,6.13,4.57,.25,.1)
        box(rubber,25.45,.82,11.5+side*7.44,4.8,2.73,.13,.06)
        for j in (-1,1):
            box(steel,23.53,.82+j*3.31,11.5+side*7.18,2.4,1.72,.31,.11)
            box(silver,24.08,.82+j*3.31,11.5+side*7.39,1.16,1.63,.15,.06)
    cyl(steel,31.18,.82,11.5,3.22,.51,'x',.15)
    cyl(absblack,31.49,.82,11.5,2.46,.36,'x',.1)
    cyl(silver,31.72,.82,11.5,.96,.32,'x',.08)
    # The metal tabs exit at the back, below the edge of the retaining band.
    for side in (-1,1):
        y=.82+side*4.42
        box(gold,30.75,y,6.95,3.3,1.95,.32,.09)
        box(silver,32.1,y,7.23,2.5,1.06,.55,.13)
    # Curved return on the translucent motor clip, with a window for the bearing.
    ring(strap,31.53,.82,11.5,5.58,3.49,.65,'x')
    for side in (-1,1):
        y=.82+side*9.88
        box(strap,21.17,y,11.5,13.96,.81,8.88,.26)
        for j in (-1,1):
            box(strap,10.62,y,11.5+j*3.62,7.52,.81,1.64,.21)
            box(strap,21.16,y+side*.398,11.5+j*4.21,13.5,.09,.29,.04)
        box(strap,6.7,y,11.5,1.45,.81,8.88,.21)
        box(yellow,10.56,y,11.5,5.36,1.85,5.3,.3)
        box(yellow,10.56,y+side*.83,11.5,2.29,1.4,4.72,.31)
        def bend(a):
            return [(28.08+(3.65+r)*sin(a),.82+side*(6.23+(3.65+r)*cos(a)),11.5+side*z)
                    for r,z in [(-.4,-4.4),(.4,-4.4),(.4,4.4),(-.4,4.4)]]
        rings(strap,[bend(i*pi/32) for i in range(17)],smooth=False)
        box(strap,31.73,.82+side*5.13,11.5,.78,2.84,8.79,.34)
    def sides():
        for s in (-1,1):
            cyl(yellow,9.81*s,0,0,3.66,.45,'x',.14)
            if s>0:cyl(yellow,9.9*s,12,0,2,2.7,'x',.36)
            if s>0:ring(yellow,11.32*s,12,0,1.61,.64,.17,'x')
            for j in (-1,1):
                # Nickel pan head, washer, and diagonally broached cross recess.
                cyl(steel,8.47*s,22,6*j,1.72,.58,'x',.2)
                ring(silver,8.68*s,22,6*j,1.49,1.17,.18,'x')
                for w,h in [(2.19,.47),(.47,2.19)]:
                    vs,fs=p.cubegeo(.05,w,h,.022)
                    add(rubber,[(8.79*s+u,22+.8*v-.6*t,6*j+.6*v+.8*t) for u,v,t in vs],fs)
    across('Case details',-22,11.5,sides)
    across('Shaft',-22,11.5,axle)

def drill(objects):
    # Cut actual holes through each shell instead of using printed circles.
    tools=[]
    for sign in (-1,1):
        for x,r,z in [(-31.38,.94,8.1),(-17,.83,9.65),(-3,1.63,9),(0,2.01,6)]:
            bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=r,depth=24,location=(x,0,11.5+z*sign),rotation=(pi/2,0,0))
            tools.append(bpy.context.object)
    bpy.ops.object.select_all(action='DESELECT')
    for o in tools:o.select_set(True)
    bpy.ops.object.join()
    cutter=bpy.context.object
    for obj in objects:
        if not obj.name.startswith('Drilled shell'):continue
        bpy.context.view_layer.objects.active=obj
        mod=obj.modifiers.new('Through bores','BOOLEAN')
        mod.operation='DIFFERENCE'
        mod.solver='EXACT'
        mod.object=cutter
        bpy.ops.object.modifier_apply(modifier=mod.name)
        from mathutils.bvhtree import BVHTree
        mesh=obj.data
        tree=BVHTree.FromPolygons([v.co for v in mesh.vertices],[list(f.vertices) for f in mesh.polygons])
        assert max(abs(v.co.y) for v in mesh.vertices)<9.81
        for x,z in [(-31.38,8.1),(-17,9.65),(-3,9),(0,6)]:
            for side in (-1,1):
                assert tree.ray_cast((x,-15,11.5+side*z),(0,1,0))[0] is None
        print('8 shell openings verified')
    bpy.data.objects.remove(cutter,do_unlink=True)

def tyre():
    lathe(rubber,(0,0,0),[(-12,24),(-11.9,28),(-11.1,30),(-9,31.1),(-6,31.45),(6,31.45),(9,31.1),(11.1,30),(11.9,28),(12,24),(11,23),(-11,23)],96,'x',True)
    for s in (-1,1):
        ring(tread,11.9*s,0,0,27,26.6,.34,'x',96)
        ring(rim,10*s,0,0,24.55,21.45,2.15,'x',80)
    ring(rim,0,0,0,23.65,22,21,'x',80)
    # Double-flat keyway sized to the gearbox shaft.
    def hub(t,r,flat=False):
        return [(t,max(-1.94,min(1.94,r*cos(a))) if flat else r*cos(a),r*sin(a)) for a in [i*pi/32 for i in range(64)]]
    rings(rim,[hub(-14,4.8),hub(-13.4,5.2),hub(-6,5.2),hub(-5,6.2),hub(8,6.2),hub(8.45,5.8),hub(8.45,2.84,True),hub(-14,2.84,True)],True,smooth=False)
    for side in (-1,1):
        ring(rim,10.91*side,0,0,24.48,23.35,1.52,'x',80)
        ring(rim,10.41*side,0,0,22.24,20.97,1.71,'x',80)
        ring(tread,11.98*side,0,0,25.4,25.15,.34,'x',96)
    for i in range(5):
        a=i*2*pi/5
        # Flared spoke shoulders and a shallow moulded rib on the inside.
        def spoke(u,w,front):
            section=[(-5,-w+.33),(-4.65,-w),(front-.3,-w),(front,-w+.32),(front,w-.32),(front-.3,w),(-4.65,w),(-5,w-.33)]
            return [(x,u*cos(a)-v*sin(a),u*sin(a)+v*cos(a)) for x,v in reversed(section)]
        rings(rim,[spoke(*row) for row in [(4,4.99,7.7),(6.5,4.56,7.5),(9,3.48,7.34),(16,2.23,7.18),(20,2.14,7.24),(21.3,2.99,7.5),(22.7,4.41,7.95)]],smooth=False)
        cyl(rim,7.51,7.11*cos(a),7.11*sin(a),.83,.17,'x',.069,20)
    for i in range(28):
        for side in (-1,1):
            a=i*pi/14
            for x,r,l,w in [(3.81,31.64,6.8,4.38),(9.47,30.39,3.48,4.57)]:
                vs,fs=p.cubegeo(l,w,1.55,.32)
                pts=[]
                for u,v,h in vs:
                    q=v-u*.58+(1.6 if x>8 else 0)
                    y=r+h-(u*.56 if x>8 else 0)
                    pts.append((side*(x+u),y*cos(a)-q*sin(a),y*sin(a)+q*cos(a)))
                add(tread,pts,[tuple(reversed(f)) if side<0 else f for f in fs])

def driver():
    p.part='FR4'
    # Perforated end strips with four plated mechanical bores.
    for x,w in [(-11.1,7.8),(1,7.6),(11.6,6.8)]:
        box(pcb,x,0,1.04,w,23,1.6)
    for x in (-5,6.5):
        width=2.2 if x<0 else 1.7
        box(pcb,x,0,1.04,width*2,14.2,1.6)
        for y in (-9.3,9.3):
            def row(z,out):
                pts=[]
                corner=atan2(2.2,width)
                for a in sorted([i*pi/24 for i in range(48)]+[corner,pi-corner,pi+corner,2*pi-corner]):
                    u,v=cos(a),sin(a)
                    k=min(width/max(abs(u),.00001),2.2/max(abs(v),.00001)) if out else 1.45
                    pts.append((x+k*u,y+k*v,z))
                return pts
            rings(pcb,[row(.24,True),row(1.84,True),row(1.84,False),row(.24,False)],True,smooth=False)
            ring(steel,x,y,1.04,1.54,1.42,1.64)
    track=mat('Under mask copper','12547D',.19,.43)
    def path(points,w=.24):
        for (x,y),(u,v) in zip(points,points[1:]):
            box(track,(x+u)*.5,(y+v)*.5,1.868,hypot(u-x,v-y),w,.018,a=atan2(v-y,u-x))
    for side in (-1,1):
        for j in range(3):
            y=(5.7+j*.41)*side
            path([(13.5,(j+.5)*2.54*side),(12-j*.65,(j+.5)*2.54*side),(9-j*.71,y),(4.4-j*.35,y),(3.5-j*.3,(7+j*.43)*side),(1,(7+j*.43)*side)])
        path([(-11,2.54*side),(-5.52,2.54*side),(-3.42,4.64*side),(-1.93,4.64*side),(-1.93,6.2*side)],.64)
        path([(-11,7.62*side),(-8.5,7.62*side),(-6.06,5.18*side),(-3.25,5.18*side),(-2.58,5.85*side),(-2.58,10.9*side),(-1.87,10.9*side)],.46)
        for x,y in [(3.71,8.65),(5,6.53),(-3.19,6.53),(9.31,7.21),(8.68,.91)]:
            cyl(gold,x,y*side,1.9,.25,.052,n=16)
            cyl(rubber,x,y*side,1.93,.15,.025,n=16)
    hw.blue=green
    hw.terminal(-11.18,4)
    for y in [-5.08,5.08]:
        outline(-11.18,y,7.96,10.27)
        box(green,-13.6,y,11.8,2,.51,.32,.13)
    box(pcb,-11.18,0,11.95,6.79,.16,.04)
    for y in [-7.62,-2.54,2.54,7.62]:
        ring(green,-11.18,y,11.93,2.04,1.94,.16)
        cyl(steel,-11.18,y,.2,1.2,.34,b=.16)
        cyl(silver,-11.18,y,.074,.61,.143,b=.052)
    for s in (-1,1):
        p.part='Bridge'
        y=s*8.09
        label('MOTOR '+('A' if s>0 else 'B'),-6.62,s*3.42,1.92,.78,a=pi/2)
        for j in range(4):
            x=(j-1.5)*1.27
            for t in (-1,1):
                box(silver,x,y+t*2.81,1.99,.78,1.11,.29,.11)
                box(steel,x,y+t*2.35,2.41,.47,.25,.97,.095)
                box(silver,x,y+t*2.07,2.84,.47,.83,.25,.089)
                box(trace,x+1.34,y+t*2.43,1.887,2.68,.26,.011)

        box(absblack,0,y,2.98,5,3.96,1.81,.25)
        cyl(rubber,-1.76,y-1.33,3.901,.35,.033)
        label('L9110S',0,y+.43,3.91,.72,steel)
        label('HTC',.29,y-.62,3.91,.51,steel)
        outline(0,y,5.33,4.41)
        smd(-4,s*3.05,ceramic)
        if s>0:smd(.2,4.08,ceramic)
        smd(6.1,s*4.96)
        smd(6.1,s*2.12)
        for n in (0,1):
            label('R'+str((1 if s>0 else 3)+n),8.87,s*(4.96-2.84*n),1.94,.72)
        label('C'+str(4 if s>0 else 3),-4,s*4.58,1.94,.68)
        label('C'+str(2 if s>0 else 1),2.89,4.08 if s>0 else 1.48,1.94,.68)
    smd(.2,1.48,ceramic)
    smd(.2,-3.45)
    label('R5',2.89,-3.45,1.94,.68)
    p.part='D1'
    outline(.2,-1,3.51,1.97)
    label('D1',2.89,-1,1.94,.74)
    for x in (-1.04,1.44):
        box(silver,x,-1,2.13,.74,1.55,.53,.09)
    box(silk,.2,-1,2.34,2.36,1.39,.54,.08)
    box(green,-.77,-1,2.62,.2,1.29,.04)
    box(mat('Driver LED','E8CCC1',0,.21),.22,-1,2.72,1.55,1.16,.38,.14)
    p.part='Input posts'
    for i,name in enumerate(['A-IB','A-IA','VCC','GND','B-IA','B-IB']):
        y=(2.5-i)*2.54
        label(name,10.79,y,1.94,.86,a=pi/2)
        box(absblack,13.49,y,3.1,2.53,2.53,2.52,.28)
        box(silver,13.49,y,5.5,.65,.65,10.85,.06)
        cyl(steel,13.49,y,.2,.81,.34,b=.12)
        box(trace,4,y,.21,18,.47,.025)
    outline(13.49,0,2.82,15.6)
    label('L9110S',0,0,.19,1.45,wrap=lambda u,v:(-u,v,.19))

if __name__=='__main__':
    camera,floor=p.studio(640,10)
    p.scene.view_settings.exposure=-.65
    p.scene.view_settings.view_transform="Standard"
    p.scene.view_settings.look="None"
    for name,make,view in [('tt-motor',motor,(.34,-.73,1.24)),('tt-wheel',lambda:across('Wheel',0,32.5,tyre),(.68,-1,.55)),('l9110s',driver,(-.76,-1,1.42))]:
        if sys.argv[1:] and name not in sys.argv[1:]:continue
        make()
        objs=p.commit()
        if name=='tt-motor':drill(objs)
        for m,amount in [(yellow,.08),(rim,.08),(rubber,.21),(tread,.18),(silver,.22),(steel,.23),(green,.12),(pcb,.17)]:
            if any(o.data.materials[0]==m for o in objs): finish(objs,m,amount,6)
        p.export(name,objs)
        p.render(objs,camera,floor,view,.92,p.out/(name+'.png'))
