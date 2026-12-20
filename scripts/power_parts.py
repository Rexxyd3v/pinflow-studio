"""PinFlow passives and power modules. Python 3.11 + bpy 4.3. Dimensions in mm.
Z is up, Y points towards the rear. Pin positions correspond to src/circuit/bench.ts.
"""
import sys
from math import sin,cos,pi,atan2,hypot
import buzzers as p
from buzzers import scene,bpy,V,mat,box,cyl,lathe,ring,rings,add
from finishes import finish

absblack=mat('Moulded ABS','18191E',.08,.48)
rubber=mat('Rubber','121217',0,.65)
black=mat('Black sleeve','101015',.06,.36)
grey=mat('Cathode paint','898996',.16,.47)
silver=mat('Tinned copper','C4C1BC',.58,.38)
steel=mat('Brushed alloy','979899',.62,.44)
gold=mat('Brass screw','C09747',.62,.37)
silk=mat('Legend','F2F2EB',0,.62)
copper=mat('Copper','984A2B',.3,.57)
pcb=mat('Blue solder mask','10366B',.08,.54)
trace=mat('Plated track','22477B',.08,.5)
blue=mat('Screw block','1857A2',.06,.46)
ceramic=mat('Ceramic','D4BC8E',0,.58)
red=mat('Red PVC','D22C1A')
font=bpy.data.fonts.load('C:/Windows/Fonts/arialbd.ttf')

def label(text,x,y,z,size,m=silk,a=0,wrap=None):
    curve=bpy.data.curves.new('Print','FONT')
    curve.body=text
    curve.font=font
    curve.size=size*1.4
    curve.align_x=curve.align_y='CENTER'
    curve.resolution_u=2
    obj=bpy.data.objects.new('Print',curve)
    scene.collection.objects.link(obj)
    mesh=bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    vs=[]
    for v in mesh.vertices:
        i,j=v.co.x,v.co.y
        u,t=i*cos(a)-j*sin(a),i*sin(a)+j*cos(a)
        vs.append(wrap(u,t) if wrap else (x+u,y+t,z))
    add(m,vs,[tuple(face.vertices) for face in mesh.polygons])
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.meshes.remove(mesh)
    bpy.data.curves.remove(curve)

def wire(m,points,r,n=12):
    pts=list(map(V,points))
    rows=[]
    v=V((0,0,1))
    for i,pt in enumerate(pts):
        normal=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
        if abs(v.dot(normal))>.999:v=V((0,1,0))
        u=v.cross(normal).normalized()
        v=normal.cross(u).normalized()
        rows.append([tuple(pt+r*(u*cos(j*2*pi/n)+v*sin(j*2*pi/n))) for j in range(n)])
    rings(m,rows)

def capacitor():
    p.part='Radial'
    lathe(black,(0,0,0),[(.28,2.87),(.39,3.11),(.54,3.2),(1.45,3.2),
        (1.66,3.04),(1.82,3.01),(2.05,3.17),(2.2,3.2),(11.19,3.2),
        (11.38,3.12),(11.49,2.94),(11.5,2.77)])
    cyl(silver,0,0,11.5,2.76,.045,b=.018)
    cyl(rubber,0,0,.25,2.56,.18)
    for i in range(3):
        a=i*2*pi/3+pi/6
        box(steel,1.18*cos(a),1.18*sin(a),11.53,2.42,.11,.02,a=a)
    for s in (-1,1):
        cyl(steel,s*1.27,0,.16,.51,.15,b=.05)
        cyl(silver,s*1.27,0,-2.3,.254,5.07)
    # Negative lead is on the right.
    rows=[[(r*cos(t*.035),r*sin(t*.035),z) for t in range(-12,13)]
          for z,r in [(2.04,3.18),(2.22,3.21),(11.16,3.21),(11.36,3.13)]]
    rings(grey,rows,caps=False)
    for z in (3.7,6.58,9.46):
        box(rubber,3.23,0,z,.025,.22,1.27)
    p.part='Value'
    for a in [-1.44,1.44]:
        label('1µF 160V',0,0,0,1.05,grey,pi/2,
              lambda u,v:(3.26*cos(a+u/3.26),3.26*sin(a+u/3.26),6.62+v))
    label('105°C',0,0,0,.69,steel,pi/2,lambda u,v:(3.24*sin(u/3.24-2.38),-3.24*cos(u/3.24-2.38),6.4+v))

