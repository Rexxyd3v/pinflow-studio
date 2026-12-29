"""Generate the UNO R4 WiFi from Arduino ABX00087 CAD (2023-08-30).
Python 3.11, bpy 4.3, numpy, cadquery-ocp-novtk. Pass the Arduino CAD zip.
Adapted from Arduino's UNO R4 WiFi, CC BY-SA 4.0. Coordinates in mm.
"""
import re, sys, zipfile, tempfile
from math import pi, sin, cos
from pathlib import Path
from xml.etree.ElementTree import Element, SubElement
from OCP.STEPControl import STEPControl_Reader
from OCP.TopoDS import TopoDS_Iterator
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box
import uno_r3 as pcb
from uno_r3 import (p,box,ring,cyl,label,plastic,epoxy,recess,bright,steel,tin,
                    print_ink,add,silk,porcelain,tan,silver,arc,female_header)
from finishes import finish
from shutil import copyfile
credit='Arduino UNO R4 WiFi by Arduino, https://docs.arduino.cc/hardware/uno-r4-wifi/ adapted by PinFlow Studio, CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/'
archive=zipfile.ZipFile(sys.argv[1])
def layer(suffix):
    return archive.read(next(n for n in archive.namelist() if n.endswith(suffix))).decode()

def placement():
    # Use the manufacturer's STEP assembly as the source of all component bounds.
    step=layer('.step')
    names=dict(re.findall(r"#(\d+) = PRODUCT\('([^']+)'",step))
    items=re.findall(r"NEXT_ASSEMBLY_USAGE_OCCURRENCE\('[^']*','','',#5,#(\d+),",step)
    reader=STEPControl_Reader()
    with tempfile.TemporaryDirectory() as folder:
        path=Path(folder)/'pcb.step'
        path.write_bytes(step.encode())
        reader.ReadFile(str(path))
    reader.TransferRoots()
    root=reader.OneShape()
    it=TopoDS_Iterator(root)
    for i in items:
        b=Bnd_Box()
        BRepBndLib.AddOptimal_s(it.Value(),b)
        x,y,z=b.CornerMin().Coord()
        u,v,t=b.CornerMax().Coord()
        yield names[str(int(i)+2)],(x+u)/2,(y+v)/2,u-x,v-y,t
        it.Next()

def copper():
    board=pcb.board=Element('board')
    plain=SubElement(board,'plain')
    sig=SubElement(SubElement(board,'signals'),'signal')
    for suffix,side in [('.GTL','1'),('.GBL','16')]:
        data=layer(suffix)
        widths=dict(re.findall(r'%ADD(\d+)C,([\d.]+)',data))
        x=y=w=0
        region=False
        for line in data.splitlines():
            if line=='G36*':region=True
            if line=='G37*':region=False
            tool=re.fullmatch(r'D(\d+)\*',line)
            if tool:w=float(widths.get(tool[1],0))
            m=re.fullmatch(r'(?:X(-?\d+))?(?:Y(-?\d+))?D0([123])\*',line)
            if not m:continue
            u,v=[int(i)*.0001 if i else old for i,old in zip(m.groups(),[x,y])]
            if not region and m[3]=='1' and 0<w<=.8:
                SubElement(sig,'wire',layer=side,x1=str(x),y1=str(y),x2=str(u),y2=str(v),width=str(w))
            x,y=u,v
    contacts=[]
    for line in layer('RoundHoles.TXT').split('%')[-1].splitlines():
        if line.startswith('T'):tool=line
        if not line.startswith(('X','Y')):continue
        for axis,t in re.findall(r'([XY])(\d+)',line):
            mm=int(t.ljust(7,'0'))*.000254
            if axis=='X':x=mm
            else:y=mm
        if tool=='T08':SubElement(plain,'hole',x=str(x),y=str(y),drill='3.2')
        if tool=='T01':SubElement(sig,'via',x=str(x),y=str(y))
        if tool in ('T03','T04','T05'):
            contacts.append((x,y))
    plate=pcb.pcb()
    for x,y in contacts:
        cyl(tin,x,y,-1.78,.69,.35,n=12)
        box(silver,x,y,-2.36,.56,.55,1.6)
    pcb.routes()
    return plate

