"""PinFlow removable storage and miniature speaker. Dimensions in millimetres."""
from car_parts import sheet, oval, circle
from power_parts import (p, mat, box, cyl, ring, lathe, label, wire, finish, silver,
                         steel, gold, absblack, rubber, silk, ceramic, red, pi, cos, sin)

mask=mat('Azure solder mask','085286',.11,.43)
track=mat('Etched tracks','072F55',.1,.5)
tin=mat('Folded nickel shell','C2C3C2',.64,.31)
graphite=mat('Card graphite','323339',.03,.55)
edge=mat('Injection seam','1C1E23',.05,.39)
cone=mat('Aluminized PET diaphragm','E9E7E5',.34,.23)
rim=mat('Suspension','29282A',0,.52)
ink=mat('Laser marking','999897',.1,.52)
contact=mat('Contact plating','E4BC64',.6,.29)

def speaker():
    p.part='ABS enclosure'
    box(absblack,0,0,6.85,25,25,13.7,.65)
    box(edge,0,0,1.1,25.18,25.18,1,.23)
    for s in (-1,1):
        x=s*15
        sheet(oval(x,0,8.4,8.4,4.1),[circle(x,0,1.62)],1.25,2.3,absblack,edge)
        ring(edge,x,0,3.6,2.96,1.62,.23)
        for t in (-1,1):box(absblack,s*13.2,t*3.47,2.37,3.6,1.36,2.3,.26)
    sheet(oval(0,0,25.2,25.2,.8),[circle(0,0,10.69,96)],13.7,1.1,absblack,edge)
    lathe(edge,(0,0,0),[(13.72,10.65),(14.72,10.65),(14.87,10.5),(14.87,10.1),(14.72,9.95),(13.72,9.95)],96,closed=True)
    p.part='Driver'
    lathe(rim,(0,0,0),[(13.7,10.07),(14.25,9.87),(14.44,9.58),(14.56,9.05),(14.43,8.54),(14.05,8.1),(13.86,7.81)],96)
    lathe(cone,(0,0,0),[(13.93+1.44*cos(i*pi/48),7.94*sin(i*pi/48)) for i in range(24,0,-1)],96)
    p.part='Pair'
    box(edge,0,-12.56,6,4.1,1,2.5,.48)
    for s,m in [(-1,red),(1,absblack)]:
        wire(m,[(s*(.69+.58*i/24)+2.1*sin(pi*i/24)**2,-12.7-10*i/24,6-3.9*(1-cos(i*pi/24))/2) for i in range(25)],.63,16)
        box(edge,s*1.27,-24.3,2.1,2.5,4.6,2.5,.18)
        box(steel,s*1.27,-24.5,3.36,1.08,1.57,.04)
        box(silver,s*1.27,-28.1,2.1,.59,3.3,.59,.08)
        label('+' if s<0 else '–',s*1.27,-22.97,3.39,.88)

def card():
    p.part='Piflow microSD'
    profile=[(-7.5,-4.85),(-7.3,-5.28),(-6.94,-5.5),(-2.3,-5.5),(-1.73,-4.89),
             (-.88,-4.89),(-.69,-5.06),(-.69,-5.5),(.65,-5.5),(1.92,-4.18),
             (6.94,-4.18),(7.38,-3.94),(7.5,-3.44),(7.5,4.77),(7.32,5.25),
             (6.93,5.5),(-6.97,5.5),(-7.36,5.33),(-7.5,4.95)]
    sheet(profile,[],.06,.88,graphite,edge)
    box(edge,-6.51,0,.97,.26,10.55,.12,.056)
    box(graphite,-6.94,0,.977,.55,10.02,.17,.075)
    for i in range(8):
        y=4.28-i*1.1
        w=3.67 if i in (3,5) else 3.36
        box(edge,5.17,y,.055,4.2,1.04,.06)
        box(contact,7.08-w/2,y,.031,w,.82,.06,.028)
    label('Piflow',-1.51,3.14,.958,2.44)
    label('4 GB',-3.54,.58,.958,1.51)
    label('micro',3.44,.32,.958,1.46)
    label('SD',3.45,-1.13,.958,1.58)
    box(silk,3.47,-2.62,.952,4.26,1.09,.02,.009)
    label('H C',3.48,-2.61,.983,.92,graphite)
    label('PF04G  A1',-3.52,-2.94,.952,.53,ink)
    sheet([(4.92,2.42),(6.24,3.17),(4.92,3.92)],[],.948,.02,silk,silk)

