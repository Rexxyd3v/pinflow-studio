"""Two ESP32 WROOM carriers, dimensions in mm. Run with py -3.11 scripts/esp_boards.py."""
import json
from math import pi, atan2, hypot, sin, cos
from power_parts import (p, bpy, mat, box, cyl, lathe, ring, label, wire, finish,
                         steel, silk, gold, silver, rubber, absblack, ceramic)

spec = (p.root.parent/'src/boards/esp/espPins.ts').read_text(encoding='utf-8')
boards = json.loads(spec.split('espBoards = ')[1].split(' as const')[0])
mask=mat('Graphite solder resist','0B0C10',.07,.69)
track=mat('Buried copper','29292D',.11,.54)
shield=mat('Nickel silver','807C79',.59,.53)
gunmetal=mat('Smoked nickel lid','25211F',.51,.54)
print_tan=mat('Lid etch','DFC7A6',.19,.65)
print_grey=mat('Module lettering','D6CDBE',.17,.6)
edge=mat('Laminate','685E3C',.16,.62)
tin=mat('Silver plated header pins','C9CFD5',.72,.33)
resin=mat('Solder fillet','969799',.77,.28)
etch=mat('Laser etched','675F54',.26,.58)
ink=mat('Epoxy print','999796',.04,.59)
dark=mat('Package','26252A',.06,.62)
amber=mat('Tantalum','E9A034',.05,.45)
red=mat('Power lamp','AE2115')
blue=mat('IO2 lamp','164EA6')
z=10.6

def line(m,points,h,w=.12):
    for (a,b),(x,y) in zip(points,points[1:]):
        box(m,(a+x)/2,(b+y)/2,h,hypot(a-x,b-y)+.025,w,.018,a=atan2(y-b,x-a))

def outline(x,y,w,d):
    line(silk,[(x-w/2,y-d/2),(x+w/2,y-d/2),(x+w/2,y+d/2),(x-w/2,y+d/2),(x-w/2,y-d/2)],z+.024,.085)

def smd(x,y,m,rot=False):
    outline(x,y,1.13 if rot else 2.13,2.13 if rot else 1.13)
    box(silver,x,y,z+.22,1.78,.77,.4,.07,pi/2 if rot else 0)
    box(m,x,y,z+.28,1.02,.79,.48,.05,pi/2 if rot else 0)
    if m==dark:label('102',x,y,z+.529,.27,ink,pi/2 if rot else 0)

def headers(s,custom=None):
    for side,row in zip([-1,1],[s['left'],s['right']]):
        x=side*s['span']*1.27
        for i,name in enumerate(row):
            y=((len(row)-1)/2-i)*2.54
            box(absblack,x,y,7.73,2.54,2.54,2.54,.27)
            box(tin,x,y,4.67,.64,.64,8.8,.034)
            box(tin,x,y,10.39,.62,.62,2.78,.048)
            p.rings(tin,[[(x+a*r,y+b*r,h) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]]
                          for r,h in [(.15,0),(.32,.32)]],smooth=False)
            if name in ('VIN','5V','3V3'):
                box(tin,x,y,z+.02,1.82,1.82,.04)
            else:cyl(tin,x,y,z+.02,.91,.04,n=20)
            lathe(resin,(x,y,z),[(.04,.86),(.12,.87),(.21,.79),(.38,.58),(.65,.42),(.85,.38)],18)
            if custom:
                custom(side,i,name,x,y)
                continue
            title='GND' if name.startswith('GND') else name
            if len(row)==15:
                label(title,x-side*1.95,y,z+.046,.876 if len(title)==3 else .97,silk,pi/2)
            else:
                label(title,0,0,0,.72,silk,-pi/2,lambda a,b:(x-side*1.87-a,y+b,8.975))
            line(track,[(x,y),(x-2.35*side,y),(x-side*3.5,y-.87),(.4*side,y-.87)],z+.009,.16)

