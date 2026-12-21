"""AI Thinker camera kit. Dimensions in mm. Component faces +Z, SD mouth +Y."""
from power_parts import p,box,ring,cyl,lathe,label,mat,silver,steel,silk,absblack,ceramic,finish,pi
from math import atan2,hypot,sin,cos
from pathlib import Path
import shutil
mask=mat('Black solder mask','10121A',.12,.5)
trace=mat('Under-mask copper','262833',.21,.5)
edge=mat('FR4 edge','756747',.25,.6)
tin=mat('Solder meniscus','CECED0',.79,.26)
can=mat('Satin nickel shield','CECBC2',.67,.39)
contact=mat('FFC contact','E2B96F',.56,.35)
package=mat('Chip moulding','24242A',.02,.59)
hole=mat('Socket recess','050508',0,.67)
white=mat('FPC housing','E9E5DD',.04,.45)
mark=mat('Etched type','9B9C9E',0,.46)
flash=mat('Flash lamp','F6DE74',.05,.31)
flex=mat('Amber polyimide','B9580A',.16,.33)
copper=mat('Flex routing','FCAB31',.43,.4)
glass=mat('AR coated glass','310C25',.54,.1)
glint=mat('Lens coating','B52442',.44,.14)
def line(m,a,b,z,w=.1):
    x,y=a;u,v=b
    box(m,(x+u)/2,(y+v)/2,z,hypot(u-x,v-y)+.03,w,.016,0,atan2(v-y,u-x))
def outline(x,y,w,d,z):
    for s in [-1,1]:
        line(silk,(x-w/2,y+s*d/2),(x+w/2,y+s*d/2),z,.075)
        line(silk,(x+s*w/2,y-d/2),(x+s*w/2,y+d/2),z,.075)
def board(z,length):
    for m,a,b in [(edge,.1,1.5),(mask,0,.1),(mask,1.5,1.6)]:
        p.rings(m,[[(s*12.7+.8*cos(i*pi/12),t*(length/2-.8)+.8*sin(i*pi/12),z-h)
                     for s,t,start in [(1,1,0),(-1,1,6),(-1,-1,12),(1,-1,18)]
                     for i in range(start,start+7)] for h in [b,a]],smooth=False)
    for s in [-1,1]:
        for i in range(8):
            y=(3.5-i)*2.54
            yy=y*.64+.51*s
            for h in [z+.015,z-1.615]:
                pts=[(s*11.42,y),(s*9.9,y),(s*8.45,yy),(s*(6-i*.35),yy),(s*2,yy-1)]
                for a,b in zip(pts,pts[1:]):line(trace,a,b,h,.19)
                ring(edge,s*8.45,yy,h,.25,.14,.025,n=12)
                cyl(hole,s*8.45,yy,h,.14,.033,n=12)
def chip(x,y,z,w,h,n,name):
    box(package,x,y,z+.57,w,h,1,.13)
    for s in [-1,1]:
        for i in range(n):
            t=y+(i-(n-1)/2)*h/n
            box(silver,x+s*(w/2+.28),t,z+.17,.98,.32,.25,.04)
            box(tin,x+s*w/2,t,z+.35,.34,.32,.48,.04)
    cyl(absblack,x-w*.35,y+h*.35,z+1.08,.2,.02)
    label(name,x,y,z+1.09,.48,mark,pi/2)
def smd(x,y,z,m=package,a=0):
    box(tin,x,y,z+.2,1.78,.82,.34,.055,a)
    box(m,x,y,z+.26,1.04,.81,.44,.045,a)
    if m==package:label('102',x,y,z+.49,.28,mark,a)
