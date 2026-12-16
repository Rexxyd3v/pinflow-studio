"""Classic Nano and Amica NodeMCU v2, authored in mm from component-side
photographs. Run py -3.11 scripts/compact_boards.py with the ESP board tools.
Pin sources and measurements are in docs/compact-boards.md.
"""
from esp_boards import (p,bpy,mat,box,cyl,ring,wire,finish,steel,silk,gold,silver,rubber,absblack,
    ceramic,mask,track,shield,edge,tin,resin,etch,ink,dark,amber,blue,z,line,smd,outline,
    headers,usb,label,boards,spec,json,pi,cos,sin)

nano=json.loads(spec.split('nanoBoard = ')[1].split(' as const')[0])
teal=mat('Emerald solder mask','00584D',.08,.56)
green=mat('Route relief','387D6A',.12,.5)
groove=mat('Route isolation','012420',.12,.64)
brass=mat('Exposed copper','D9AD71',.48,.4)
nickel=mat('Folded nickel','BFBBB9',.61,.39)
ivory=mat('Plunger','F5E9D0',0,.5)
ceram=mat('Chip carrier','FCF3D8',0,.49)
leds={k:mat(k+' lamp',c,.01,.3) for k,c in [('Power','AAD46C'),('D13','F1C45B'),('RX','EBC580'),('TX','EBC580'),('D0','377ACA')]}

def pcb(s,n):
    w,d=s['width'],s['length']
    r=.51 if n else 2.18
    m=teal if n else mask
    def rim(h,e=0):
        return [(a*(w/2-r)+(r+e)*cos(t),b*(d/2-r)+(r+e)*sin(t),h)
            for i,(a,b) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)])
            for t in [(i+j/8)*pi/2 for j in range(9)]]
    p.rings(m,[rim(9,-.05),rim(9.06),rim(z-.06),rim(z,-.05)],smooth=False)
    p.rings(edge,[rim(9.26,.01),rim(10.36,.01)],caps=False,smooth=False)
    board,lam=p.commit()
    xy=[(i*(7.62 if n else 10.414),j*(20.32 if n else 21.844)) for i in (-1,1) for j in (-1,1)]
    rad=.82 if n else 1.46
    for x,y in xy:cyl(m,x,y,9.8,rad,4,n=32)
    tool=p.commit()[0]
    bpy.context.view_layer.objects.active=board
    mod=board.modifiers.new('Mounting bores','BOOLEAN')
    mod.object=tool
    mod.operation='DIFFERENCE'
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(tool,do_unlink=True)
    for x,y in xy:
        for h in [9,z]:ring(brass if n else steel,x,y,h,rad+.19 if n else rad+.08,rad+.002,.052,n=32)
        if n:ring(brass,x,y,9.8,rad+.008,rad-.045,1.6,n=32)
    def legend(side,i,name,x,y):
        t='GND' if name.startswith('GND') else 'RST' if name.startswith('RST') else '3V3' if name.startswith('3V3') else 'RSV' if name.startswith('RSV') else 'REF' if name=='AREF' else name
        if n and t=='GND':
            box(silk,x-side*.89,y,z+.021,2.92,2.32,.036)
        if n and name in ('TX1','RX0'):
            line(silk,[(x+1.18,y),(x+2.19,y)],z+.053,.15)
            v=1 if i else -1
            line(silk,[(x+1.68,y-.39),(x+1.68+v*.4,y),(x+1.68,y+.39)],z+.054,.15)
        label(t,x-side*(2.93 if n and i<2 and side<0 else 1.68),y,z+.069,
              .78 if len(t)>2 else .88,groove if n and t=='GND' else silk,pi/2 if n or side<0 else -pi/2)
        if not n:
            line(track,[(x,y),(x-side*2.1,y),(x-side*3.45,y-.95),(x-side*5,y-.95)],z+.011,.14)
    headers(s,legend)
    return [board,lam]

