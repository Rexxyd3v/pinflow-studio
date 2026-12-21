"""Run Python 3.11 with bpy 4.3, numpy and the Arduino A000067 CAD zip.
3D adaptation of Arduino MEGA2560 Rev3e, CC BY-SA 4.0. Dimensions in mm.
https://docs.arduino.cc/hardware/mega-2560/ (CAD Files)
"""
from math import pi,cos,sin
from shutil import copyfile
import uno_r3 as pcb
from uno_r3 import (p,box,ring,cyl,label,prism,arc,mask,silk,plastic,epoxy,
                    recess,bright,steel,tin,print_ink,add,V,female_header)
from finishes import finish

credit=('Arduino MEGA2560 Rev3e by Arduino, https://docs.arduino.cc/hardware/mega-2560/ '
        'adapted into a 3D model for PinFlow Studio, CC BY-SA 4.0 '
        'https://creativecommons.org/licenses/by-sa/4.0/')

def components(name,package,x,y,a,pads):
    if package=='TQFP100':
        p.part='ATmega2560-16AU'
        box(epoxy,x,y,.91,14,14,1.44,.20)
        cyl(recess,x-5.72,y+5.72,1.64,.39,.024,n=24)
        for row,text in enumerate(['ATMEL','ATMEGA2560','16AU','AU']):
            label(text,x,y+1.58-1.04*row,1.65,.76 if row else .9,print_ink)
        # Each lead follows its own land, including the formed shoulder and toe.
        for u,v,w,h in pads:
            lat=abs(u-x)>abs(v-y)
            sign=1 if (u-x if lat else v-y)>0 else -1
            profile=[(6.84,.88),(7.10,.88),(7.21,.82),(7.24,.72),
                     (7.30,.37),(7.34,.29),(7.44,.25),(7.94,.25)]
            strips=[]
            for j,(offset,z) in enumerate(profile):
                q=V(profile[min(j+1,7)])-V(profile[max(j-1,0)])
                dx,dz=V((-q.y,q.x)).normalized()*.077
                strip=[]
                for side,t in [(-1,-1),(1,-1),(1,1),(-1,1)]:
                    c=sign*(offset+dx*t)
                    strip.append((x+c,v+sign*side*.125,z+dz*t) if lat else
                                 (u-sign*side*.125,y+c,z+dz*t))
                strips.append(strip)
            p.rings(bright,strips,smooth=False)
    elif name=='Y2':
        pcb.crystal(x,y)
        label('16.000',x,y,2.68,.75,print_ink)
    elif name=='Y1':
        box(steel,x,y,.65,1.32,3.17,.95,.14)
    elif name in ('IC1','IC4','IC6','IC7'):
        pcb.surface_part({'IC1':'U1','IC4':'U3','IC6':'U2','IC7':'U5'}[name],package,x,y,a,pads)
    else:return False
    return True

