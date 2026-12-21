"""ESP32-DevKitC V4, WROOM-32U external antenna variant, millimetres.
Board and pin coordinates from Espressif's DevKitC V4 dimensional drawing.
Module per ESP32-WROOM-32D/U datasheet, sec. 8. Run with bpy 4.3 and numpy.
"""
from math import pi, sin, cos
from shutil import copyfile
from esp_boards import (boards, p, mat, box, cyl, ring, label, line, headers, usb,
                        smd, outline, finish, z, tin, resin, steel, silk, red, ink,
                        rubber, absblack, dark, ceramic)

pcb=mat('Graphite solder mask','101117',.10,.52)
trace=mat('Covered copper','22242D',.17,.44)
laminate=mat('Cut FR4','A59B83',.23,.66)
nickel=mat('Brushed nickel RF shield','A39672',.55,.56)
laser=mat('Laser marking','E9E2CD',.1,.74)
fold=mat('Drawn shield skirt','AB9D80',.71,.35)
socket=mat('RF socket collar','C49A58',.67,.32)
spec=boards['wroomU']

def pin_label(side,i,name,x,y):
    title='GND' if name.startswith('GND') else name.removeprefix('IO').removeprefix('S')
    label(title,x-side*1.99,y,z+.044,.74 if len(title)>2 else .83,silk,pi/2)
    # Breakout fan, fanning away from the headers at 45 degrees.
    level=9.1-i*.99
    line(trace,[(x,y),(side*10.95,y),(side*8.5,y+max(-2.45,min(2.45,level-y)))],z+.009,.14)
    ring(tin,x,y,8.982,.87,.43,.04,n=18)

def marking(text,x,y,width,height,t):
    # Centre the actual glyph bounds rather than the font baseline.
    vertices=p.groups.setdefault((p.part,laser),([],[],[]))[0]
    start=len(vertices)
    label(text,0,0,0,1,laser)
    xs,ys,_=zip(*vertices[start:])
    cx,cy=(max(xs)+min(xs))/2,(max(ys)+min(ys))/2
    sx,sy=width/(max(xs)-min(xs)),height/(max(ys)-min(ys))
    vertices[start:]=[(x+(a-cx)*sx,y+(b-cy)*sy,t) for a,b,_ in vertices[start:]]