def radio(top,node):
    c=top-16.03
    # Carrier, folded RF can and half-hole pads along the radio module.
    box(absblack,0,top-12.71,z+.78,18,25.42,1,.14)
    for side in [-1,1]:
        for i in range(14):
            y=top-7.42-1.27*i
            x=side*8.95
            box(gold,x,y,z+.26,1.34,.83,.43,.055)
            box(resin,x+side*.04,y,z+.61,.89,.65,.84,.12)
            box(gold,x-side*.18,y,z+1.31,.51,.78,.072)
            cyl(etch,x,y,z+1.36,.198,.024,n=10)
        for i in range(5):
            x=side*(.635+i*1.27)
            box(gold,x,top-25.36,z+.29,.84,1.4,.5,.04)
            box(resin,x,top-25.37,z+.64,.67,.81,.82,.1)
            box(gold,x,top-25.14,z+1.3,.82,.48,.065)
    pts=[(-7.86,top-6.31),(-7.86,top-1)]
    for i in range(6):
        x=-7.86+2.58*i
        pts.extend([(x+1.24,top-1),(x+1.24,top-4.24),(x+2.58,top-4.24),(x+2.58,top-1)])
    line(track,pts,z+1.31,.46)
    line(etch,[(-8.74,top-6),(-8.74,top-.16),(8.74,top-.16),(8.74,top-6)],z+1.31,.13)
    for x in [-7.9,4.35,6.49]:cyl(gold,x,top-5.87,z+1.32,.2,.05,n=12)
    label('F' if node else 'K',-.34,top-5.93,z+1.35,.55,silk)
    can=shield if node else gunmetal
    plate=steel if node else gold
    box(plate,0,c,z+1.48,16.96,18.52,.33,.12)
    box(can,0,c,z+2.5,16.63,18.29,2.28,.32)
    for side in [-1,1]:
        box(plate,side*8.245,c,z+3.46,.155,17.96,.12,.05)
        box(plate,0,c+side*9.02,z+3.48,16.3,.153,.124,.05)
        for i in [-1,0,1]:
            box(plate,side*8.29,c+i*5.7,z+2.18,.19,1.62,.78,.07)
    h=z+3.66
    def arc(x,y,r,a,b,m,w):
        line(m,[(x+r*cos(a+(b-a)*i/24),c+y+r*sin(a+(b-a)*i/24)) for i in range(25)],h,w)
    def ce(x,y,m):
        arc(x,y,.86,1.42,4.86,m,.35)
        arc(x+1.54,y,.86,1.42,4.86,m,.35)
        line(m,[(x+.66,c+y),(x+1.52,c+y)],h,.32)
    def wifi(x,y,m):
        for i in [-1,1]:
            cyl(m,x+i*1.1,c+y,h,.95,.035,n=32)
        box(m,x,c+y,h,2.21,1.9,.036)
        label('Wi Fi',x,c+y,h+.035,.96,can)
    if node:
        wifi(-4.94,3.48,print_grey)
        label('ESP-WROOM-32',2.02,c+3.37,h,.94,print_grey)
        ce(.54,.37,print_grey)
        for i in range(3):arc(4.73,-.58,.65+.4*i,1.14,2.95,print_grey,.18)
        arc(4.98,.39,1.48,0,2*pi,print_grey,.12)
        arc(-4.9,-2.18,1.36,0,2*pi,print_grey,.14)
        label('R',-4.9,c-2.18,h,1.22,print_grey)
        label('211-161007',1.42,c-2.21,h,.92,print_grey)
        label('FCC ID: 2AC7Z-ESPWROOM32',0,c-4.79,h,.72,print_grey)
    else:
        label('ESP-32',0,c+3.73,h,2.22,print_tan)
        wifi(-4.42,.05,print_tan)
        arc(-.71,.05,1.07,0,2*pi,print_tan,.16)
        line(print_tan,[(-1.13,c+.52),(-.32,c-.34),(-.74,c-.73),(-.74,c+.81),(-.32,c+.42),(-1.13,c-.45)],h,.117)
        label('FCC',2.49,c+.03,h,1.55,print_tan)
        ce(5.28,.03,print_tan)
        label('WiFi+BT SoC Inside',0,c-2.68,h,1.13,print_tan)
        label('ISM2.4G 802.11/b/g/n',0,c-4.76,h,1.11,print_tan)
    cyl(rubber,-6.18,c-6.74,h,.53,.04,n=24)
    ring(plate,-6.18,c-6.74,h+.03,.65,.5,.05,n=24)