def plunger(x,y,name,cream=False):
    box(rubber,x,y,z+.62,3.7,2.96,1.15,.24)
    for dx in [-1.31,1.31]:
        for dy in [-1.53,1.53]:box(silver,x+dx,y+dy,z+.23,.71,.95,.41,.08)
    box(nickel,x,y,z+1.26,3.62,2.94,.24,.12)
    for dx in [-1.42,1.42]:
        for dy in [-1.13,1.13]:cyl(dark,x+dx,y+dy,z+1.4,.154,.11,n=12)
    ring(steel,x,y,z+1.41,1.15,.92,.1,n=26)
    p.part=name
    cyl(ivory if cream else dark,x,y,z+1.65,.92,.84,b=.116,n=30)
    p.part='Body'

def via(x,y):
    ring(brass,x,y,z+.05,.32,.19,.04,n=14)
    cyl(rubber,x,y,z+.05,.19,.045,n=14)

def mini_b():
    # Five contacts inside a stepped Mini-B socket, with stamped spring cutouts.
    y=-19.1
    h=z+2.14
    box(absblack,0,y+2.72,h,7.02,2.59,3.7,.175)
    box(rubber,0,y-.78,h+.21,5.55,5.4,1.23,.13)
    for i in range(-2,3):
        box(brass,i*.8,y-.93,h-.42,.39,4.76,.117,.04)
        box(silver,i*.8,y+4.5,z+.22,.53,1.72,.4,.085)
    box(nickel,0,y,h-1.95,6.24,8.69,.27,.07)
    for j in [-1,1]:
        pts=[(j*3.8,y-4.33,h+1.95),(j*3.8,y-4.33,h-.35),(j*3.08,y-4.33,h-1.04),(j*3.08,y-4.33,h-2)]
        wire(nickel,pts,.159)
        for a,b in zip(pts,pts[1:]):
            p.rings(nickel,[[(x-.14,Y,H),(x+.14,Y,H),(x+.14,Y+8.66,H),(x-.14,Y+8.66,H)] for x,Y,H in (a,b)],smooth=False)
        for off in [-1.55,3.08]:
            box(silver,j*4.02,y+off,z+.32,1.88,1.94,.48,.12)
            box(nickel,j*3.68,y+off,z+1.17,.33,1.28,2.18,.11)
        box(nickel,j*3.19,y,h+1.99,1.32,8.7,.26,.07)
        box(nickel,j*1.96,y-.8,h+1.98,.83,2.43,.19,.06)
        box(nickel,j*1.96,y-1.87,h+2.067,.81,.67,.24,.089)
    for off,d in [(-3.3,2.1),(2.87,2.96)]:box(nickel,0,y+off,h+1.99,5.2,d,.26,.07)
    box(nickel,0,y-.44,h+1.99,2.77,3.8,.26,.062)
    line(etch,[(-1.3,y+.6),(-.62,y+.6),(-.62,y-.43),(.62,y-.43),(.62,y+.6),(1.3,y+.6)],h+2.125,.081)

