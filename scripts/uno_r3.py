"""Build PinFlow's bare UNO R3 (millimetres, mounting face Z=0).

Run with Python 3.11, bpy 4.3 and numpy. Pass the Arduino A000066 CAD ZIP
as the first argument. The EAGLE layout supplies positions and copper routes.
3D adaptation of Arduino UNO-TH Rev3e by Arduino, CC BY-SA 4.0.
https://docs.arduino.cc/hardware/uno-rev3/  (CAD Files)
https://creativecommons.org/licenses/by-sa/4.0/
"""
import sys
from shutil import copyfile
import math
import zipfile
import xml.etree.ElementTree as ET
from math import sin, cos, pi, radians
from pathlib import Path

import buzzers as p
from buzzers import bpy, V, scene, mat, box, add, rings, cyl, lathe, ring

NAME = 'arduino-uno-r3-dip'
CREDIT = ('Arduino UNO-TH Rev3e by Arduino, https://docs.arduino.cc/hardware/uno-rev3/ '
          'adapted to 3D for PinFlow Studio. CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/')
def load_cad(default,member):
    cad=Path(sys.argv[1]) if len(sys.argv)>1 else p.root.parent/'.verification'/default
    with zipfile.ZipFile(cad) as archive:
        return ET.fromstring(archive.read(member)).find('.//board')

mask = mat('Teal solder mask', '006568', .06, .63)
channel = mat('Trace relief', '002F32', .06, .64)
track = mat('PCB routes', '378889', .06, .63)
silk = mat('White silkscreen','F6FAF2',0,.6)
print_ink = mat('IC ink','797878',0,.67)
plastic = mat('Black PBT','131318',.03,.53)
epoxy = mat('Moulded epoxy','292A30',.03,.62)
recess = mat('Inside connector','060709',0,.8)
tin = mat('Solder','ACAFAF',.6,.44)
steel = mat('Stamped stainless steel','ACA9A6',.53,.56)
bright = mat('Plated lead','C7C6C1',.54,.46)
silver = mat('Tin plated contacts','D1D3D5',.65,.35)
porcelain = mat('Cream nylon','E2DFCA',0,.42)
tan = mat('Capacitor ceramic','B39672',0,.42)
amber = mat('Indicator amber','F0C979',0,.34)
green = mat('Power LED','BDDD84',0,.32)


def xy(node):
    return float(node.get('x')),float(node.get('y'))


def angle(node):
    return radians(float(node.get('rot','R0').split('R')[-1]))


def transform(x,y,a,u,v):
    return x+u*cos(a)-v*sin(a),y+u*sin(a)+v*cos(a)


font = bpy.data.fonts.load('C:/Windows/Fonts/arialbd.ttf')
def label(text,x,y,z,height,m=silk,a=0,side=0):
    curve=bpy.data.curves.new('Legend','FONT')
    curve.body=text
    curve.font=font
    curve.size=height*1.4
    curve.align_x='CENTER'
    curve.align_y='CENTER'
    curve.resolution_u=2
    obj=bpy.data.objects.new('Legend',curve)
    scene.collection.objects.link(obj)
    mesh=bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    vertices=[]
    for v in mesh.vertices:
        u,t=transform(0,0,a,v.co.x,v.co.y)
        vertices.append((x+u,y+t,z) if not side else (x+u*side,y,z+t))
    add(m,vertices,[tuple(face.vertices) for face in mesh.polygons])
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.meshes.remove(mesh)
    bpy.data.curves.remove(curve)


def prism(material,outline,low,high):
    rings(material,[[(x,y,z) for x,y in outline] for z in (low,high)],smooth=False)


def arc(x,y,r,start,span,n=8):
    return [(x+r*cos(start+span*i/n),y+r*sin(start+span*i/n)) for i in range(n+1)]


def pcb(extension=0):
    p.part='Board'
    outline=(arc(1,1,1,pi,pi/2)+arc(65.04+extension,1,1,-pi/2,pi/2)+
             [(x+extension,y) for x,y in [(66.04,2.54),(68.58,5.08),(68.58,37.846),(66.04,40.386),
              (66.04,51.816),(64.516,53.34)]]+arc(1,52.34,1,pi/2,pi/2))
    prism(mask,outline,-1.6,0)
    plate=p.commit()[0]
    bpy.context.view_layer.objects.active=plate
    for hole in board.findall('plain/hole'):
        x,y=xy(hole)
        cyl(recess,x,y,0,float(hole.get('drill'))/2,5,n=48)
        cutter=p.commit()[0]
        mod=plate.modifiers.new('Mounting hole','BOOLEAN')
        mod.operation='DIFFERENCE'
        mod.object=cutter
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(cutter,do_unlink=True)
    bevel=plate.modifiers.new('Edge radius','BEVEL')
    bevel.width=.075
    bevel.segments=2
    bpy.ops.object.modifier_apply(modifier=bevel.name)
    for hole in board.findall('plain/hole'):
        x,y=xy(hole)
        ring(tin,x,y,.008,1.92,1.61,.02,n=40)
        ring(tin,x,y,-1.61,1.92,1.61,.02,n=40)
    return plate


