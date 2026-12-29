"""Classic Nano, authored in mm from component-side
photographs. Run py -3.11 scripts/compact_boards.py with the ESP board tools.
Pin sources and measurements are in docs/compact-boards.md.
"""
from esp_boards import (p,bpy,mat,box,cyl,ring,wire,finish,steel,silk,gold,silver,rubber,absblack,
    ceramic,mask,track,shield,edge,tin,resin,etch,ink,dark,amber,blue,z,line,smd,outline,
    headers,label,spec,json,pi,cos,sin)

nano=json.loads(spec.split('nanoBoard = ')[1].split(' as const')[0])
teal=mat('Emerald solder mask','00584D',.08,.56)
green=mat('Route relief','387D6A',.12,.5)
groove=mat('Route isolation','012420',.12,.64)
brass=mat('Exposed copper','D9AD71',.48,.4)
nickel=mat('Folded nickel','BFBBB9',.61,.39)
ivory=mat('Plunger','F5E9D0',0,.5)
ceram=mat('Chip carrier','FCF3D8',0,.49)
leds={k:mat(k+' lamp',c,.01,.3) for k,c in [('Power','AAD46C'),('D13','F1C45B'),('RX','EBC580'),('TX','EBC580')]}

def pcb(s):
    w,d=s['width'],s['length']
    r=.51
    m=teal
    def rim(h,e=0):
        return [(a*(w/2-r)+(r+e)*cos(t),b*(d/2-r)+(r+e)*sin(t),h)
            for i,(a,b) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)])
            for t in [(i+j/8)*pi/2 for j in range(9)]]
    p.rings(m,[rim(9,-.05),rim(9.06),rim(z-.06),rim(z,-.05)],smooth=False)
    p.rings(edge,[rim(9.26,.01),rim(10.36,.01)],caps=False,smooth=False)
    board,lam=p.commit()
    xy=[(i*7.62,j*20.32) for i in (-1,1) for j in (-1,1)]
    rad=.82
    for x,y in xy:cyl(m,x,y,9.8,rad,4,n=32)
    tool=p.commit()[0]
    bpy.context.view_layer.objects.active=board
    mod=board.modifiers.new('Mounting bores','BOOLEAN')
    mod.object=tool
    mod.operation='DIFFERENCE'
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(tool,do_unlink=True)
    for x,y in xy:
        for h in [9,z]:ring(brass,x,y,h,rad+.19,rad+.002,.052,n=32)
        ring(brass,x,y,9.8,rad+.008,rad-.045,1.6,n=32)
    def legend(side,i,name,x,y):
        t='GND' if name.startswith('GND') else 'RST' if name.startswith('RST') else '3V3' if name.startswith('3V3') else 'RSV' if name.startswith('RSV') else 'REF' if name=='AREF' else name
        if t=='GND':
            box(silk,x-side*.89,y,z+.021,2.92,2.32,.036)
        if name in ('TX1','RX0'):
            line(silk,[(x+1.18,y),(x+2.19,y)],z+.053,.15)
            v=1 if i else -1
            line(silk,[(x+1.68,y-.39),(x+1.68+v*.4,y),(x+1.68,y+.39)],z+.054,.15)
        label(t,x-side*(2.93 if i<2 and side<0 else 1.68),y,z+.069,
              .78 if len(t)>2 else .88,groove if t=='GND' else silk,pi/2)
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

if __name__=='__main__':
    camera,floor=p.studio(540,10)
    p.part='Body'
    objs=pcb(nano)
    classic()
    objs+=p.commit()
    for m,strength in [(tin,.065),(teal,.19),(mask,.18),(nickel,.28),(steel,.17),(dark,.14),(absblack,.12)]:
        if any(o.data.materials[0]==m for o in objs):finish(objs,m,strength,5,2 if m==nickel else 1)
    p.export('arduino-nano',objs,copyright='Nano V3.3 by Arduino, adapted for PinFlow Studio, CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/')
    p.render(objs,camera,floor,(.92,-.64,1.36),.96,p.out/'arduino-nano.png')