def diode(small=False):
    if small:
        p.part='DO41'
        lathe(black,(0,0,1.62),[(-2.57,1.19),(-2.44,1.37),(2.44,1.37),(2.57,1.19)],axis='x')
        cyl(grey,1.88,0,1.62,1.387,.67,'x')
        for s in (-1,1):
            wire(silver,[(s*2.42,0,1.62)]+[(s*(6.42+1.2*sin(i*pi/20)),0,.42+1.2*cos(i*pi/20)) for i in range(11)]+[(s*7.62,0,-4.3)],.407,20)
        return
    p.part='DO-201AD'
    lathe(black,(0,0,2.78),[(-4.75,2.32),(-4.69,2.47),(-4.55,2.55),(4.55,2.55),(4.69,2.47),(4.75,2.32)],axis='x')
    cyl(grey,3.76,0,2.78,2.565,1.22,'x')
    for s in (-1,1):
        cyl(steel,4.78*s,0,2.78,1.04,.17,'x',.06)
        path=[(s*4.69,0,2.78)]+[(s*(6.42+1.2*sin(i*pi/20)),0,1.58+1.2*cos(i*pi/20)) for i in range(11)]+[(s*7.62,0,-4.3)]
        wire(silver,path,.58,24)
    p.part='Value'
    for t in (0,pi):
        label('1N5822',0,0,0,1.09,grey,0,lambda u,v:(u-.6,2.62*sin(t+v/2.62-.36),2.78+2.62*cos(t+v/2.62-.36)))

def ldr():
    p.part='Photoresistor'
    resin=mat('Red epoxy','A93719',.04,.36)
    # Z=0 is the seating plane, not the underside of the sensor.
    # Keep the original insertion depth and 2.54 mm pitch.
    base=14.0
    tip=-4.59
    joint=base+.56
    cyl(resin,0,0,base+.775,2.56,1.55,b=.25)
    cyl(ceramic,0,0,base+1.495,2.46,.41,b=.1)
    for s in (-1,1):
        cyl(silver,s*1.27,0,(tip+joint)/2,.227,joint-tip)
        cyl(silver,1.96*s,0,base+1.715,.31,.04)
        box(copper,1.6*s,0,base+1.725,.34,2.48,.055,.02)
        for i in range(-2,3):
            if (i%2==0)==(s==1):box(copper,s*.17,i*.59,base+1.735,2.91,.24,.06,.025)