def routes():
    # Flat ribbons keep both layers inexpensive even with hundreds of traces.
    p.part='Masked copper'
    for wire in board.findall('signals/signal/wire'):
        layer=wire.get('layer')
        if layer not in ('1','16'):
            continue
        x,y,u,v,w=(float(wire.get(k)) for k in ('x1','y1','x2','y2','width'))
        length=math.hypot(u-x,v-y)
        if length<.001:
            continue
        a=math.atan2(v-y,u-x)
        for m,width,dz in [(channel,w+.16,.012),(track,w,.026)]:
            z=dz if layer=='1' else -1.6-dz
            vertices=[(*transform((u+x)/2,(v+y)/2,a,i*(length+.3*width)/2,j*width/2),z)
                      for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]
            add(m,vertices,[(0,1,2,3) if layer=='1' else (3,2,1,0)])
    for via in board.findall('signals/signal/via'):
        x,y=xy(via)
        for z in [.04,-1.64]:
            for m,r,h in [(track,.43,0),(channel,.31,.01),(recess,.18,.02)]:
                add(m,[(u,v,z+math.copysign(h,z)) for u,v in arc(x,y,r,0,2*pi,12)[:-1]],
                    [tuple(range(12)) if z>0 else tuple(reversed(range(12)))])


def print_board():
    p.part='Legend'
    for x,y,w,h,text,size in [(36.4,43.93,18.6,1.78,'DIGITAL   (PWM~)',1.21),
                             (43.95,8.56,6.4,1.54,'POWER',1.12),
                             (54.43,8.56,10.6,1.54,'ANALOG IN',1.12),
                             (35.9,28.7,7.9,3.6,'UNO',2.1)]:
        box(silk,x,y,.061,w,h,.02)
        label(text,x,y,.091,size,mask)
    for text,x,y,size in [('ICSP',64.75,32.8,1),
                           ('L',25.45,42.14,1.12),('TX',25.36,36.58,1.06),
                           ('RX',25.36,34.29,1.06),('ON',61.1,36.57,1.14)]:
        label(text,x,y,.085,size)
    label('RESET',.76,49.4,.085,.87,a=pi/2)
    label('ARDUINO.CC',53.98,24.12,.098,.92)
    for x,y,w,h in [(42.55,30.4,5.5,.18),(42.55,27,5.5,.18),(45.24,28.7,.18,3.57),
                    (54.5,43.14,19.6,.15),(50.7,9.4,28.7,.15)]:
        box(silk,x,y,.071,w,h,.019)
    label('R3',42.55,28.7,.09,2.16)
    box(silk,41.91,5.95,.059,4.87,2.95,.022)
    label('GND',41.91,6,.087,.95,mask)
    # White figure eight and the separate +/- on the silkscreen.
    def loop(t):
        return V((38.7+5.84*cos(t)/(1+.77*sin(t)**2),38.08+7.18*sin(t)*cos(t)/(1+.77*sin(t)**2),.08+.018*sin(t)))
    for i in range(128):
        strip=[]
        for j in (i,i+1):
            t=j*pi/64
            tangent=(loop(t+.001)-loop(t-.001)).normalized()
            across=V((-tangent.y,tangent.x,0))*.53
            strip.extend([tuple(loop(t)-across),tuple(loop(t)+across)])
        add(silk,strip,[(0,2,3,1)])
    for x in (35.44,41.96):
        box(silk,x,38.08,.08,2.15,.54,.012)
    box(silk,41.96,38.08,.08,.54,2.15,.012)
    label('ARDUINO',38.7,33.43,.081,2.03)
    ring(silk,44.76,40.85,.08,.61,.5,.02,n=24)
    label('R',44.76,40.85,.097,.63)