def classic():
    mini_b()
    cy=-6.22
    # Fan-out, relief channels and vias derived from the front view.
    def route(pts):
        line(groove,pts,z+.012,.41)
        line(green,pts,z+.027,.168)
    for side in [-1,1]:
        for j in range(6):
            y=-17.78+j*2.54
            x=side*(4.95-j*.62)
            ty=cy-5.6+abs(x)
            route([(side*7.62,y),(side*5.54,y),(x,min(y+abs(5.54-abs(x)),ty)),(x,ty),(x-side,ty+1)])
        for j in range(6):
            x=side*(.34+j*.68)
            y=cy+5.7-abs(x)
            ty=1.29+j*2.03
            route([(x-side,y-1),(x,y),(x,ty-1.1),(x+side*1.1,ty),(side*5.44,ty),(side*6.32,ty+.88),(side*7.62,ty+.88)])
        for j in range(4):
            x=side*(.44+j*.49)
            ty=15.93-j*.48
            route([(x,8.39),(x,ty-1.55),(x+side*1.55,ty),(x+side*1.55,18.4)])
        for j in range(6):
            y=10-j*2
            line(green,[(7.62*side,y),(4.65*side,y),(1.78*side,y-2.87),(1.78*side,y-7)],8.975,.18)
    for x,y in [(-4.9,-11.52),(5.11,-10.57),(-3.61,-11.4),(-3.18,-1.06),(-2.5,-.18),(3.99,-.71),(4.69,1.14),(-5,4.11),(-4.1,5.06),(4.13,6.01),(3.84,12.8),(-3.06,11.67),(1.04,-13.49),(-.78,-12.52)]:
        via(x,y)
    # TQFP-32 with individually formed gull-wing pins.
    angle=pi/4
    box(dark,0,cy,z+.92,7,7,1.32,.17,angle)
    for k in range(4):
        a=angle+k*pi/2
        def pos(u,v):return u*cos(a)-v*sin(a),cy+u*sin(a)+v*cos(a)
        for j in range(8):
            q=(j-3.5)*.8
            for r,t,w,height in [(3.72,.76,.59,.18),(3.99,.49,.18,.74),(4.28,.17,.78,.25)]:
                box(tin,*pos(r,q),z+t,w,.31,height,.045,a)
    cyl(ink,0,cy-3.82,z+1.59,.25,.05,n=18)
    for i,t in enumerate(['ATMEL','MEGA328P','AU  2314']):
        delta=1-i
        label(t,-delta*cos(angle),cy+delta*sin(angle),z+1.59,.624,ink,angle)
    box(steel,-4.25,-.68,z+.43,1.2,3.17,.72,.23,-angle)
    box(nickel,-4.25,-.68,z+.84,.98,2.88,.22,.09,-angle)
    label('16.000',-4.25,-.68,z+.97,.434,etch,angle)
    plunger(0,3.1,'Reset',True)
    label('RESET',0,.88,z+.074,.81,silk,pi)
    for i,k in enumerate(['TX','RX','Power','D13']):
        x=-4.58+i*3.05
        box(tin,x,7.74,z+.17,1.41,3.57,.29,.075)
        box(ceram,x,7.74,z+.46,1.33,2.15,.53,.09)
        box(leds[k],x,7.74,z+.79,1.14,1.29,.25,.091)
        label(['TX','RX','ON','L'][i],x,10.74,z+.08,.88,silk,pi)
    for x in [-2.54,0,2.54]:
        for y in [17.6784,20.2184]:
            box(absblack,x,y,z+1.27,2.54,2.54,2.54,.28)
            box(tin,x,y,z+5.52,.64,.64,6.08,.04)
            p.rings(tin,[[(x+a*r,y+b*r,h) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]] for r,h in [( .32,19.14),(.15,19.45)]],smooth=False)
            cyl(resin,x,y,8.83,.83,.32,b=.14,n=22)
            box(tin,x,y,8.52,.64,.64,.75,.06)
    # FT232RL under the AVR, SOT223 regulator and USB filter parts.
    box(dark,0,-4.8,8.08,5.23,10.2,1.61,.21)
    for j in range(14):
        for side in [-1,1]:
            y=-4.8+(j-6.5)*.65
            wire(tin,[(side*2.5,y,8.09),(side*3.16,y,8.09),(side*3.49,y,8.81),(side*4.04,y,8.81)],.147,8)
    for i,t in enumerate(['FTDI','FT232RL']):
        label(t,0,0,0,.87,ink,pi/2,lambda u,v:(1-i*1.46-u,-4.8+v,7.26))
    box(nickel,0,12.35,8.72,3.77,3.2,.44,.1)
    box(dark,0,9.48,8.04,6.48,3.64,1.79,.16)
    for x in (-2.29,0,2.29):box(tin,x,6.85,8.59,.94,2.25,.64,.14)
    for x in [-4.89,-3.38,-1.87,1.87,3.38,4.89]:
        for y in [-15.83,-12.45,3.2]:
            box(silver,x,y,8.77,.91,2.08,.41,.05)
            box(ceramic if y<0 else dark,x,y,8.63,.9,1.26,.71,.06)