def battery(slots):
    width=19.7*slots+2.2
    p.part='Tray'
    box(absblack,0,0,1,width,76,2,.83)
    for side in (-1,1):
        box(absblack,side*(width/2-.85),0,8.5,1.68,75.9,16.9,.58)
        box(absblack,0,side*37.05,8.6,width-.2,1.91,17.1,.76)
    for j in range(1,slots):
        i=j-slots/2
        box(absblack,19.7*i,0,4.12,1.05,72.8,6.2,.31)
    cell=mat('Blue shrink wrap','075AD2',.03,.29)
    for i in range(slots):
        x=(i-(slots-1)/2)*19.7
        s=(-1)**i
        p.part='Tray'
        # Moulded retaining ribs, ejector circles and cylindrical polarity legend.
        for side in (-1,1):
            for end in (-1,1):
                box(absblack,x+side*8.98,end*26,3.62,1.53,14.2,4.58,.65)
                box(matte,x+side*6.55,end*32.42,2.28,2.12,4.31,.56,.27)
            ring(rubber,x,side*25,2.05,4.42,4.05,.15,n=40)
            box(matte,x+side*3.48,0,2.09,.42,27.5,.24,.1)
            box(matte,x,side*13.66,2.09,7.29,.42,.24,.1)
            ring(matte,x+side*6.83,side*7.05,2.08,1.85,1.52,.17,n=24)
        box(matte,x,14.59*s,2.1,3.37,1.72,.22,.08)
        for j in [1,-1]:
            box(steel,x,s*j*36,10.96,11,.51,12,.17)
            wire(gold,[(x,s*j*35,11),(x,s*j*38.06,11)],1.61,24)
            wire(rubber,[(x,s*j*38.06,11),(x,s*j*38.2,11)],.94,24)
            wire(steel,[(x,s*j*38.19,11),(x,s*j*38.21,11)],.6,24)
            if j==1:wire(silver,[(x,s*34.56,11),(x,s*36,11)],2.46,24)
            label('+' if j>0 else '−',x,s*j*25,2.08,5.3,matte)
        label('18650    3.7 V',x,0,2.05,2.39,matte,pi/2)
        for yy in [-17,17]:
            cyl(rubber,x,yy,2.02,2.1,.065,n=24)
            cyl(steel,x,yy,2.08,1.36,.05,n=24)
            ring(steel,x,yy,2.07,2.18,2,.07,n=24)
        # In the empty bays the compression springs extend into the opening.
        for empty in (True,False):
            p.part=('Spring' if empty else 'Cell')+str(i+1)
            pts=[]
            for j in range(81):
                t=j/80
                a=t*8*pi
                pts.append((x+(5-2*t)*cos(a),-s*(35.5-t*(10 if empty else 3)),11+(5-2*t)*sin(a)))
            wire(silver,pts,.34,8)
        p.part='Cell'+str(i+1)
        def barrel(m,y,r,h):
            rings(m,[[(x+r*cos(j*pi/32),y+k*h/2,11-r*sin(j*pi/32)) for j in range(64)] for k in (-1,1)])
        barrel(cell,0,9.08,64.6)
        for j in [-1,1]: barrel(silver,j*32.4,7.6,.24)
        barrel(silver,s*33.66,3.34,2.6)
        for j in (-1,1):
            barrel(cell,31.84*j,9.135,.63)
            barrel(cell,32.64*j,8.89,.14)
            barrel(silver,32.75*j,6.23,.14)
        for txt,offset in [('ICR18650    3.7 V   +',0),('Li-ion     2600 mAh',-2.28)]:
            label(txt,0,0,0,1.49,rubber,s*pi/2,
                  lambda u,v:(x+9.18*sin((u+offset)/9.18-.71),v,11+9.18*cos((u+offset)/9.18-.71)))
    p.part='Tray'
    for side,m in [(1,red),(-1,rubber)]:
        wire(m,[(side*1.38,-37,4),(side*1.45,-39.5,3.7),(side*2.3,-41,2.93),(side*4.4,-43,2.37),(side*4.93,-44.2,2.3),(side*5,-46,2.3)],.9)
        wire(silver,[(side*5,-46,2.3),(side*5,-48,2.3)],.55)

matte=mat('Embossed markings','34353A',.04,.48)

def module(w,h):
    p.part='Board'
    # Four plated-through mounting holes on the converter, with real openings.
    if w>50:
        box(pcb,0,0,1.04,w-8.4,h,1.6)
        for s in (-1,1):
            box(pcb,s*(w/2-2.1),0,1.04,4.2,h-8.4,1.6)
            for t in (-1,1):
                x,y=(w/2-2.1)*s,(h/2-2.1)*t
                def row(z,outer):
                    circle=[]
                    for j in range(40):
                        u,v=cos(j*pi/20),sin(j*pi/20)
                        r=2.1/max(abs(u),abs(v)) if outer else 1.28
                        circle.append((x+u*r,y+v*r,z))
                    return circle
                rings(pcb,[row(.24,True),row(1.84,True),row(1.84,False),row(.24,False)],closed=True,smooth=False)
                for z in (1.854,.226):ring(silver,x,y,z,1.78,1.28,.05,n=40)
                ring(steel,x,y,1.04,1.29,1.24,1.63,n=40)
    else:
        box(pcb,0,0,1.04,w,h,1.6,.4)
    for s in (-1,1):
        for i in range(4):
            y=s*(1.4+i*1.43)
            for a,b,c,d in [(-w*.4,y,-w*.28,y),(-w*.28,y,-w*.22,y-2),(-w*.22,y-2,w*.4,y-2)]:
                box(trace,(a+c)/2,(b+d)/2,1.857,hypot(c-a,d-b),.42,.019,a=atan2(d-b,c-a))


def outline(x,y,w,h):
    for side in (-1,1):
        box(silk,x,y+side*h/2,1.899,w,.104,.025)
        box(silk,x+side*w/2,y,1.899,.104,h,.025)