def female_header(x0,y,labels,step=2.54):
    p.part='Breakaway headers'
    center=x0+(len(labels)-1)*step/2
    box(plastic,center,y,3.55,(len(labels)-1)*step+2.48,2.52,6.82,.095)
    top=y>25
    for i,txt in enumerate(labels):
        x=x0+step*i
        def square(r,z):
            return [(x+s*r,y+t*r,z) for s,t in [(-1,-1),(1,-1),(1,1),(-1,1)]]
        rings(plastic,[square(1.26,6.89),square(1.26,8.54),square(1.19,8.62),
                       square(.91,8.62),square(.61,8.32),square(.61,6.92)],caps=False,smooth=False)
        box(recess,x,y,6.97,1.22,1.22,.04)
        for d in (-.54,.54):
            box(silver,x+d,y,7.3,.1,.85,.6)
        if txt and txt not in ('SCL','SDA') and (top or txt!='GND'):
            label(txt,x,47.01 if top else 5.99,.087,1.02 if len(txt)>3 else 1.43,a=pi/2)
            label(txt,x,y+(1.279 if top else -1.279),4.46,1.26,a=pi/2,side=-1 if top else 1)


def dip28(x,y):
    p.part='DIP socket'
    for side in (-1,1):
        box(plastic,x,y+3.81*side,2.17,35.56,2.47,4.11,.18)
        box(plastic,x+side*16.9,y,2.21,1.68,6.72,3.88,.15)
        for i in range(14):
            u=x+(i-6.5)*2.54
            v=y+3.81*side
            box(recess,u,v,4.25,1.43,1.27,.09)
            box(tin,u,v,4.59,.52,.26,.89)
            box(bright,u,v,5.25,1.12,.28,.74)
            box(bright,u,y+side*3.45,5.63,1.12,1.01,.22)
    p.part='ATmega328P-PU'
    # Chamfered dual-inline package, with a semicircular index notch at pin 1.
    profile=[]
    for z,half,depth in [(4.52,17.3,3.04),(5.46,17.47,3.26),(5.9,17.47,3.26),
                         (7.48,17.25,3.04),(7.64,17.08,2.87)]:
        line=[(-half,-depth),(half,-depth)]+arc(half,0,1.14,-pi/2,-pi,20)+[(half,depth),(-half,depth)]
        profile.append([(x+u,y+v,z) for u,v in line])
    rings(epoxy,profile,smooth=False)
    for offset in [-10.1,10.1]:
        cyl(plastic,x+offset,y,7.65,1.64,.024,n=32)
        cyl(recess,x+offset,y,7.67,1.47,.02,n=32)
    cyl(recess,x+15.8,y+1.85,7.653,.38,.03,n=24)
    label('ATMEL   35473D',x,y-1.39,7.681,1.19,print_ink,pi)
    label('2039V8J',x,y+1.4,7.681,.94,print_ink,pi)
    label('ATMEGA328P-PU',x,y-.02,7.681,1.05,print_ink,pi)


def connectors():
    p.part='USB B'
    def shell(x,w,h,cut):
        return [(x,38.1+u,5.77+v) for u,v in
                [(-w,-h),(w,-h),(w,h-cut),(w-cut,h),(-w+cut,h),(-w,h-cut)]]
    rings(steel,[shell(-6.53,6.08,5.52,1.87),shell(9.32,6.08,5.52,1.87),
                 shell(9.32,5.8,5.24,1.73),shell(-6.53,5.8,5.24,1.73)],True,smooth=False)
    box(recess,3.95,38.1,5.52,10.5,11.46,9.89,.46)
    box(porcelain,-3.54,38.1,5.71,4.95,5.6,3.55,.18)
    for side in (-1,1):
        for up in (-1,1):
            box(silver,-4.14,38.1+side*1.45,5.71+1.78*up,3.15,1.04,.12,.04)
        box(tin,2.44,38.1+6.12*side,5.53,6.34,.16,4.1,.06)
        box(steel,1.4,38.1+4.17*side,11.31,15.78,.19,.13,.05)
        box(steel,3.81,38.1+side*6.01,.63,1.72,.55,3.08,.08)
    box(steel,-6.42,38.1,11.32,.23,8.38,.09,.04)
    barrel_jack()