def can(h):
    # Tangent arcs sharing one pair of datums. The concave radius grows
    # when the lid is inset, keeping the sides of the cutout square.
    left,right,bottom,top=-8.42,8.42,5.21,23.46
    cut_x,cut_y=2.07,20.10
    r,inside=.29,.44
    arcs=[(left+r,bottom+r,r,2,1),(right-r,bottom+r,r,3,1),
          (right-r,cut_y-r,r,0,1),(cut_x+inside,cut_y+inside,inside,3,-1),
          (cut_x-r,top-r,r,0,1),(left+r,top-r,r,1,1)]
    def edge(t,d):
        row=[]
        for x,y,radius,start,sign in arcs:
            for j in range(7):
                a=(start+sign*j/6)*pi/2
                v=radius-sign*d
                row.append((x+v*cos(a),y+v*sin(a),t))
        for i in range(len(arcs)):
            a,b=row[i*7+6],row[(i+1)*7%len(row)]
            assert min(abs(a[0]-b[0]),abs(a[1]-b[1]))<1e-6
        return row

    p.rings(tin,[edge(h,.01),edge(h+.10,.01)],smooth=False)
    p.rings(fold,[edge(h+.10,.08),edge(h+.23,.08),edge(h+.26,.03),
                  edge(h+1.84,.03)],smooth=False)
    p.rings(nickel,[edge(h+1.84,.03),edge(h+1.93,.055),edge(h+2.0,.12),
                    edge(h+2.025,.21)],smooth=False)
    # Corner seams, spot crimps and solder windows on the folded skirt.
    for side in (-1,1):
        for y in (6.5,10.5,14.5,18.3):
            box(nickel,side*8.39,y,h+.54,.08,1.22,.7,.03)
        for x in (2.1,6.9):
            box(nickel,side*x,5.24,h+.51,1.35,.1,.65,.035)
        box(dark,side*8.02,5.224,h+1.04,.12,.04,1.62)
        box(dark,side*8.39,5.63,h+1.04,.04,.12,1.62)
    # Model, regulatory legends and lot code on a single flat laser-etched face.
    t=h+2.047
    marking('ESP32-WROOM-32U',-3.00,21.88,8.94,1.20,t)
    marking('Wi-Fi',-6.12,19.46,2.24,.68,t)
    for j in (-1,1):
        line(laser,[(-7.31,19.46+j*.56),(-4.93,19.46+j*.56)],t,.066)
        line(laser,[(-6.12+j*1.18+.56*cos((k/12-.5)*pi)*j,
                     19.46+.56*sin((k/12-.5)*pi)) for k in range(13)],t,.066)
    for x in (-3.17,-1.94):
        line(laser,[(x+.6*cos(1.41+i*.18),19.46+.6*sin(1.41+i*.18)) for i in range(20)],t,.19)
    line(laser,[(-2.48,19.46),(-1.92,19.46)],t,.18)
    ring(laser,.18,19.46,t,.69,.61,.013,n=26)
    for r in (.19,.38,.56):
        line(laser,[(-.16+r*cos(i*.16),19.19+r*sin(i*.16)) for i in range(11)],t,.073)
    marking('2AC7Z-ESP32WROOM32U',4.43,19.02,6.2,.47,t)
    marking('FCC',-6.87,17.70,1.66,.86,t)
    marking('IC: 21098-ESPWROOM32U',-2.32,17.70,6.84,.48,t)
    ring(laser,2.18,17.70,t,.57,.5,.015,n=24)
    marking('R',2.18,17.7,.49,.56,t)
    marking('211-190532',5.13,17.7,4.02,.55,t)
    marking('MODEL: ESP32-WROOM-32U',-3.08,16.15,8.9,.47,t)
    marking('2.4 GHz Wi-Fi + BT',-4.5,15.03,5.95,.44,t)
    marking('MADE IN CHINA',-5.22,13.96,4.57,.42,t)
    marking('XX0H65',-4.62,9.38,5.47,1.17,t)
    # QR encodes the model and lot only.
    qr=[
        '1111111011000111101111111',
        '1000001000000010001000001',
        '1011101010011100101011101',
        '1011101011010100101011101',
        '1011101011110000101011101',
        '1000001001001100101000001',
        '1111111010101010101111111',
        '0000000001010010000000000',
        '1111001010000110110011101',
        '0110000111000100001101011',
        '1110101010000010101100000',
        '1010010010011100011010111',
        '0000111111010101111000101',
        '0010110111110000110110000',
        '0111111000101010111111010',
        '1000000101001000011001011',
        '0010111101010110111111100',
        '0000000011101111100010100',
        '1111111000111010101011111',
        '1000001000001000100010011',
        '1011101001111100111110010',
        '1011101010001100101100111',
        '1011101010111100011111010',
        '1000001011100001011011100',
        '1111111011001011011100011',
    ]
    # Fine perimeter etch around each adjoining patch of the code.
    pitch=.288
    def filled(i,j):
        return 0<=i<len(qr) and 0<=j<len(qr) and qr[j][i]=='1'
    for j,row in enumerate(qr):
        for i,b in enumerate(row):
            if b!='1':continue
            x,y=-.21+i*pitch,14.19-j*pitch
            for dx,dy in ((0,1),(0,-1),(1,0),(-1,0)):
                if filled(i+dx,j+dy):continue
                u,v=x+dx*pitch*.45,y-dy*pitch*.45
                a,c=(.045,pitch*.538) if dx else (pitch*.538,.045)
                p.add(laser,[(u-a,v-c,t),(u+a,v-c,t),(u+a,v+c,t),(u-a,v+c,t)],[(0,1,2,3)])