def terminal(x,count):
    p.part='Screw terminal'
    s=1 if x>0 else -1
    for i in range(count):
        y=5.08*(i-(count-1)/2)
        # Open front. Top, bottom and side webs surround a folded metal cage.
        # A 6.4 mm jumper pin clears the backstop at depth 6.78 mm.
        box(blue,x,y,2.43,7.55,5.06,1.15,.12)
        box(blue,x,y,8.27,7.55,5.06,2.14,.13)
        box(blue,x-s*3.43,y,5.13,.69,5.06,4.59,.07)
        box(rubber,x-s*3.06,y,5.1,.08,3.96,4.14)
        for side in (-1,1):
            box(blue,x,y+side*2.265,5.1,7.55,.522,4.41,.095)
            box(steel,x+s*.22,y+side*1.762,5.08,6.41,.36,3.94,.043)
            box(silver,x+s*3.41,y+side*1.768,5.07,.11,.32,3.73,.046)
        box(steel,x+s*.22,y,3.34,6.41,3.84,.56,.082)
        box(gold,x+s*.18,y,3.7,6.16,3.11,.18,.052)
        box(silver,x+s*.22,y,6.61,6.41,3.81,1.08,.09)
        box(steel,x+s*.08,y,5.94,5.94,3.03,.28,.063)
        for k in range(5):box(steel,x+s*(k*.64-1.33),y,3.83,.11,2.92,.12)
        box(blue,x-s*3.18,y,10.32,1.15,5.06,2.12,.13)
        box(blue,x+s*3.18,y,10.12,1.16,5.06,1.92,.12)
        # A genuine socket recess with a rolled lip and inset slotted screw.
        def bore(z,r,square=False):
            points=[]
            for j in range(48):
                a=j*pi/24
                d=r/max(abs(cos(a)),abs(sin(a))) if square else r
                points.append((x+d*cos(a),y+d*sin(a),z))
            return points
        rings(blue,[bore(9.05,2.52,True),bore(11.76,2.52,True),bore(11.94,2.38,True),
                    bore(11.94,1.94),bore(11.82,1.82),bore(9.05,1.82)],closed=True,smooth=False)
        cyl(rubber,x,y,9.42,1.82,.15,n=32)
        cyl(steel,x,y,9.86,1.62,.7,b=.12,n=36)
        box(rubber,x,y,10.22,3.09,.35,.03,a=pi*.27)
        box(rubber,x,y,10.22,.34,1.86,.03,a=pi*.27)
        cyl(steel,x,y,.18,.71,.32,n=16)
        if i<count-1:box(pcb,x,y+2.54,11.88,3.6,.34,.14,.05)

def smd(x,y,m=absblack):
    outline(x,y,3.68,2.09)
    box(m,x,y,2.51,2.84,1.52,1.18,.09)
    for i in (-1,1):box(silver,x+i*1.27,y,2.48,.54,1.61,1.2,.075)
    if m==absblack:label('102',x,y,3.13,.53)