def barrel_jack():
    p.part='DC barrel jack'
    y=8.38
    box(plastic,5.19,y,2.58,14.4,9.1,4.96,.24)
    lathe(plastic,(0,y,6.03),[(-1.78,4.52),(12.38,4.52),(12.38,3.2),(-1.78,3.2)],64,'x',True)
    def collar(x,r,square):
        points=[]
        for i in range(64):
            a=i*pi/32
            radius=r/max(abs(cos(a)),abs(sin(a))) if square else r
            points.append((x,y+radius*cos(a),6.03+radius*sin(a)))
        return points
    rings(plastic,[collar(-2.45,4.57,True),collar(.26,4.57,True),
                   collar(.26,3.21,False),collar(-2.45,3.21,False)],True,smooth=False)
    cyl(recess,6.09,y,6.03,3.2,.27,'x')
    cyl(bright,2.84,y,6.03,.99,6.74,'x',.35)
    for side in (-1,1):
        box(tin,8.19,y+side*4.54,.74,2.67,.75,1.26,.23)


def reset(x,y):
    p.part='Reset switch'
    box(epoxy,x,y,1.06,6.18,5.8,1.97,.26)
    box(steel,x,y,2.12,5.95,5.63,.36,.13)
    for i in (-1,1):
        for j in (-1,1):
            cyl(plastic,x+i*2.27,y+j*2.05,2.35,.35,.29,b=.06,n=16)
            box(bright,x+i*3.48,y+j*1.95,.46,1.48,.94,.63,.08)
    ring(plastic,x,y,2.4,2.11,1.51,.28,n=40)
    cyl(porcelain,x,y,2.95,1.55,1.18,b=.13)


def electrolytic(x,y):
    p.part='47 uF capacitors'
    box(plastic,x,y,.59,6.5,6.5,1.04,.39)
    lathe(steel,(x,y,0),[(1,3.13),(1.66,3.13),(1.85,2.88),(2.05,2.88),
                         (2.24,3.15),(6.34,3.15),(6.61,2.98)])
    cyl(bright,x,y,6.62,2.95,.034)
    prism(epoxy,arc(x,y,2.94,pi*.24,pi*.52,24),6.64,6.66)
    for text,shift,height in [('47',.58,1.48),('25V',-.88,1.15)]:
        label(text,x-shift,y-.44,6.68,height,plastic,pi/2)


def crystal(x,y):
    p.part='16 MHz crystal'
    for z,r,h,m in [(.31,2.25,.45,plastic),(.62,2.21,.25,tin),(1.61,1.94,1.98,steel),(2.62,1.76,.08,bright)]:
        outline=arc(x+3.05,y,r,-pi/2,pi,24)+arc(x-3.05,y,r,pi/2,pi,24)
        prism(m,outline,z-h/2,z+h/2)



def surface_part(name,package,x,y,a,pads):
    p.part='Surface mount components'
    if name in ('RX','TX','L','ON'):
        p.part='Indicator '+name
        box(porcelain,x,y,.36,2.05,1.24,.43,.04)
        box(green if name=='ON' else amber,x,y,.73,1.29,1.01,.46,.085)
        for side in (-1,1):
            box(bright,x+side*.92,y,.42,.31,1.24,.51)
    elif name=='U3':
        box(epoxy,x,y,.57,5.05,5.05,.82,.11)
        cyl(recess,x-1.83,y+1.83,1,.23,.03,n=18)
        label('ATMEL',x,y+.53,1.02,.81,print_ink)
        label('MEGA16U2',x,y-.53,1.02,.61,print_ink)
    elif name=='U1':
        box(epoxy,x,y,1.04,3.55,6.49,1.72,.13)
        label('1117',x,y,1.91,1.04,print_ink,pi/2)
        box(steel,x-2.46,y,.57,2.45,3.19,.7,.06)
    elif name in ('U2','U5','T1'):
        width,height=(3.05,3.05) if name=='U5' else (1.62,2.94)
        box(epoxy,x,y,.81,width,height,1.13,.13)
        cyl(recess,x-width*.28,y+.95,1.39,.15,.026,n=12)
    elif name=='F1':
        box(tan,x,y,.77,3.24,3.92,1.21,.14)
        label('8',x,y,1.39,1.87,epoxy,pi/2)
    elif name=='D1':
        box(epoxy,x,y,1.31,4.49,3.61,2.32,.16)
        box(print_ink,x+1.51,y,2.49,.56,3.34,.04)
    elif package=='MINIMELF':
        box(plastic,x,y,.68,1.59,3.07,1.07,.23)
        box(print_ink,x,y+.77,1.24,1.52,.27,.035)
    elif name=='Y2':
        box(steel,x,y,.65,3.19,1.33,.91,.19)
        label('16',x,y,1.14,.7,epoxy)
    elif name.startswith('RN'):
        box(epoxy,x,y,.55,1.45,3.21,.72,.072)
    elif name.startswith(('C','L','R','Z')):
        body=tan if name.startswith('C') else epoxy
        box(body,x,y,.48,1.27,.87,.65,.066,a)
    else:
        return

    # End caps and gull-wing terminations meet the EAGLE copper lands.
    for u,v,w,h in pads:
        if name=='U3' and w>1:
            continue
        z=.28 if name=='U3' else .43
        box(bright,u,v,z,min(.85,w*.76),min(.85,h*.76),2*z-.09)
        if name in ('U1','U2','U5','T1'):
            box(tin,(x+u)*.5,v,.83,abs(u-x),min(h,.61),.23,.045)