def headers():
    female_header(18.796,50.8,['SCL','SDA','AREF','GND']+['~'+str(n) for n in range(13,7,-1)])
    female_header(45.72,50.8,['~'+str(n) for n in range(7,1,-1)]+['TX→1','RX←0'])
    female_header(68.58,50.8,['TX3 14','RX3 15','TX2 16','RX2 17','TX1 18','RX1 19','SDA 20','SCL 21'])
    female_header(27.94,2.54,['','IOREF','RESET','3.3V','5V','GND','GND','VIN'])
    for base,x in [(0,50.8),(8,73.66)]:
        female_header(x,2.54,['A'+str(i) for i in range(base,base+8)])
    for i in range(18):
        y=50.8-2.54*i
        female_header(93.98,y,['',''])
        if 0<i<17:
            label(str(20+2*i),91.26,y,.088,1.36)
            label(str(21+2*i),99.61 if y<38 else 98.27,y,.088,1.26 if y<38 else .92)
    p.part='Legend'
    for text,x,y,h in [('5V',91.25,50.8,1.21),('GND',89.94,7.62,1.01),
                       ('ARDUINO.CC',37,41.2,1.56),('RESET',6,52.64,.91),
                       ('2560',84.46,20.67,1.09),('ON',76.2,34.8,1.17),
                       ('L',25.68,42.15,1.1),('TX',25.5,36.58,1.15),('RX',25.5,34.29,1.15),
                       ('SCL',18.796,52.7,.77),('SDA',21.336,52.7,.77)]:
        label(text,x,y,.086,h)
    label('ICSP',68.44,28,.09,.91,a=pi/2)
    for x,y,w,h,text,size in [(57.9,43.7,8,1.7,'PWM',1.26),(68.2,41.76,15.3,1.69,'COMMUNICATION',1.12),
                              (42,9.36,7,1.66,'POWER',1.19),(53.9,9.36,11.28,1.66,'ANALOG IN',1.16),
                              (41.91,5.97,4.93,3.27,'GND',1.13),(81.65,17.84,11.28,4.01,'MEGA',2.65)]:
        box(silk,x,y,.062,w,h,.025)
        label(text,x,y,.097,size,mask)
    for x,y,w,h in [(27.05,10.22,35,.18),(68.71,10.22,48,.18),(53.48,44.63,74,.16),
                     (75,42.7,29,.18),(89.62,26.02,.17,33.07),(62.27,15.13,20,.16)]:
        box(silk,x,y,.07,w,h,.02)
    box(silk,88.69,14.81,.064,1.68,9.13,.024)
    label('DIGITAL',88.69,14.81,.097,1.21,mask,pi/2)
    label('ARDUINO',66.66,12.62,.087,2.04)
    def loop(t):
        return V((66.55+7.31*cos(t)/(1+.77*sin(t)**2),17.92+8.14*sin(t)*cos(t)/(1+.77*sin(t)**2),.088+.014*sin(t)))
    for i in range(160):
        edge=[]
        for j in (i,i+1):
            t=j*pi/80
            v=(loop(t+.001)-loop(t-.001)).normalized()
            n=V((-v.y,v.x,0))*.61
            edge.extend([tuple(loop(t)-n),tuple(loop(t)+n)])
        add(silk,edge,[(0,2,3,1)])
    for x in (62.45,70.65):box(silk,x,17.92,.081,2.55,.57,.019)
    box(silk,70.65,17.92,.081,.57,2.55,.019)
    ring(silk,73.91,21.26,.08,.83,.68,.022,n=28)
    label('R',73.91,21.26,.092,.82)

def generate():
    pcb.board=pcb.load_cad('mega-cad.zip','A000067-cad-files/MEGA2560_Rev3e.brd')
    plate=pcb.pcb(33.02)
    pcb.routes()
    pcb.connectors()
    pcb.populate(components)
    headers()
    objs=[plate]+p.commit()
    finish(objs,mask,.055,106,shadows=[
        (4,38.1,10,12),(5,8.4,13,9),(6.2,49,6,5.6),(52,50.8,70.3,2.6),
        (59.69,2.54,66,2.6),(50.8,28.35,14,14),(65,28,5.1,7.6),(18.3,46.23,7.6,5.1),
        (22,9,13,6.8),(20,35,5,5),(18.4,26,10,4.5),(95.25,29.21,5.1,45.72)])
    for material,strength,pitch in [(steel,.35,7),(bright,.23,7),(epoxy,.22,6),(plastic,.17,8),(tin,.2,6)]:
        finish(objs,material,strength,pitch,1.65 if material==steel else 1)
    p.export('arduino-mega-2560-r3',objs,copyright=credit)
    view,floor=p.studio(620,10)
    floor.hide_render=True
    p.scene.render.film_transparent=True
    p.scene.render.image_settings.color_mode='RGBA'
    p.render(objs,view,floor,(-.55,-1,1.64),.97,p.root.parent/'public'/'parts'/'mega.png')
    copyfile(p.root.parent/'public'/'parts'/'mega.png', p.out/'arduino-mega-2560-r3.png')

if __name__=='__main__':generate()