pcb.mask=mask=p.mat('Midnight solder mask','102734',.12,.46)
pcb.channel=p.mat('Trace relief','091521',.12,.56)
pcb.track=p.mat('PCB routes','244451',.17,.46)
lens=p.mat('Matrix optics','E8E0CD',.06,.24)
rf=p.mat('Brushed RF shield','C7C3B5',.52,.43)
etch=p.mat('Laser etch','77736A',.28,.59)
plate=copper()
shadows=[]
for name,x,y,w,d,h in placement():
    if name=='Board':continue
    p.part='Surface mount'
    if name.isdigit() or name.startswith('DL'):
        side=not name.isdigit()
        a=pi/4 if not side or name=='DL3' else 0
        for s in [-1,1]:
            box(tin,x+s*.71*cos(a),y+s*.71*sin(a),.155,.45,.83,.25,0,a)
        box(porcelain,x,y,.44,1.55,.79,.46,0,a)
        box(steel,x+.59*cos(a),y+.59*sin(a),.68,.12,.73,.02,0,a)
        if side:p.part='Indicator '+dict(DL1='TX',DL2='RX',DL3='ON',DL4='L')[name]
        box((pcb.green if name=='DL3' else pcb.amber) if side else lens,x,y,.724,.89,.71,.18,0,a)
        continue
    if w>2:shadows.append((x,y,w,d))
    if name.startswith(('R','C','L')) or name in ('D1','D2','F1'):
        a=pi/2 if d>w else 0
        length,width=max(w,d),min(w,d)
        m=epoxy if name.startswith(('R','D')) else tan
        if name=='L3':m=steel
        if name=='F1':m=porcelain
        box(m,x,y,h/2,length*.75,width,h,0,a)
        for s in [-1,1]:
            box(bright,x+s*.42*length*cos(a),y+s*.42*length*sin(a),h/2,.21*length,width,h,0,a)
    if name.startswith(('U','Q')) or name=='D3':
        chip=name=='U1'
        a=9.94 if chip else w*.78
        b=9.94 if chip else d*.76
        box(epoxy,x,y,h/2+.074,a,b,h-.15,.145)
        cyl(recess,x+a*.39,y+b*.39,h+.01,.47 if chip else .14,.03,n=20)
        if chip:
            for i,text in enumerate(['RENESAS','R7FA4M1','AB3CFM','ARM  M4']):
                label(text,x+(1.5-i)*1.1,y,h+.03,1.01,print_ink,-pi/2)
        for edge in range(4 if chip else 2):
            count=16 if chip else 4 if w>3 else 2
            for i in range(count):
                shift=(i-(count-1)*.5)*(.5 if chip else a/count)
                s=1 if edge%2 else -1
                for t,z,len_,height in [(.34,.55,.23,.77),(.8,.155,.69,.2)] if chip else [(.14,.22,.56,.33)]:
                    dist=s*((b if edge<2 else a)/2+t)
                    box(bright,x+(shift if edge<2 else dist),y+(dist if edge<2 else shift),z,.26,len_,height,0,0 if edge<2 else pi/2)
    if name in ('J6','J3','JOFF'):
        p.part='Service headers'
        box(plastic,x,y,1.41,w,d,2.56,.12)
        for i in (-1,0,1):
            for j in ([0] if name=='JOFF' else [-1,1]):
                u,v=(x+j*1.27,y+i*2.54) if name=='J3' else (x+i*2.54,y+j*1.27)
                box(silver,u,v,5.45,.64,.64,5.94,.07)
    if name=='M1':
        p.part='ESP32-S3-MINI'
        box(plastic,x,y,.48,w,d,.83,.18)
        for i in range(6):box(epoxy,2.77,15+i*2.46,.92,4.68,.23,.045)
        box(rf,13.38,y,1.73,14.44,14.99,1.75,.41)
        for i,text in enumerate(['ESPRESSIF','ESP32-S3-MINI-1','CE    FCC    WiFi','2.4 GHz    802.11 b/g/n']):
            label(text,8.0+1.73*i,y,2.621,1 if i<2 else .69,etch,pi/2)
        for i in range(17):
            for j in range(17):
                if (i*j+11*i+3*j*j)%17<8:box(etch,15.73+i*.218,24.01+j*.218,2.624,.205,.205,.02)
        cyl(recess,19,16,2.63,.26,.03)
        for i in range(14):
            for s in [-1,1]:box(tin,6.8+.97*i,y+s*7.82,.32,.49,.48,.55)

p.part='USB Type C'
def port(x,r):
    return [(x,37.866+u,1.66+v) for u,v in arc(2.92,0,r,-pi/2,pi,16)+arc(-2.92,0,r,pi/2,pi,16)]