def radio():
    # 18 x 19.2 mm module. There is no printed antenna extension on the 32U.
    box(pcb,0,14.31,z+.71,18,19.2,.96,.075)
    for side in (-1,1):
        for i in range(14):
            x,y=side*8.97,22.94-1.27*i
            box(tin,x,y,z+.19,1.69,.81,.33,.043)
            box(resin,side*9.16,y,z+.53,.76,.68,.94,.13)
            box(tin,side*8.74,y,z+1.21,.49,.72,.06)
            cyl(dark,x,y,z+1.244,.17,.02,n=10)
        for i in range(5):
            x=side*(.635+i*1.27)
            box(tin,x,4.49,z+.19,.83,1.54,.35,.04)
            box(resin,x,4.54,z+.58,.65,.89,.9,.11)
            box(tin,x,4.95,z+1.22,.73,.58,.058)
    can(z+1.22)
    x,y,t=6.64,21.86,z+1.24
    # Grounded lands and the black feed strip visible through the open notch.
    box(silk,x,y,t+.18,2.54,2.54,.36,.1)
    box(absblack,4.17,21.46,t+.07,2.15,2.64,.14,.12)
    box(fold,4.21,20.51,t+.16,1.47,.52,.06,.03)
    cyl(rubber,2.52,20.47,t+.11,.39,.14,n=24)
    box(trace,3.79,22.81,t+.08,.87,1.76,.12,.03)
    for side in (-1,1):
        box(tin,x+side*1.23,y,t+.13,.6,2.02,.25,.04)
    box(tin,x,y-1.33,t+.12,.53,.64,.21,.04)
    ring(socket,x,y,t+.63,1.04,.79,.78,n=36)
    ring(socket,x,y,t+1.05,1.06,.82,.11,n=36)
    cyl(ceramic,x,y,t+.5,.78,.35,n=32)
    cyl(tin,x,y,t+.81,.22,.42,b=.07,n=24)
    label('J39',8.51,21.8,t+.03,.57,silk,pi/2)

def regulator():
    # SOT-223 with exposed heat spreader and bent leads.
    x,y=-1.15,-3.03
    outline(x,y,7.36,7.46)
    box(tin,x,y+2.07,z+.22,3.48,2.87,.41,.06)
    box(dark,x,y,z+.98,6.46,3.66,1.68,.16)
    for d in (-2.29,0,2.29):
        box(tin,x+d,y-2.86,z+.128,.93,1.35,.21,.035)
        p.rings(tin,[[(x+d+u,y+v,z+w+r) for u,r in [(-.35,-.1),(.35,-.1),(.35,.1),(-.35,.1)]]
                     for v,w in [(-1.68,.87),(-2.04,.87),(-2.21,.8),(-2.52,.29),(-2.68,.22),(-3.46,.22)]],smooth=False)
    for yy,text in [(y+.48,'AMS1117'),(y-.53,'3.3  H3')]:label(text,x,yy,z+1.84,.64,ink)

def control():
    x,y=0,-13.26
    box(dark,x,y,z+.54,5,5,.93,.105)
    for i in range(-3,4):
        for side in (-1,1):
            box(tin,x+side*2.58,y+i*.65,z+.18,.62,.3,.29,.053)
            box(tin,x+i*.65,y+side*2.58,z+.18,.3,.62,.29,.053)
    cyl(ink,-1.98,y+1.99,z+1.017,.18,.015,n=14)
    for j,text in enumerate(['SILABS','CP2102','DCL00X','1611+']):
        label(text,0,y+1.34-.88*j,z+1.026,.58,ink)
    for side in (-1,1):
        x=side*6.85
        for y in (-3.63,-11.33):
            outline(x,y,3.69,3.53)
            box(absblack,x,y,z+.63,1.53,2.92,1.06,.12)
            for dx,dy in [(-1.16,-.93),(-1.16,.93),(1.16,0)]:
                box(tin,x+dx,y+dy,z+.26,1.02,.57,.42,.07)
            label('J3Y',x,y,z+1.18,.48,ink,pi/2)
        for i in range(3):smd(x+(i-1)*1.38,-7.5,ceramic if side<0 else dark,True)
        for y in (-10.63,-12.97,-15.31):smd(side*3.9,y,dark if y==-12.97 else ceramic,True)
    for x in (-6.92,-4.17,2.27,5.02):smd(x,.17,ceramic)
    for i in range(3):smd(-3.10+3.10*i,-8.42,ceramic if i==0 else dark)
    # Unpopulated matching network pads visible just below the RF module.
    for side in (-1,1):
        for i in range(3):
            box(tin,side*(6.75+i*1.24),3.06,z+.05,.77,2.11,.069,.03)
        smd(side*9.17,-14.87,ceramic,True)
    smd(-7.03,-14.38,red)
    smd(-7.03,-16.02,dark)
    smd(7.09,-14.94,dark)
    box(silk,-7.03,-14.38,z+.536,.91,.68,.045)
    box(red,-7.03,-14.38,z+.58,.52,.46,.05,.022)
    for i in range(3):
        smd(-2.53+2.53*i,-17.01,ceramic if i==1 else dark)