def module():
    p.part='SPI breakout'
    holes=[circle(x,y,1.13) for x in (-18.95,18.95) for y in (-9.93,9.93)]
    sheet(oval(0,0,42,24,1.25),holes,.07,1.52,mask,track)
    for x in (-18.95,18.95):
        for y in (-9.93,9.93):
            ring(steel,x,y,.835,1.29,1.13,1.54)
            ring(track,x,y,1.61,1.62,1.27,.045)
    def route(*pts):
        wire(track,[(x,y,1.577) for x,y in pts],.121,8)
    for i in range(4):
        y=6.35-i*2.54
        route((18.75,y),(13-i*.48,y),(11-i*.48,y-.88),(6.4,y-.88),(4.44,y+1.08))
        route((-4.9,5.03-i*1.19),(-2+i*.48,5.03-i*1.19),(1+i*.48,2.03-i*1.19),(11,2.03-i*1.19))
    route((18.75,-6.35),(16.1,-6.35),(13.3,-9.15),(9.1,-9.15),(6.9,-6.95))
    route((-6,-2.8),(-1,-2.8),(1.9,-5.7),(6.9,-5.7))
    for x,y in [(-5,8.5),(-4,2),(-1,-4),(12,-6),(-16,-9.5),(13,4),(10,-1.7)]:
        ring(steel,x,y,1.613,.34,.18,.048)
        cyl(track,x,y,1.61,.18,.04)
    p.part='Right angle header'
    for i,name in enumerate(['CS','SCK','MOSI','MISO','VCC','GND']):
        y=6.35-2.54*i
        box(absblack,19.8,y,2.89,2.43,2.51,2.5,.26)
        box(tin,23.03,y,2.89,9.46,.64,.64,.08)
        box(tin,18.53,y,1.6,.64,.64,3.18,.08)
        cyl(silver,18.53,y,.11,.83,.25,b=.1)
        label(name,15.56,y,1.71,1.07)
    p.part='Socket'
    box(edge,-12.81,0,1.85,14.8,14.39,.5,.2)
    for i in range(8):
        y=4.28-i*1.1
        box(contact,-8.99,y,2.127,6.82,.47,.08,.036)
        box(silver,-5.39,y,1.78,1.58,.67,.32,.14)
    for s in (-1,1):
        box(edge,-12.65,s*6.38,2.66,14.45,1.49,1.52,.11)
        box(tin,-12.46,s*7.34,2.66,14.5,.25,1.82,.094)
        for x in [-17.3,-6.45]:
            box(steel,x,s*7.73,1.81,1.47,1.34,.34,.11)
            box(tin,x,s*7.46,2.65,1.1,.38,1.87,.09)
    box(edge,-5.68,0,2.7,1.15,12.4,1.32,.17)
    lid=[(-20.09,-7.34),(-5.12,-7.34),(-5.12,7.34),(-20.09,7.34),(-20.09,5.31),(-19.56,4.1),(-19.56,-4.1),(-20.09,-5.31)]
    sheet(lid,[oval(-15.6,-6,4.28,1.22,.12),oval(-9.12,6.33,4.5,.76,.13)],3.39,.24,tin,steel)
    for x,y in [(-15.6,-6),(-9.12,6.33)]:
        box(steel,x+.29,y,3.48,3.7,.51,.26,.07)
    box(tin,-19.55,0,3.68,.19,8.12,.18,.075)
    label('→',-19.52,7.99,1.658,1.41)
    p.part='Level converter and supply'
    box(absblack,5.52,7.42,2.54,4.38,5.51,1.73,.21)
    for s in [-1,1]:
        for i in range(8):
            box(tin,5.52+s*2.8,9.69-.65*i,2.08,1.41,.34,.81,.11)
    cyl(rubber,4.04,9.42,3.414,.32,.024)
    label('LVC125',5.53,7.37,3.44,.7,ink,pi/2)
    box(silver,7.66,-3.73,1.87,3.45,3.41,.47,.16)
    box(absblack,7.66,-5.84,2.56,6.5,3.61,1.75,.22)
    for i in [-1,0,1]:
        box(tin,7.66+2.29*i,-8.66,2.04,.83,2.47,.81,.14)
    label('AMS1117',7.66,-5.44,3.454,.82,ink)
    label('3.3',7.66,-6.51,3.454,.61,ink)
    for j,(x,y) in enumerate([(12.37,10.49),(14,-10.16),(.44,-9),(.44,-6.4),(12.37,8.4),(.1,10.24),(.1,8.02),(.1,5.8)]):
        box(silk,x,y,1.634,3.48,1.64,.062,.03)
        box(track,x,y,1.679,3.22,1.37,.052)
        box(ceramic if j<4 else absblack,x,y,2.12,1.66,1.04,.79,.08)
        for s in (-1,1): box(silver,x+s*1.07,y,2.09,.56,1.11,.8,.12)
        label(('C' if j<4 else 'R')+str(j%4+1),x-2.74,y,1.715,.8)
        if j>=4:label('103',x,y,2.53,.41)

if __name__=='__main__':
    camera,floor=p.studio(576,8)
    for name,make,angle in [('mini-speaker',speaker,(.46,-1,1.02)),('piflow-microsd',card,(-.31,-1,2.55)),('microsd-spi',module,(-.47,-1,1.85))]:
        make()
        objs=p.commit()
        for m in (absblack,graphite,edge,mask,tin,steel,cone,rim):
            if any(o.data.materials[0]==m for o in objs):finish(objs,m,.105,5,4 if m==tin else 1)
        p.export(name,objs)
        p.render(objs,camera,floor,angle,.93,p.out/(name+'.png'))