def camera():
    z=10.6;board(z,40.5)
    for s in [-1,1]:
        x=s*11.43
        for i in range(8):
            y=(3.5-i)*2.54
            box(absblack,x,y,7.73,2.54,2.54,2.54,.23)
            box(silver,x,y,5.89,.64,.64,11.78,.07)
            # Silk on the bottom beside the pin shoulders.
            names=['5V','GND','IO12','IO13','IO15','IO14','IO2','IO4'] if s<0 else ['3V3','IO16','IO0','GND','VCC','U0R','U0T','GND']
            label(names[i],0,0,0,.59,silk,wrap=lambda u,v:(s*9.7-u,y+v,8.946))
            ring(edge,x,y,z+.04,.96,.52,.06)
            lathe(tin,(x,y,z),[(0,.85),(.08,.83),(.22,.68),(.48,.54),(.77,.44),(.93,.38)],20)
    # Spring steel microSD shell with an open mouth, side latches and embossed tongues.
    box(absblack,0,12.45,z+.26,14.4,14.9,.48,.19)
    for i in range(8):box(contact,(i-3.5)*1.1,9.6,z+.65,.51,5,.25,.08)
    for s in [-1,1]:
        box(can,s*7.07,12.7,z+1.12,.34,14.2,1.95,.08)
        for y in [6,10,17.9]:
            box(tin,s*7.44,y,z+.31,.78,1.72,.5,.12)
        box(steel,s*6.75,6.2,z+1.9,1.1,1.5,.62,.11)
    # Stamped lid with actual relief cuts, a recessed lip and retaining tabs.
    box(can,0,12.17,z+2.15,14.45,13.14,.26,.095)
    box(can,0,19.32,z+2.15,10.88,1.2,.26,.065)
    for s in [-1,1]:
        box(can,6.98*s,19.32,z+2.15,.49,1.2,.26,.053)
        box(steel,6.12*s,18.83,z+1.91,1.11,1.42,.28,.06)
        for y in [7.5,16.7]:
            box(hole,s*6.66,y,z+2.3,.87,1.58,.045)
            box(steel,s*6.82,y,z+2.38,.62,1.13,.14,.05)
        outline(8.62*s,10.02,1.63,4.76,z+.047)
        for j in range(7):
            x=s*(8.03+.2*j)
            line(trace,(x,12.66),(x,15.72+j*.22),z+.028,.085)
            line(trace,(x,15.72+j*.22),(x+2.14*s,17.86+j*.22),z+.028,.085)
    for x,y in [(-3.8,11.55),(3.6,11.55),(4.6,17.7)]:
        for s in [-1,1]:box(hole,x+s*.68,y,z+2.29,.19,3.36,.02)
        box(hole,x,y-1.68,z+2.29,1.54,.23,.02)
        box(steel,x,y-.3,z+2.31,1.13,2.65,.08,.035)
    for i in range(8):box(tin,(i-3.5)*1.1,5.05,z+.21,.51,1.4,.28,.04)
    for x in [-8.6,8.6]:
        for i,y in enumerate([5,2.65,.3,-2,-4.3,8.8,11.2]):
            smd(x,y,z,ceramic if i%3 else package,pi/2)
    for s in [-1,1]:
        for j in range(8):
            x=s*(.35+j*.49)
            line(trace,(x,-2.7),(x,-2.27+j*.18),z+.02,.12)
            line(trace,(x,-2.27+j*.18),(x+s*1.39,-.88+j*.18),z+.02,.12)
        outline(8.6*s,.32,1.7,11.8,z+.048)
    for x,y,a,b in [(-4.7,1.32,4,4.99),(2.14,1.9,8.9,3.05),(0,-6.24,17.42,7.29),(10.34,-14,4.08,4.08)]:
        outline(x,y,a,b,z+.047)
    for i in range(4):
        label(['C5','C4','R8','R9'][i],-1.19+i*2.23,-.02,z+.07,.53)
    chip(-4.7,1.3,z,2.1,4.3,5,'74LVC')
    for i in range(4):
        for j in range(2):smd(-1.16+i*2.23,2.65-1.57*j,z,ceramic if (i+j)%2 else package)
    # 24-way camera FFC, opposed rows of gull-wing tails.
    for i in range(24):
        x=(i-11.5)*.5
        box(tin,x,-6.22,z+.2,.25,6.63,.32,.05)
        box(contact,x,-7.82,z+1.21,.23,1.2,.23)
    box(white,0,-6.2,z+.87,16.4,4.35,1.65,.16)
    box(hole,0,-8.32,z+.97,12.7,.24,.48)
    box(package,0,-5.03,z+1.93,15.72,1.75,.62,.1)
    for s in [-1,1]:box(silver,8*s,-6.3,z+.34,1.11,5.4,.61,.11)
    for i in range(24):
        x=(i-11.5)*.5
        box(tin,x,-3.66,z+.62,.21,.69,.59,.06)
        box(package,x,-8.4,z+1.41,.24,.3,.26,.05)
    for s in [-1,1]:
        box(white,7.69*s,-5.2,z+1.8,.67,2.05,.66,.11)
        smd(-8.55,-10.11+1.37*s,z,ceramic)
    label('1',-6.59,-9.23,z+.05,.64)
    label('24',6.77,-9.23,z+.05,.64)
    box(white,10.34,-14,z+.53,3.55,3.55,1.03,.3)
    cyl(flash,10.34,-14,z+1.07,1.39,.11,b=.035)
    for name,x,y,size in [('ESP32-CAM',0,-17.82,2.04),('J1  CAMERA',0,-10.67,.73),('LED',10.32,-11.45,.67),('TF',-8.6,16,.8),('U2',-4.65,-1.98,.57),('C9',4.68,-.4,.49)]:
        label(name,x,y,z+.044,size)
    for i,y in enumerate([-9,-6.4,-3.8,-1.2,1.4,4,6.6,9.2]):
        for s in [-1,1]:label(('R' if s<0 else 'C')+str(i+1),12.76*s,y,z+.044,.41,silk,pi/2)
    # Radio shield, antenna, regulator and reset on reverse.
    box(mask,0,-4,8.57,17.8,28,.82,.12)
    box(can,0,-.48,7.14,16.6,18.3,2,.35)
    for text,y,size in [('ESP32-S',3,1.99),('WiFi    BT',-.15,1.01),('2.4 GHz     802.11 b/g/n',-3.23,.69),('ANT',-6.1,.57)]:
        label(text,0,0,0,size,package,wrap=lambda u,v:(-u,y+v,6.125))
    for i in range(12):
        for s in [-1,1]:box(tin,s*8.9,7.9-i*1.45,8.38,.83,.78,.48,.13)
    for i in range(6):
        x=-7+i*2.68
        box(edge,x,-14,8.13,.45,5,.05)
        if i<5:box(edge,x+1.34,-14+(-1)**i*2.28,8.13,2.68,.45,.05)
    box(package,-4,14.25,8.15,6.5,4,1.62,.19)
    box(steel,-4,16.9,8.63,4,.97,.62)
    for i in range(3):box(tin,-6+i*2,11.25,8.54,.83,2.2,.73,.1)
    box(silver,6.6,15.45,8.05,4.4,3.55,1.76,.22)
    cyl(absblack,6.6,15.45,6.91,1.19,.6)
