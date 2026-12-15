"""Generate the photo-style 103 trimmer in mm with Python 3.11 and bpy 4.3.

Use the 3386P terminal grid and T knob envelope. The print, lead length,
molding details and arrow are approximated from the supplied product photo.
"""
import sys
sys.dont_write_bytecode = True
import buzzers as p
from buzzers import bpy, scene, sin, cos, pi, add, box, mat, cyl, ring, rings, lathe, Matrix

p.part='Housing'
blue=mat('Cobalt nylon','0059A1',0,.51)
dial=mat('Blue rotor','0063B0',0,.48)
shade=mat('Recess','003370',0,.54)
tin=mat('Tinned leads','D7D3C9',.74,.34)
ink=mat('Stamped ink','0D1722',0,.68)
# Short feet at the corners of the square molding.
box(blue,0,0,2.535,9.53,9.53,4.47,.062)
for x in (-4.44,4.44):
    for y in (-4.44,4.44):
        box(blue,x,y,.19,.65,.65,.38,.038)
box(shade,0,0,.295,8.73,8.73,.06,.02)
for x,y in [(-2.54,0),(0,2.54),(2.54,0)]:
    cyl(tin,x,y,-3.03,.243,6.76,b=.04,n=24)
    cyl(tin,x,y,.24,.46,.14,b=.055,n=32)

# Wide, right-aligned dot matrix batch stamp. Each row faces the front (-Y).
glyphs={
    'P':[30,17,17,30,16,16,16], '1':[4,12,4,4,4,4,14],
    '0':[14,17,17,17,17,17,14], '3':[30,1,1,14,1,1,30],
    '9':[14,17,17,15,1,1,14]
}
def stamp(text,z):
    for j,char in enumerate(text):
        if char==' ': continue
        for i,bits in enumerate(glyphs[char]):
            for k in range(5):
                if bits & (16>>k):
                    x=2.93-(len(text)-1-j)*1.12+(k-4)*.198
                    h=z+(3-i)*.17
                    add(ink,[(x+u,-4.783,h+v) for u,v in
                        [(-.097,-.083),(.097,-.083),(.097,.083),(-.097,.083)]],[(0,1,2,3)])
stamp('P 103',3.14)
stamp('3903',1.39)
cyl(shade,0,0,4.79,4.17,.09,b=.04)
p.part='Rotor'
# Tapered flutes with a narrow flat on the crest.
rings(dial,[[(r*cos(a),r*sin(a),z)
    for i in range(60) for t,dr in [(0,0),(.22,.16),(.51,.16),(.83,0)]
    for a in [(i+t)*pi/30] for r in [base+dr]]
    for z,base in [(4.82,3.94),(4.9,4.03),(9.03,3.59),(9.15,3.48)]],smooth=False)
# Build a continuous recessed drive pocket. Both contours are counterclockwise.
from mathutils.geometry import tessellate_polygon
from mathutils import Vector
def circle(r,z):
    return [(r*cos(i*pi/48),r*sin(i*pi/48),z) for i in range(96)]

rings(dial,[circle(r,z) for z,r in [(9.14,3.49),(9.24,3.48),(10.24,3.37),
    (10.37,3.3),(10.41,3.23),(10.41,3.04),(10.38,2.98),(10.27,2.94)]],caps=False)
arrow=[(-2.84,0),(-1.38,-1.39),(-1.38,-.54),(2.74,-.54),
       (2.74,.54),(-1.38,.54),(-1.38,1.39)]
def pocket(z,scale):
    return [(x*scale,y*scale,z) for x,y in reversed(arrow)]

outer=circle(2.94,10.27)
inner=pocket(10.27,1.018)
def face(m,loops):
    vertices=[v for loop in loops for v in loop]
    triangles=tessellate_polygon([[Vector(v) for v in loop] for loop in loops])
    faces=[]
    for a,b,c in triangles:
        u,v,w=(Vector(vertices[i]) for i in (a,b,c))
        faces.append((a,b,c) if (v-u).cross(w-u).z>0 else (a,c,b))
    add(m,vertices,faces)

face(dial,[outer,inner])
rings(dial,[pocket(9.22,1),pocket(10.21,1),inner],caps=False,smooth=False)
face(shade,[list(reversed(pocket(9.22,1)))])
for side in (1,-1):
    ring(dial,0,side*1.96,10.284,.388,.335,.037,n=36)
objs=p.commit()
for obj in objs:
    if obj.name.startswith('Rotor'):
        obj.data.transform(Matrix.Rotation(-pi*.28,4,'Z'))
p.export('trimmer-103',objs)
view,floor=p.studio(560,12)
for light in bpy.data.lights:
    light.energy*=.73
for material in [blue,dial]:
    material.node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value=.21

def copy_pose(matrix):
    result=[]
    for obj in objs:
        clone=obj.copy()
        clone.data=obj.data.copy()
        clone.data.transform(matrix)
        scene.collection.objects.link(clone)
        result.append(clone)
    return result

# Reference comparison and catalogue thumbnail both use the exported meshes.
poses=copy_pose(Matrix.Translation((-6.3,0,0)))
poses+=copy_pose(Matrix.Translation((8.2,.8,.11)) @ Matrix.Rotation(-pi/6,4,'Z')
                 @ Matrix.Rotation(pi,4,'Z') @ Matrix.Rotation(-pi/2,4,'X'))
for obj in poses: obj.hide_render=True
p.render(objs,view,floor,(.058,-1,.81),.90,p.out/'trimmer-103.png')
for obj in poses: obj.hide_render=False
scene.render.resolution_x=880
scene.render.resolution_y=686
floor.hide_render=True
scene.render.film_transparent=True
preview=p.out.parent/'docs'/'screenshots'
preview.mkdir(parents=True,exist_ok=True)
p.render(poses,view,floor,(.058,-1,.81),.91,preview/'trimmer-103.png')