def populate(custom=None):
    packages={pkg.get('name'):pkg for pkg in board.findall('libraries/library/packages/package')}
    for e in board.findall('elements/element'):
        name,kind=e.get('name'),e.get('package')
        if kind in ('TP-SP','FIDUCIA-MOUNT','FRAME') or name=='GROUND':
            continue
        x,y=xy(e)
        a=angle(e)
        package=packages[kind]
        p.part='Connector joints'
        for pad in package.findall('pad'):
            u,v=transform(x,y,a,*xy(pad))
            hole=float(pad.get('drill'))/2
            r=hole+.35
            if kind=='2X02':
                ring(tin,u,v,.092,r,hole,.1,n=20)
                cyl(recess,u,v,.052,hole,.028,n=20)
                continue
            cyl(tin,u,v,.077,r,.074,n=16)
            lathe(tin,(u,v,0),[(-2.38,hole*.64),(-1.92,hole),(-1.73,r),(-1.61,r)],16)
            box(tin,u,v,-1.74,hole*1.32,hole*1.32,3.45)
            if kind=='2X03':
                box(plastic,u,v,1.38,2.51,2.51,2.41,.27)
                box(silver,u,v,4.5,.64,.64,8.48,.064)
        pads=[]
        p.part='Component lands'
        for pad in package.findall('smd'):
            u,v=transform(x,y,a,*xy(pad))
            w,h=float(pad.get('dx')),float(pad.get('dy'))
            if abs(sin(a+angle(pad)))>.5:
                w,h=h,w
            box(tin,u,v,.114,w,h,.106)
            pads.append((u,v,w,h))
        if custom and custom(name,kind,x,y,a,pads):
            continue
        if name=='ZU4':
            dip28(x,y)
        elif name=='RESET':
            reset(x,y)
        elif name=='Y1':
            crystal(x,y)
        elif name in ('PC1','PC2'):
            electrolytic(x,y)
        elif pads:
            surface_part(name,kind,x,y,a,pads)

    if custom:return
    female_header(18.796,50.8,['SCL','SDA','AREF','GND','13','12','~11','~10','~9','8'])
    female_header(45.72,50.8,['7','~6','~5','4','~3','2','TX→1','RX←0'])
    female_header(27.94,2.54,['','IOREF','RESET','3.3V','5V','GND','GND','VIN'])
    female_header(50.8,2.54,['A0','A1','A2','A3','A4','A5'])


def generate():
    global board
    board=load_cad('uno-dimensions.zip','A000066-cad-files/UNO-TH_Rev3e.brd')
    plate=pcb()
    routes()
    print_board()
    connectors()
    populate()
    objs=[plate]+p.commit()
    from finishes import finish
    finish(objs,mask,.044,72,shadows=[
        (4,38.1,10,12),(5,8.4,13,9),(6.4,49,6,5.6),(40,50.8,47.4,2.6),
        (46,2.54,38,2.6),(45.7,16.5,35.6,9.4),(65,28,5.1,7.6),(19,47,7.6,5.1),
        (20,9,13,6.8),(19,35,5,5),(19,26,10,4.5)])
    finish(objs,steel,.32,8,1.65)
    finish(objs,bright,.23,7)
    finish(objs,epoxy,.21,7)
    finish(objs,plastic,.16,9)
    finish(objs,tin,.19,6)
    p.export(NAME,objs,copyright=CREDIT)
    camera,floor=p.studio(720,12)
    floor.hide_render=True
    p.scene.render.film_transparent=True
    p.scene.render.image_settings.color_mode='RGBA'
    p.render(objs,camera,floor,(-.84,-1,1.18),.94,p.root.parent/'public'/'parts'/'uno.png')
    copyfile(p.root.parent/'public'/'parts'/'uno.png', p.out/(NAME+'.png'))


if __name__=='__main__':
    generate()