def buttons():
    usb(-22.36,tin)
    for side in (-1,1):
        # Formed spring cutouts and side anchors of the Micro-B receptacle.
        x=side*1.38
        box(steel,x,-22.96,z+3.077,.57,1.21,.105,.035)
        box(rubber,x,-22.42,z+3.09,1.17,.24,.044)
        box(tin,x,-22.66,z+3.14,.57,.32,.086,.03)
        for y in (-23.36,-20.36):
            cyl(tin,side*3.78,y,z+.12,.71,.19,n=20)
            cyl(resin,side*3.78,y,z+.32,.56,.41,b=.14,n=20)
            box(tin,side*3.78,y,z+.56,.24,.78,.51,.07)
    for side in (-1,1):
        x,y=side*7.45,-21.56
        for dx in (-1.11,1.11):
            for dy in (-2.01,2.01): box(tin,x+dx,y+dy,z+.22,.94,1.14,.39,.09)
        box(rubber,x,y,z+.69,3.59,3.89,1.17,.21)
        box(tin,x,y,z+1.32,3.46,3.82,.24,.175)
        for dx in (-1.35,1.35):
            for dy in (-1.5,1.5):cyl(dark,x+dx,y+dy,z+1.45,.16,.065,n=12)
        ring(steel,x,y,z+1.47,1.29,.98,.13,n=28)
        p.part='Reset' if side<0 else 'Boot'
        cyl(dark,x,y,z+1.78,1.015,.8,b=.11,n=32)
        p.part='Body'
        label('EN' if side<0 else 'Boot',x,-18.04,z+.048,.93,silk)

def build():
    p.part='Body'
    w,d=spec['width'],spec['length']
    box(laminate,0,0,9.8,w,d,1.55,.11)
    for h in (9.02,10.58):box(pcb,0,0,h,w-.03,d-.03,.04,.018)
    outline(0,12.92,19.88,21.97)
    for side in (-1,1):
        for i in range(5):
            x=side*(.635+1.27*i)
            line(trace,[(x,4.43),(x,2.42-i*.2),(x+side*3,-.58-i*.2),(x+side*3,-8.9)],z+.009,.135)
            x=side*(9.18-i*.49)
            line(trace,[(x,4.8),(x,-7.9+i*.55),(x-side*3.7,-11.6+i*.55),(x-side*3.7,-15.12)],z+.01,.112)
            line(trace,[(side*12.7,18-2.54*i),(side*8.81,18-2.54*i),(side*(2+i*.44),11.19-2.1*i),(side*(2+i*.44),-9+i*.5),(side*12.7,-19.7+i*.94)],8.99,.155)
            ring(tin,x,-6.1-i*1.87,z+.033,.215,.117,.054,n=12)
            cyl(rubber,x,-6.1-i*1.87,z+.04,.116,.06,n=12)
    headers(spec,pin_label)
    radio()
    regulator()
    control()
    buttons()
    label('ESP32-DevKitC V4',0,0,0,.98,silk,wrap=lambda u,v:(-u,v-3,8.956))
    objects=p.commit()
    for material,amount,pitch,aspect in [(pcb,.19,6,1),(nickel,.132,3.1,1.65),(tin,.11,6,1.4),
        (dark,.14,5,1),(steel,.18,5,2),(resin,.14,6,1),(absblack,.09,6,1)]:
        finish(objects,material,amount,pitch,aspect)
    return objects

if __name__=='__main__':
    objects=build()
    name='esp32-wroom-32u'
    p.export(name,objects)
    camera,floor=p.studio(896,14)
    floor.hide_render=True
    p.scene.render.film_transparent=True
    p.scene.render.image_settings.color_mode='RGBA'
    p.render(objects,camera,floor,(1,-1,1.83),.95,p.out/(name+'.png'))
    copyfile(p.out/(name+'.png'),p.root.parent/'public'/'parts'/'wroomU.png')