def relay():
    module(45,18)
    terminal(-17.52,3)
    p.part='Relay'
    housing=mat('Songle blue','17427E',.05,.43)
    box(rubber,-4.02,0,2.38,19.3,15.7,1.12,.24)
    box(housing,-4.02,0,10.08,19.18,15.45,14.53,.27)
    box(housing,-4.02,0,3.1,19.45,15.74,.38,.14)
    for y in [-5.08,0,5.08]:
        label('NO' if y<0 else 'NC' if y>0 else 'COM',-21.83,y,1.91,.82,a=pi/2)
    mark=mat('Moulded circle','103567',0,.63)
    for x,y,r in [(-4,2,1.43),(3.22,5.48,.97)]:
        cyl(mark,x,y,17.357,r,.02,n=36)
        ring(steel,x,y,17.38,r,r-.069,.031,n=36)
    p.part='Mark'
    for text,y,h in [('SONGLE',5.39,1.48),('10A   250VAC     10A   125VAC',-.87,.93),
                     ('10A     30VDC     10A     28VDC',-2.59,.95),('SRD-5VDC-SL-C',-5.28,1.36)]:
        label(text,-4.3,y,17.4,h)
    for i in range(3): box(silk,-11+i*.86,5.44,17.38,.51,2,.044,a=.43)
    ring(silk,.87,5.97,17.38,.52,.44,.03,n=24)
    label('R',.87,5.97,17.4,.55)
    label('CQC',-10.87,1.68,17.39,.81)
    ring(silk,-10.87,1.68,17.38,1.86,1.73,.03,n=32)
    label('cRUus',.68,1.68,17.39,1.21)
    p.part='Driver'
    for y in (5.73,3.3,.87):
        smd(9.56,y)
    for y in (-2.72,-6.33):
        for x in (7.28,10.94):box(silver,x,y,2.28,1.16,1.66,.83,.07)
        outline(9.13,y,5.32,2.27)
    for i in (-1,1):box(silver,8.23,-2.72+i,2.5,2,.49,.64)
    box(absblack,9.21,-2.72,3.21,1.73,3.05,1.56,.15)
    cyl(red,9.14,-6.33,2.92,.79,3.1,'x',.16,n=24)
    cyl(rubber,8.14,-6.33,2.92,.796,.38,'x',n=24)
    for i,name in enumerate(['IN','GND','VCC']):
        y=(1-i)*2.54
        box(absblack,15.32,y,3.09,2.5,2.5,2.54,.21)
        box(silver,15.32,y,6.1,.68,.68,9.68,.057)
        label(name,18.9,y,1.91,1.15)
    outline(15.32,0,3.39,8.05)
    for y,m in [(6.22,mat('Relay signal lens','BF190D',0,.25)),(-6.22,mat('Relay power lens','009436',0,.25))]:
        for x in (17.22,19.76):
            cyl(silver,x,y,3.1,.23,2.46,n=12)
        ring(silk,18.49,y,1.919,1.95,1.78,.04,n=24)
        label('+',15.42,y,1.91,1.6)
        lathe(m,(18.49,y,0),[(3.77,1.71),(4.25,1.71),(4.29,1.49),(6.69,1.49),(7.2,1.39),(7.72,1.06),(8.02,.61),(8.16,.16)],32)