def usb(y,contacts=gold):
    # Hollow Micro-B shield with folded bottom edges and inset contact tongue.
    t=z+1.55
    box(steel,0,y,t+1.34,7.5,5.7,.26,.09)
    box(steel,0,y,t-1.34,5.94,5.7,.26,.08)
    for side in [-1,1]:
        box(steel,side*3.66,y,t+.37,.22,5.7,1.92,.07)
        wire(steel,[(side*3.66,y-2.84,t-.54),(side*2.92,y-2.84,t-1.34)],.13)
        p.rings(steel,[[(side*3.66,y+dy,t-.5),(side*2.92,y+dy,t-1.34),(side*2.74,y+dy,t-1.25),(side*3.5,y+dy,t-.39)] for dy in [-side*2.8,side*2.8]],smooth=False)
        box(silver,side*3.82,y+.65,z+.23,.85,2.85,.4,.08)
        box(rubber,side*1.38,y-.63,t+1.48,.78,1.48,.04)
    box(absblack,0,y+1.76,t,6.88,1.92,2.4,.15)
    box(rubber,0,y-.65,t+.23,5.67,3.55,.68,.12)
    for i in range(-2,3):
        box(contacts,i*.65,y-.85,t-.12,.28,3.06,.11)
        box(silver,i*.65,y+3.17,z+.19,.34,.96,.29,.05)