def mb():
    z=1.6;board(z,40.5)
    for s in [-1,1]:
        x=s*11.43
        for i in range(8):
            y=(3.5-i)*2.54
            # Four real walls around the open female socket.
            for j in [-1,1]:
                box(absblack,x+j*1.015,y,5.1,.51,2.53,7,.07)
                box(absblack,x,y+j*1.015,5.1,1.55,.51,7,.055)
                box(steel,x+j*.55,y,4.93,.11,1.15,5.3)
            box(hole,x,y,z+.14,1.49,1.48,.26)
            cyl(tin,x,y,-.11,.78,.28,b=.08)
    for x,y,w,h in [(0,-8.2,6.46,9.48),(0,-18,8.72,6.5),(-4.24,2,3.94,4.47),(4.24,2,3.94,4.47),(-5.95,-8,2.24,7.23),(5.95,-8,2.24,7.23)]:
        outline(x,y,w,h,z+.05)
    for text,x,y in [('U1',0,-2.79),('Q1',-4.24,4.97),('Q2',4.24,4.97),('C1',-1.21,7.59),('C2',1.26,7.59),('USB',0,-13.64)]:
        label(text,x,y,z+.064,.61)
    for i in range(4):
        for s in [-1,1]:
            label(('R' if i%2 else 'C')+str(3+i),s*7.78,-10.77+i*1.82,z+.07,.54)
            line(trace,(s*(.44+i*.36),-14.98),(s*(.44+i*.36),-10.53),z+.018,.14)
    chip(0,-8.2,z,4.3,8.7,8,'CH340G')
    for i in range(2):
        chip(-4.24+i*8.48,2,z,1.81,3.51,3,'J3Y')
        for j in range(4):smd((-1 if i==0 else 1)*5.96,-10.77+j*1.82,z,package if j%2 else ceramic)
        smd(-1.23+2.46*i,6.51,z,ceramic)
    label('ESP32-CAM-MB',0,12.8,z+.046,1.52)
    label('V1.0',0,10.6,z+.046,.8)
    for x,name,text in [(-10,'Boot','IO0'),(10,'Reset','RST')]:
        y=-15.6
        box(absblack,x,y,z+.67,4.1,3.66,1.32,.21)
        box(silver,x,y,z+1.38,3.9,3.55,.33,.1)
        for s in [-1,1]:
            for t in [-1,1]:box(tin,x+s*2.04,y+t*1.18,z+.24,1.01,.72,.42,.08)
        outline(x,y,5.32,4.02,z+.05)
        p.part=name
        cyl(package,x,y,z+1.79,1.17,.58,b=.08)
        cyl(contact,x,y,z+2.1,.91,.09,b=.04)
        p.part=''
        label(text,x,-18.8,z+.048,1.03)
    for h in [.19,2.83]:box(can,0,-18.08,z+h,7.56,6,.35,.12)
    for s in [-1,1]:
        box(steel,s*3.64,-18.08,z+1.48,.34,6,2.65,.13)
        for j in [-1,1]:box(hole,s*2,-18.13+j*1.45,z+3.02,1.21,.66,.04)
    box(hole,0,-15.36,z+1.42,7.1,.55,2.31)
    box(package,0,-17.93,z+1.18,5.53,5,.55,.11)
    for i in range(5):
        box(contact,(i-2)*.68,-18.3,z+1.48,.29,3.45,.08)
        box(tin,(i-2)*.68,-14.34,z+.29,.39,1.56,.54)