def buck():
    module(65,35)
    for s in (-1,1):
        terminal(27.59*s,2)
        p.part='Converter'
        for t in [-1,1]:
            label(('VIN' if s>0 else 'VOUT')+('+' if t==-1 else '−'),s*27.34,t*9.17,1.91,1.37,a=pi/2)
            ring(silver,s*30.45,t*7.26,1.91,1.42,.91,.04,n=30)
            cyl(matte,s*30.45,t*7.26,1.88,.91,.038,n=24)
        if s>0:
            for i in range(3):smd(21.31,9.14+i*2.58)
            smd(16.6,14.3)
            smd(16.6,11.67)
        else:
            for i in range(3):smd(-16.6-i*3.58,4.08,ceramic if i==1 else absblack)
            label('S1',-14.8,14.58,1.91,.98)
        x=s*20.23
        box(rubber,x,-8,2.26,8.16,8.16,.85,.25)
        outline(x,-8,8.47,8.48)
        lathe(silver,(x,-8,2.23),[(0,4),(.72,4),(1.02,3.78),(1.4,4),(10.27,4),(10.47,3.8)])
        for text,y in [('220',-6.04),('35V',-7.86),('VT',-9.56)]:label(text,x,y,12.77,1.41,rubber)
        add(matte,[(x+3.78*cos(-pi*.5+i*pi/60),-8+3.78*sin(-pi*.5+i*pi/60),12.75) for i in range(-13,14)],[tuple(range(27))])
    label('HW',-20,-15.01,1.91,2.5)
    # Power inductor, adjustable cermet trimmer and regulator with tab.
    outline(-8,-3.7,12.1,12.1)
    for i in (-1,1):
        for j in (-1,1):cyl(rubber,-8+i*4.41,-3.7+j*4.41,8.59,.86,.22,n=20)
    box(absblack,-8,-3.7,5.23,11.8,11.8,6.62,.86)
    cyl(matte,-8,-3.7,8.45,5.26,1,b=.32)
    label('470',-8,-3.7,8.98,2.54,rubber)
    ring(rubber,-8,-3.7,8.93,5.19,4.93,.12,n=36)
    box(blue,-7.68,-12.82,6.81,10.25,4.88,9.9,.22)
    cyl(gold,-4.23,-12.82,12.21,1.28,1.02,b=.16)
    box(rubber,-4.23,-12.82,12.74,2.38,.25,.04,a=.55)
    label('W 103',-9.11,-12.82,11.8,.99,pcb)
    box(silk,5.48,-15.96,1.93,13.06,2.18,.04)
    label('LM2596S-ADJ',5.48,-15.96,1.98,1.17,pcb)
    box(silver,7.16,-10.23,2.51,10.49,10.12,1.24,.21)
    box(absblack,7.16,-8.78,4.91,10.41,8.22,4.03,.29)
    for i in range(5): box(steel,7.16+(i-2)*1.7,-3.01,3.23,.94,3.72,.94,.1)
    label('LM2596S',7.16,-8.24,6.96,1.12,steel,pi)
    label('ADJ',7.16,-10.21,6.96,1.15,grey,pi)
    for x,y in [(2,1.46),(7,1.46),(12,1.46),(17,1.46),(16,-14.53),(16,5.42),(21,5.42)]:
        smd(x,y,ceramic if x==17 else absblack)
    box(steel,-19.83,12.8,3.96,6.3,6.3,4.22,.17)
    cyl(absblack,-19.83,12.8,7.11,1.96,2.54,b=.21)
    for i in (-1,1):
        for j in (-1,1):cyl(absblack,-19.83+i*2.18,12.8+j*2.18,6.27,.41,.36,n=12)
    # Two independently driven SMD status lamps beside the range switch.
    for name,y in [('IN',11.49),('OUT',7.24)]:
        x=-14.81
        lens=mat('Meter '+name+' lens','8B3530',.03,.28)
        outline(x,y,1.99,3.13)
        for side in [-1,1]:box(silver,x,y+side*1.08,2.14,1.53,.71,.43,.075)
        box(silk,x,y,2.39,1.44,1.96,.64,.1)
        box(lens,x,y,2.88,1.29,1.59,.58,.22)
        label(name,x,y-1.92,1.925,.75)
    label('IN / OUT',-19.67,7.12,1.92,.98)
    p.part='Meter'
    box(silk,0,9.46,5.89,25.73,12.3,8.13,.31)
    box(rubber,0,9.46,10.02,25.38,11.96,.27,.11)
    # The separate overlay in benchScene lights these same seven bars.
    def segment(x,y,r,vertical=False):
        coords=[(-r,0),(.38-r,-.39),(r-.38,-.39),(r,0),(r-.38,.39),(.38-r,.39)]
        add(grey,[(x+(-v if vertical else u),y+(u if vertical else v),10.196) for u,v in coords],[tuple(range(6))])
    for x in (-8,0,8):
        for y in (-4.25,0,4.25):
            segment(x,9.46+y,2.29)
        for i in (-1,1):
            for j in (-1,1):segment(x+2.41*i,9.46+j*2.12,2,True)
        cyl(grey,x+3.68,5.24,10.18,.46,.04,n=14)

if __name__=='__main__':
    camera,floor=p.studio(480,6)
    for name,build,view in [
        ('capacitor-1uf',capacitor,(.62,-1,.51)),('diode-1n5822',diode,(.45,-1,.87)),
        ('diode-do41',lambda:diode(True),(.45,-1,.87)),
        ('ldr-gl5528',ldr,(.3,-1,1.25)),('buck-lm2596',buck,(-.68,-1,1.49)),
        ('relay-srd',relay,(-.89,-1,1.11)),
        *[(f'holder-{n}s',lambda n=n:battery(n),(.57,-1,1.47)) for n in range(1,5)]]:
        if sys.argv[1:] and name not in sys.argv[1:]:continue
        build()
        objs=p.commit()
        for material,amount in [(silver,.26),(steel,.28),(blue,.22),(black,.14),(absblack,.24),(matte,.27),(pcb,.105)]+[(m,.19) for m in bpy.data.materials if m.name in ('Songle blue','Blue shrink wrap')]:
            if any(o.data.materials[0]==material for o in objs):
                finish(objs,material,amount,7)
        p.export(name,objs)
        for o in objs:
            if o.name.startswith('Spring'):o.hide_render=True
        if name=='diode-do41':
            for o in objs:bpy.data.objects.remove(o,do_unlink=True)
            continue
        p.render(objs,camera,floor,view,.92,p.out/(name+'.png'))