def electronics(node,bottom):
    usb(bottom+1.09 if node else bottom+1.96)
    for side in [-1,1]:
        x=(7.47 if node else 8.19)*side
        y=bottom+(2.56 if node else 3.03)
        box(rubber,x,y,z+.64,3.26,4.24,1.25,.26)
        for dx in [-1.6,1.6]:
            for dy in [-1.48,1.48]:
                box(silver,x+dx,y+dy,z+.23,.84,.8,.42,.1)
        box(steel,x,y,z+1.34,3.13,3.85,.27,.17)
        for dx in [-1.11,1.11]:
            for dy in [-1.53,1.53]:cyl(dark,x+dx,y+dy,z+1.493,.175,.06,n=12)
        ring(etch,x,y,z+1.49,1.25,.989,.08,n=24)
        p.part='Reset' if side<0 else 'Boot'
        cyl(dark,x,y,z+1.79,1.04,.8,b=.14,n=28)
        p.part='Body'
        label('EN' if side<0 else ('IO0' if node else 'BOOT'),x if node else x-2.56*side,y+3.08 if node else y,z+.05,.78,silk,0 if node else pi/2)
    x,y=(.08,-14.82) if node else (5.71,-13.72)
    box(dark,x,y,z+.58,5,5,1,.13)
    if not node:label('U2',1.98,y+.97,z+.037,.93)
    for j in range(-3,4):
        for side in [-1,1]:
            box(silver,x+side*2.58,y+j*.65,z+.16,.58,.33,.29,.035)
            box(silver,x+j*.65,y+side*2.58,z+.16,.33,.58,.29,.035)
    for j,t in enumerate(['SILABS','CP2102','F01A7']):
        label(t,x,y+.92-j*.94,z+1.1,.58,ink)
    cyl(ink,x-1.91,y+1.88,z+1.1,.22,.03,n=16)
    x,y=(4.4,-6.74) if node else (-4.91,-13.87)
    box(steel,x+ (2.32 if node else -2.32),y,z+.22,2.47,6.35,.38,.09)
    box(dark,x,y,z+.95,3.63,6.52,1.76,.15)
    for dy in [-2.29,0,2.29]:
        box(silver,x+(-2.67 if node else 2.67),y+dy,z+.36,2.13,.82,.65,.09)
    label('AMS1117',x-.4,y,z+1.86,.71,ink,pi/2)
    label('3.3',x+.67,y,z+1.86,.66,ink,pi/2)
    x,y=(-1.79,-6.07) if node else (-6.61,-8.12)
    outline(x,y,2.87 if node else 5.25,4.5 if node else 2.95)
    box(silver,x,y,z+.36,2.46 if node else 4.82,4.22 if node else 2.42,.6,.1)
    box(amber,x,y,z+.92,2.42 if node else 3.76,3.22 if node else 2.08,1.63,.24)
    if node:
        box(etch,x,y+1.2,z+1.747,2.27,.38,.025)
        label('106',x,y+.29,z+1.77,.69,etch)
        label('16V',x,y-.54,z+1.77,.65,etch)
        smd(-5.76,-6.93,ceramic,True)
        smd(-3.98,-8.91,dark)
        smd(-4.53,-6.18,dark,True)
        smd(-6.63,-11.19,red,True)
        smd(-4.78,-11.19,ceramic,True)
        smd(6.95,-11.39,blue)
        for x in [-6.16,4.6]:
            for i in range(3):smd(x,-13.56-i*1.65,ceramic if i%2 else dark)
        for x in [-4.55,-2.06,2.12]:smd(x,-3.47,dark)
        for x in [-8.81,7.66]:
            for i in range(2):smd(x,-14.36-i*2.51,dark,True)
        for x in [-4.66,4.66]: smd(x,-19.7,ceramic,True)
        label('VCC',-8.26,-9.13,z+.05,.71,silk,pi/2)
        label('IO2',7.94,-12.68,z+.05,.64)
    else:
        for x in [-4.34,-2.89,-1.44,0,1.44,2.89,4.34]:smd(x,-4.16,dark,True)
        for x in [-7.39,7.39]:
            smd(x,-3.06,red if x<0 else blue)
            smd(x,-5.06,ceramic)
        for x in [-2.2,8.62]:smd(x,-8.13,dark,True)
        smd(3.31,-8.11,ceramic,True)
        for i in [-3,-2,-1,0,2,3]:smd(i*2.46,-18.28,dark)
        label('5',-7.51,-16.76,z+.05,1.02)
        for x in [-8.29,8.29]:smd(x,-20.25,dark)
        smd(-10.42,-20.25,dark,True)
        label('C8',-11.69,-20.25,z+.03,.72,silk,pi/2)
        # Pair of small transistors above the USB interface IC.
        for x in [1.12,5.53]:
            box(absblack,x,-8.13,z+.63,2.34,2.74,1.18,.12)
            for y in [-7.38,-8.88]:
                box(silver,x-1.19,y,z+.31,.82,.61,.51,.08)
            box(silver,x+1.22,-8.13,z+.31,.83,.66,.51,.08)
    for side in [-1,1]:
        for i in range(5):
            x=side*(9.23-i*.48)
            line(track,[(x,-1),(x,-7.8),(x-side*3,-10.8),(x-side*3,-17)],z+.012)
            ring(gold,x,-9-i*1.76,z+.047,.21,.129,.04,n=10)
            cyl(rubber,x,-9-i*1.76,z+.04,.127,.06,n=10)

