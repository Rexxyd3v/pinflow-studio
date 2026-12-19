"""DFRobot DFR0299, slot forward, through-hole headers underneath."""
from math import sin,cos
import media_parts as m
from media_parts import p,box,sheet,oval,mat,tin,steel,absblack,label,silk,ink,ceramic,cyl,wire,finish,pi
from power_parts import ring,lathe

mask=mat('Obsidian solder mask','12161A',.14,.4)
track=mat('Covered copper','263138',.18,.43)
fr4=mat('FR4','66573C',.1,.53)
blue=mat('Blue indicator','315A8C',.1,.24)
def build():
    nickel=mat('Fine brushed stainless','D6D2C4',.64,.37)
    solder=mat('Reflowed solder','C4C2B9',.72,.24)
    # Same stamped socket as the SPI reader, shifted to the edge of this PCB.
    m.module()
    for k in list(p.groups):
        if k[0]!='Socket':
            del p.groups[k]
        else:
            vs=p.groups[k][0]
            if k[1] in (tin,steel):
                del p.groups[k]
                continue
            vs[:]=[(x+9.62,y,z+2.3) for x,y,z in vs]
    p.part='DFPlayer Mini'
    sheet([(-10.25,-10.15),(10.25,-10.15),(10.25,-1.45)]+[(10.25-.85*sin(i*pi/16),-1.44*cos(i*pi/16)) for i in range(17)]+[(10.25,10.15),(-10.25,10.15)],[],2.37,1.52,mask,fr4)
    for i in range(8):
        x=8.89-2.54*i
        for sign in (-1,1):
            y=8.89*sign
            ring(solder,x,y,2.34,.94,.41,.11)
            ring(solder,x,y,3.91,1.015,.51,.065)
            lathe(solder,(x,y,0),[(3.925,.961),(4,.955),(4.12,.811),(4.37,.615),(4.75,.486),(4.86,.422)],32)
            box(tin,x,y,4.62,.64,.64,1.03,.075)
            box(tin,x,y,-1.03,.63,.63,10.42,.095)
            box(absblack,x,y,1.16,2.50,2.40,2.42,.23)
            wire(track,[(x,y,3.87),(x,y*.71,3.87),(x*.65,y*.5,3.87),(x*.65,0,3.87)],.092,8)
            txt=(['VCC','RX','TX','DAC_R','DAC_L','SPK1','GND','SPK2'] if sign==1 else ['BUSY','USB-','USB+','ADKEY2','ADKEY1','IO2','GND','IO1'])[i]
            label(txt,x,y*.785,0,.48,silk,0,lambda u,v:(x-u,y*.785+v,2.342))
    p.part='Decoder and amplifier'
    for x,y,n,w,d,code in [(1.8,0,8,4.6,9.8,'YX5200'),(-6,0,4,3.8,4.96,'8002A')]:
        box(absblack,x,y,1.43,w,d,1.62,.2)
        label(code,x,y,0,.73,ink,pi/2,lambda u,v:(x-u,y+v,.58))
        cyl(track,x+w/2-.51,y+d/2-.57,.61,.235,.04)
        for s in [-1,1]:
            for j in range(n):
                yy=y+(j-(n-1)/2)*1.22
                box(steel,x+s*(w/2+.65),yy,2.26,1.41,.61,.2,.05)
                box(tin,x+s*(w/2+.53),yy,1.82,1.18,.43,.8,.11)
    for i in range(6):
        y=5.2-2.1*i
        box(steel,7.07,y,2.17,2.73,1.25,.18)
        box(ceramic if i%3 else absblack,7.07,y,1.73,1.42,.94,.69,.065)
        for s in [-1,1]:box(tin,7.07+s*.94,y,1.73,.54,.98,.71,.09)
    # Rotate the underside and header pairs into the reference orientation.
    for vs,_,_ in p.groups.values():
        vs[:]=[(-y,x,z) for x,y,z in vs]
    p.part='Top passives'
    for i,x in enumerate([-6.86,-5.21,-3.56,-1.91,1.89,3.54,5.19,6.84]):
        y=8.86
        box(silk,x,y,3.937,1.31,2.36,.07)
        box(mask,x,y,3.986,1.19,2.23,.054)
        for sign in (-1,1):box(solder,x,y+sign*.77,4.25,.86,.62,.55,.095)
        box(ceramic if i in [0,1,2,5,7] else absblack,x,y,4.28,.77,1.03,.55,.07)
        if i in [3,4,6]:label('103',x,y,4.57,.29,ink,pi/2)
        wire(track,[(x,y,3.9),(x,7.16,3.9),(x-.67,6.49,3.9),(x-.67,4.52,3.9)],.087,8)
    box(solder,0,8.47,4.15,2.05,.96,.44,.085)
    box(silk,0,8.47,4.45,1.14,.94,.56,.07)
    box(blue,0,8.47,4.77,.6,.71,.11,.042)
    label('DFPlayer Mini',0,6.69,3.989,1.29,silk)
    p.part='Stamped lid'
    # The opening has a recessed lip and a stepped latch, with two free tongues.
    outline=[(-7.37,-10.52),(2.97,-10.52),(4.63,-10.93),(7.35,-10.93),
        (7.35,3.38),(6.54,3.38),(6.54,4.28),(-6.54,4.28),(-6.54,3.38),(-7.37,3.38)]
    cuts=[]
    for x in (-4.74,2.48):
        cuts.append([(x-.8,-4.83),(x-.49,-4.83),(x-.49,-1.24),(x+.49,-1.24),
                     (x+.49,-4.83),(x+.8,-4.83),(x+.8,-.85),(x-.8,-.85)])
    cuts.append([(5.94,-9.03),(6.32,-9.03),(6.32,-6.58),(5.85,-5.86),
                 (5.85,-4.73),(7.26,-4.73),(7.26,-4.31),(5.39,-4.31),(5.39,-5.93),(5.94,-6.7)])
    sheet(outline,cuts,5.69,.24,nickel,steel)
    for sign in (-1,1):
        x=sign*7.34
        box(nickel,x,-3.02,5.02,.21,14.72,1.84,.084)
        for y in [-7.69,3.51]:
            box(solder,sign*7.59,y,4.12,.92,1.55,.38,.136)
            box(nickel,sign*7.41,y,5.02,.34,1.22,1.68,.095)
    box(nickel,5.95,-10.81,5.05,2.75,.21,1.6,.08)
    box(nickel,-2.18,-10.48,5.84,10.24,.17,.19,.073)
    for i in range(8):
        box(solder,-4.28+i*1.1,4.26,4.12,.59,.74,.29,.11)

if __name__=='__main__':
    camera,floor=p.studio(576,9)
    p.scene.view_settings.exposure=-.62
    build()
    objs=p.commit()
    for material in {o.data.materials[0] for o in objs if o.data.materials[0]!=silk}:
        finish(objs,material,.105,3,4 if material.name.startswith("Fine") else 1)
    p.export('dfplayer-mini',objs)
    p.render(objs,camera,floor,(.87,-1,1.67),.94,p.out/'dfplayer-mini.png')