p.rings(steel,[port(-.86,1.5),port(5.91,1.5),port(5.91,1.29),port(-.86,1.29)],True)
box(recess,4.81,37.866,1.64,1.6,7.7,2.55,.4)
box(plastic,2.15,37.866,1.64,4.38,6.49,.65,.19)
for i in range(12):
    box(silver,1.66,35.116+i*.5,2,2.89,.2,.048)
    box(tin,6.26,35.116+i*.5,.17,1.22,.24,.22)
for j in [-1,1]:
    box(steel,1.77,37.866+j*4.42,.53,4.54,.63,.75,.08)
    box(recess,3.2,37.866+j*2,3.176,1.68,.36,.05,.02)
pcb.reset(6.35,49.4)
pcb.barrel_jack()
p.part='Qwiic connector'
for z in [.24,2.7]:box(porcelain,65.85,14.35,z,4.97,6,.43,.08)
box(porcelain,64,14.35,1.46,1.2,6,2.6,.1)
for y in [11.64,17.06]:box(porcelain,65.85,y,1.45,4.96,.61,2.77,.06)
for i in range(4):
    box(silver,66,12.85+i,1.4,3.6,.35,.31)
    box(tin,63.13,12.85+i,.32,1.4,.44,.37)
female_header(18.796,50.8,['SCL','SDA','AREF','GND','13','12','~11','~10','~9','8'])
female_header(45.72,50.8,['7','~6','~5','4','~3','2','TX 1','RX 0'])
female_header(27.94,2.54,['','IOREF','RESET','3.3V','5V','GND','GND','VIN'])
female_header(50.8,2.54,['A'+str(i) for i in range(6)])
p.part='Legend'
for x,y,text,h in [(18.796,47,'SCL',1.12),(21.336,47,'SDA',1.12),(17.78,5.02,'OFF',1),(20.32,5.02,'GND',1),(22.86,5.02,'VRTC',.94)]:
    label(text,x,y,.09,h,silk,pi/2)
for x,y,w,h,text,size in [(49,43.9,18,1.62,'DIGITAL  (PWM~)',1.32),(43,8.7,7,1.51,'POWER',1.2),(55.5,8.7,11,1.51,'ANALOG IN',1.22),(32.7,33.15,6.2,2.7,'UNO',1.89),(37.63,33.15,3.65,2.7,'R4',1.75),(32.73,30.31,6.3,2.71,'WiFi',1.81),(41.91,5,5.06,2.01,'GND',1.14)]:
    box(silk,x,y,.063,w,h,.021)
    if text in ('R4','WiFi'):box(mask,x,y,.077,w-.29,h-.29,.024)
    label(text,x,y,.111,size,silk if text in ('R4','WiFi') else mask)
for x,y,txt,size in [(6.35,45.1,'RESET',1.34),(64.8,32.87,'ICSP',1.19),(63.23,37.63,'ON',1.19),(23.65,36.57,'TX',1.21),(23.65,34.29,'RX',1.21),(24.1,42.16,'L',1.22),(34.44,36.75,'ARDUINO',1.67)]:
    label(txt,x,y,.108,size)
for x in [32.38,36.53]:
    ring(silk,x,40.31,.09,2.27,1.57,.04,n=40)
    box(silk,x,40.31,.091,1.89,.37,.04)
box(silk,36.53,40.31,.091,.37,1.89,.04)
for x,y,w,d in [(41.1,44.94,46,.11),(45.4,7.66,38,.12),(32.91,18.95,.14,17.86),(59.1,18.95,.14,17.86),(46,27.9,26.3,.14),(46,10,26.3,.14)]:
    box(silk,x,y,.083,w,d,.026)
objects=[plate]+p.commit()
finish(objects,mask,.067,73,shadows=shadows)
for material,strength,pitch in [(steel,.22,6),(rf,.16,5),(epoxy,.21,7),(plastic,.17,9),(tin,.22,6)]:
    finish(objects,material,strength,pitch,2.5 if material==rf else 1)
p.export('arduino-uno-r4-wifi',objects,copyright=credit)
view,floor=p.studio(670,10)
floor.hide_render=True
p.scene.render.film_transparent=True
p.scene.render.image_settings.color_mode='RGBA'
image=p.root.parent/'public'/'parts'/'unoWifi.png'
p.render(objects,view,floor,(-.55,-1,1.64),.95,image)
copyfile(image,p.out/'arduino-uno-r4-wifi.png')