def back(node):
    def text(t,y,h,m):
        label(t,0,0,0,h,m,wrap=lambda u,v:(-u,y+v,8.91))
    if node:
        box(silk,0,0,8.97,16.88,47.94,.055)
        for i in range(-2,3):
            for j in range(3):cyl(ink,i*.91,-15-j*.82,8.931,.129,.024,n=10)
        for x in [-2.42,2.42]:
            cyl(etch,x,-18.84,8.921,.55,.06,n=18)
            ring(silver,x,-18.84,8.882,.69,.54,.043,n=18)
        for x in [-5.83,5.83]:
            for y in [6.34,17.8]:cyl(absblack,x,y,8.92,1.61,.06)
        box(absblack,0,12.07,8.92,14.88,11.49,.06)
        box(absblack,0,12.07,8.92,11.68,14.68,.06)
        for x,y,r in [(0,13,4.38),(-3,11.8,2.53),(3,11.8,2.53),(0,10.6,3.38)]:
            cyl(silk,x,y,8.87,r,.06)
        label('N',0,0,0,2.31,absblack,wrap=lambda u,v:(-u,12+v,8.816))
        for i in [-1,0,1]:
            for side in [-1,1]:
                box(absblack,i*1.1,12+side*2.5,8.82,.49,1.29,.04)
                box(absblack,side*2.5,12+i*1.1,8.82,1.29,.49,.04)
        label('NODE',0,0,0,1.88,absblack,wrap=lambda u,v:(3.55-u,2.1+v,8.91))
        box(absblack,-3.83,2.1,8.925,7.11,2.61,.024)
        label('MCU',0,0,0,1.92,silk,wrap=lambda u,v:(-3.83-u,2.1+v,8.85))
        text('ESP-32S',-5.51,1.86,dark)
        text('V1.1      101010',-9.39,1.17,dark)
        for y in [-7.45,-10.94]:box(dark,0,y,8.924,12.53,.1,.02)
    else:
        text('ESP32  DEVKITV1',-6.8,1.46,silk)
        for i in range(9):
            d=i*.51
            line(track,[(-12.7,14-d),(-8,14-d),(2,-1-d),(5,-4-d),(12.7,-4-d)],8.982,.126)
            line(track,[(12.7,-11-d),(6,-11-d),(2,-15-d),(-6,-15-d)],8.982,.12)
    for x in [-3,3]:
        for y in [-20,-22.59]:cyl(steel,x,y,8.916,.63,.09,n=16)

def build(s,node):
    p.part='Body'
    w,d=s['width'],s['length']
    def border(h,offset=0):
        r=.24 if node else 2.18
        return [(i*(w/2-r)+(r+offset)*cos(t),j*(d/2-r)+(r+offset)*sin(t),h)
                for k,(i,j) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)])
                for t in [(k+n/10)*pi/2 for n in range(11)]]
    p.rings(mask,[border(9,-.06),border(9.08),border(10.52),border(10.6,-.06)],smooth=False)
    p.rings(edge,[border(9.27,.01),border(10.32,.01)],caps=False,smooth=False)
    plate,laminate=p.commit()
    if not node:
        bpy.context.view_layer.objects.active=plate
        for x in [-11.64,11.64]:
            for y in [-23.37,23.37]:cyl(mask,x,y,9.8,1.46,4,n=32)
        cutter=p.commit()[0]
        mod=plate.modifiers.new('Plated mounting holes','BOOLEAN')
        mod.operation='DIFFERENCE'
        mod.object=cutter
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(cutter,do_unlink=True)
        for x in [-11.64,11.64]:
            for y in [-23.37,23.37]:
                for h in [9,z]:ring(steel,x,y,h,1.65,1.465,.06,n=32)
    headers(s)
    radio(d/2-.25,node)
    electronics(node,-d/2)
    back(node)
    objs=[plate,laminate,*p.commit()]
    for m,amount in [(tin,.065),(mask,.19),(gunmetal,.31),(shield,.26),(steel,.19),(dark,.13),(absblack,.12)]:
        if any(o.data.materials[0]==m for o in objs):finish(objs,m,amount,5,2 if m in (gunmetal,shield) else 1)
    return objs

if __name__=='__main__':
    camera,floor=p.studio(540,8)
    for key,name in [('espDev','esp32-devkit-v1'),('nodeMcu','nodemcu-32s')]:
        objs=build(boards[key],key=='nodeMcu')
        p.export(name,objs)
        p.render(objs,camera,floor,(.72,-.6,1.48),.95,p.out/(name+'.png'))