def lens():
    box(flex,0,-.54,.13,8.35,13.64,.23,.07)
    p.rings(flex,[[(-6.19,-9.61,h),(6.19,-9.61,h),(4.17,-7.32,h),(-4.17,-7.32,h)] for h in [.014,.246]],smooth=False)
    p.part='Fold'
    # Ribbon curls back into the lower FPC slot when the camera is mounted.
    path=[(-9.55-.797*sin(i*pi/20),-.667+.797*cos(i*pi/20)) for i in range(21)]+[(-7.96,-1.464)]
    for (y,z),(v,w) in zip(path,path[1:]):
        a=atan2(w-z,v-y)
        p.rings(flex,[[ (x,j-t*sin(a),k+t*cos(a)) for x,t in [(-6.19,.099),(6.19,.099),(6.19,-.099),(-6.19,-.099)]] for j,k in [(y,z),(v,w)]],smooth=False)
    p.part='Loose'
    box(flex,0,-11.4,.13,12.38,3.67,.23,.044)
    box(package,0,-11.2,.31,12.38,3.37,.3,.07)
    for i in range(24):
        x=(i-11.5)*.5
        box(contact,x,-12.38,.1,.29,1.85,.15)
    p.part=''
    for i in range(24):
        x=(i-11.5)*.5
        line(copper,(x,-9.5),(x*.61,-7.4),.261,.094)
        line(copper,(x*.61,-7.4),(x*.61,2),.261,.094)
    label('OV2640',0,-4.65,.29,.93)
    label('FPC-24',0,-6.13,.29,.68)
    box(absblack,0,5.5,1.61,9.1,9.1,2.85,.28)
    box(package,0,5.5,3.03,8.68,8.68,.41,.18)
    lathe(absblack,(0,5.5,3.14),[(0,4.3),(.53,4.3),(.68,4.07),(2.4,4.07),(2.55,3.87),(2.93,3.87)],64)
    for i in range(5):ring(package,0,5.5,3.97+i*.27,4.15,3.99,.125)
    ring(hole,0,5.5,6.15,3.94,1.99,.52)
    ring(package,0,5.5,6.45,3.7,1.97,.18)
    ring(steel,0,5.5,6.24,1.94,1.72,.12)
    lathe(glass,(0,5.5,6.17),[(0,1.72),(.14,1.56),(.22,1.1),(.25,.44)],56)
    for i in range(24):
        a=i*pi/12
        box(package,4.06*cos(a),5.5+4.06*sin(a),4.78,.19,.4,1.37,.06,a)
    cyl(hole,0,5.5,6.445,1.23,.035)
    cyl(glass,0,5.5,6.478,1.16,.04)
    cyl(glint,.18,5.62,6.512,.77,.036)
    cyl(glass,.25,5.7,6.539,.53,.024)
    cyl(silk,-.28,5.83,6.58,.124,.03)
    cyl(silk,-.62,6.28,6.44,.21,.025)
if __name__=='__main__':
    view,floor=p.studio(540,8)
    for name,key,build in [('esp32-cam','espCam',camera),('esp32-cam-mb','camMb',mb),('ov2640','ovLens',lens)]:
        build()
        objs=p.commit()
        for m,k in [(mask,.16),(can,.19),(package,.095),(absblack,.09),(flex,.12),(silver,.14)]:
            if any(o.data.materials[0]==m for o in objs):finish(objs,m,k,5,2 if m==can else 1)
        p.export(name,objs)
        for o in objs:o.hide_render=o.name.startswith('Fold')
        path=p.out/(name+'.png')
        p.render(objs,view,floor,(.75,-.83,1.12),.95,path)
        shutil.copyfile(path,p.root.parent/'public'/'parts'/(key+'.png'))