def amica():
    # ESP-12E, exposed inverted-F antenna, castellated edges and folded can.
    box(dark,0,11.94,z+.72,16,24.12,1.15,.11)
    for side in [-1,1]:
        for j in range(8):
            y=15.72-j*2
            x=side*7.95
            box(silver,x,y,z+.32,1.41,1.12,.58,.07)
            box(resin,x,y,z+.84,.81,.79,.99,.14)
            box(brass,x-side*.58,y,z+1.321,1.29,1.12,.066,.035)
            cyl(etch,x-side*.59,y,z+1.37,.29,.04,n=16)
            cyl(rubber,x-side*.59,y,z+1.4,.18,.054,n=16)
    for j in range(6):
        x=(j-2.5)*2
        box(resin,x,.07,z+.55,1.04,1.17,.89,.16)
        box(brass,x,.56,z+1.33,1.09,1.15,.05)
        cyl(etch,x,.66,z+1.39,.24,.08,n=12)
    pts=[(-4.77,17.02),(-4.77,23.12),(-3.06,23.12),(-3.06,19.21),(-1.46,19.21),
         (-1.46,23.12),(.08,23.12),(.08,19.21),(1.69,19.21),(1.69,23.12),(3.32,23.12),(3.32,17.17)]
    line(brass,pts,z+1.32,.49)
    line(brass,[(-4.77,18.28),(-2.52,18.28),(-2.52,17.03)],z+1.32,.47)
    box(tin,5.94,17.67,z+1.46,2.16,1.18,.3,.065)
    box(blue,5.94,17.67,z+1.73,1.27,1.13,.45,.1)
    box(steel,0,9.12,z+1.49,12.64,15.58,.42,.16)
    box(nickel,0,9.12,z+2.47,12.24,15.17,2.23,.29)
    for side in [-1,1]:
        box(shield,side*6.021,9.12,z+3.46,.21,14.98,.22,.073)
        box(shield,0,9.12+side*7.47,z+3.46,11.89,.19,.21,.073)
        for y in [3.13,9.12,15.13]:box(steel,side*6.139,y,z+2.31,.11,1.69,.82,.052)
    h=z+3.61
    def mark(t,x,y,r):label(t,x,y,h,r,etch,-pi/2)
    for y in [4.68,7.21]:cyl(etch,3.36,y,h,1.64,.038,n=30)
    box(etch,3.36,5.95,h,3.27,2.56,.04)
    label('Wi Fi',3.36,5.95,h+.03,1.44,nickel,-pi/2)
    for j in range(3):
        line(etch,[(1.37+(1.09+j*.62)*cos(a*.073),13.39+(1.09+j*.62)*sin(a*.073)) for a in range(2,20)],h,.35)
    ring(etch,3.12,13.24,h,1.98,1.81,.043,n=32)
    mark('MODEL',.11,13.66,.65)
    mark('VENDOR',-.81,13.66,.61)
    mark('ESP8266MOD',-.07,6.18,.94)
    mark('FCC',-3.27,13.05,1.93)
    for j,t in enumerate(['ISM  2.4GHz','PA  +25dBm','802.11b/g/n']):mark(t,-2.14-1.25*j,6.1,.94)
    usb(-22.41)
    for side,name in [(-1,'Reset'),(1,'Boot')]:
        plunger(side*6.35,-21.38,name)
        label('RST' if side<0 else 'FLASH',side*6.42,-18.96,z+.044,.827,silk,pi)
    # Regulator, reservoir and protection circuit.
    box(nickel,4.54,-4.94,z+.28,3.57,4.68,.46,.13)
    box(dark,.67,-4.94,z+1.04,3.82,6.62,1.93,.17)
    label('AMS1117',1.14,-4.94,z+2.024,.81,ink,-pi/2)
    label('3.3',.02,-4.94,z+2.024,.73,ink,-pi/2)
    for y in [-2.64,-4.94,-7.24]:
        wire(tin,[(-1.07,y,z+.98),(-1.66,y,z+.98),(-2.22,y,z+.42),(-3.17,y,z+.42)],.361,8)
    outline(-7.59,-4.28,3.25,4.58)
    box(silver,-7.59,-4.28,z+.4,2.78,4.33,.69,.11)
    box(amber,-7.59,-4.28,z+1.21,2.76,3.69,2.18,.26)
    box(etch,-7.59,-5.59,z+2.32,2.32,.38,.035)
    for i,t in enumerate(['106C','516K']):label(t,-7.06-i*.94,-4.02,z+2.33,.59,etch,-pi/2)
    for j in range(9):smd(8.05-1.85*j,-9.72,dark if j%3 else ceramic,True)
    for x in [-4.45,-6.36]:smd(x,-14.72,dark if x>-6 else leds['D0'],True)
    for y in [-1.9,-4.37,-6.84]:smd(-4.77,y,ceramic if y==-4.37 else dark,True)
    box(dark,1.45,-14.92,z+.67,5.15,5.15,1.07,.135)
    for j in range(-3,4):
        for side in [-1,1]:
            box(tin,1.45+side*2.68,-14.92+j*.65,z+.24,.83,.3,.39,.06)
            box(tin,1.45+j*.65,-14.92+side*2.68,z+.24,.3,.83,.39,.06)
    for j,t in enumerate(['SILABS','CP2102','F01A7','1916']):
        label(t,2.93-j*.95,-14.92,z+1.22,.68,ink,-pi/2)
    cyl(ink,3.5,-12.91,z+1.23,.23,.038,n=16)
    for x in [-6.41,6.74]:
        for j in [-1,1]:box(tin,x-1.23,-14.5+j*.96,z+.26,1.42,.66,.47,.065)
        box(tin,x+1.23,-14.5,z+.26,1.42,.66,.47,.065)
        box(absblack,x,-14.5,z+.69,1.88,2.86,1.25,.12)
    for side in [-1,1]:
        for i in range(6):
            x=side*(8.61-.54*i)
            line(track,[(x,14),(x,-2.9-i),(x-side*3,-5.9-i),(x-side*3,-16.62),(side*8.64,-20)],8.975,.15)
        for y in [-20.24,-23.38]:cyl(resin,side*3.37,y,8.9,.57,.185,b=.08,n=16)
        for y in [-8,-14,-19]:cyl(steel,side*8.91,y,8.97,.24,.05,n=12)
    for i,t in enumerate(['NodeMCU','DEVKIT V1.0','ESP-12E']):
        label(t,0,0,0,1.79 if not i else 1.11,silk,wrap=lambda u,v:(-u,5.83-2.51*i+v,8.92))

if __name__=='__main__':
    camera,floor=p.studio(540,10)
    for s,name,make in [(nano,'arduino-nano',classic),(boards['nodeWifi'],'nodemcu-esp8266-v2',amica)]:
        p.part='Body'
        objs=pcb(s,s==nano)
        make()
        objs+=p.commit()
        for m,strength in [(tin,.065),(teal,.19),(mask,.18),(nickel,.28),(steel,.17),(dark,.14),(absblack,.12)]:
            if any(o.data.materials[0]==m for o in objs):finish(objs,m,strength,5,2 if m==nickel else 1)
        p.export(name,objs,copyright='Nano V3.3 by Arduino, adapted for PinFlow Studio, CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/' if s==nano else '')
        p.render(objs,camera,floor,(.92 if s==nano else -.92,-.64,1.36),.96,p.out/(name+'.png'))
