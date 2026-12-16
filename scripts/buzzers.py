"""Generate both two-pin buzzers. Run with Python 3.11, bpy 4.3 and numpy.
Dimensions in mm, case bottom at Z=0. Reference profiles: Hunston MB1295-23S5P
and HandsOnTech EMH1046. The underside details are illustrative.
"""
import sys
from pathlib import Path
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent/'.verification'/'blender'))
import bpy, bmesh
from math import sin,cos,pi
from mathutils import Vector as V, Matrix
from functools import lru_cache
out = root.parent/'PinFlow-3D'
out.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
def linear(h):
    return tuple(((v/255+.055)/1.055)**2.4 if v>10 else v/3294.6 for v in bytes.fromhex(h))+(1,)
def mat(name,h,metal=0,rough=.35):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=linear(h)
    p.inputs['Metallic'].default_value=metal
    p.inputs['Roughness'].default_value=rough
    m.diffuse_color=linear(h)
    m.metallic=metal
    m.roughness=rough
    return m

# Build batched meshes per finish, in millimetres.
groups={}
part=''
def add(material,vs,fs,smooth=False):
    key=(part,material)
    vertices,faces,smoothflags=groups.setdefault(key,([],[],[]))
    i=len(vertices)
    vertices.extend(vs)
    faces.extend(tuple(i+j for j in f) for f in fs)
    smoothflags.extend([smooth]*len(fs) if isinstance(smooth,bool) else smooth)

@lru_cache(None)
def cubegeo(w,d,h,r):
    bm=bmesh.new()
    bmesh.ops.create_cube(bm,size=1)
    for v in bm.verts: v.co=V((v.co.x*w,v.co.y*d,v.co.z*h))
    if r:
        bmesh.ops.bevel(bm,geom=list(bm.edges),offset=min(r,min(w,d,h)*.47),segments=3,affect='EDGES',profile=.5)
    bm.verts.index_update()
    vs=[tuple(v.co) for v in bm.verts]
    fs=[tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return vs,fs
def box(m,x,y,z,w,d,h,r=.0,a=0):
    vs,fs=cubegeo(w,d,h,r)
    c,s=cos(a),sin(a)
    add(m,[(x+c*u-s*v,y+s*u+c*v,z+t) for u,v,t in vs],fs)

def rings(m,coords,closed=False,caps=True,smooth=True):
    n=len(coords[0])
    l=len(coords)
    vs=[p for row in coords for p in row]
    fs=[]
    for k in range(l if closed else l-1):
        i=k*n; j=((k+1)%l)*n
        for q in range(n):
            b=(q+1)%n
            fs.append((i+q,i+b,j+b,j+q))
    flags=[smooth]*len(fs)
    if caps and not closed:
        fs += [tuple(reversed(range(n))),tuple(range((l-1)*n,l*n))]
        flags += [False,False]
    add(m,vs,fs,flags)

def lathe(m,c,profile,n=64,axis='z',closed=False,caps=True,smooth=True):
    x,y,z=c
    rows=[]
    for t,r in profile:
        row=[]
        for i in range(n):
            a=i*2*pi/n
            u=r*cos(a);v=r*sin(a)
            row.append((x+u,y+v,z+t) if axis=='z' else (x+t,y+u,z+v))
        rows.append(row)
    rings(m,rows,closed,caps,smooth)
def cyl(m,x,y,z,r,h,axis='z',b=0,n=48):
    t=h/2
    prof=[(-t,r),(t,r)] if not b else [(-t,r-b),(-t+b*.3,r-b*.3),(-t+b,r),(t-b,r),(t-b*.3,r-b*.3),(t,r-b)]
    lathe(m,(x,y,z),prof,n,axis)
def ring(m,x,y,z,r,inner,h,axis='z',n=64):
    lathe(m,(x,y,z),[(-h/2,r),(h/2,r),(h/2,inner),(-h/2,inner)],n,axis,True,smooth=False)
def mesh_obj(name,v,f,m,flags=None):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(v,[],f)
    mesh.materials.append(m)
    if flags:mesh.polygons.foreach_set('use_smooth',flags)
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(obj)
    return obj

def commit():
    result=[]
    for (section,m),(vs,fs,flags) in groups.items():
        if not vs:continue
        obj=mesh_obj(section+' / '+m.name,vs,fs,m,flags)
        result.append(obj)
    groups.clear()
    return result

def export(name,objs,*,copyright=''):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objs:
        obj.select_set(True)
        obj.scale=(.001,)*3
    bpy.ops.export_scene.gltf(filepath=str(out/(name+'.glb')),use_selection=True,export_format='GLB',export_yup=True,export_animations=False,export_cameras=False,export_lights=False,export_extras=True,export_copyright=copyright)
    for obj in objs: obj.scale=(1,1,1)

def studio(width,samples):
    scene.render.engine='CYCLES'
    scene.cycles.samples=samples
    scene.cycles.use_denoising=True
    scene.cycles.max_bounces=8
    scene.cycles.transmission_bounces=6
    scene.render.resolution_x=width
    scene.render.resolution_y=round(width*.78)
    scene.render.resolution_percentage=100
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Very High Contrast'
    scene.world=bpy.data.worlds.new('Soft studio')
    scene.world.use_nodes=True
    world=scene.world.node_tree.nodes['Background']
    world.inputs['Color'].default_value=(.73,.79,.88,1)
    world.inputs[1].default_value=.41
    def light(x,y,z,size,energy,tint,aspect=1):
        data=bpy.data.lights.new('Softbox','AREA')
        data.energy=energy
        data.color=tint
        data.shape='RECTANGLE';data.size=size;data.size_y=aspect*size
        obj=bpy.data.objects.new('Studio softbox',data)
        scene.collection.objects.link(obj)
        obj.location=(x,y,z)
        obj.rotation_euler=(-obj.location).to_track_quat('-Z','Y').to_euler()
    light(-58,-45,105,74,153000,(1,.96,.9),.68)
    light(68,35,78,58,103000,(.85,.92,1),.25)
    light(-40,50,45,33,65000,(1,1,1),1.7)
    light(40,-48,24,18,19000,(.92,.96,1),1.8)
    camera=bpy.data.cameras.new('Product view')
    view=bpy.data.objects.new('Camera',camera)
    scene.collection.objects.link(view);scene.camera=view
    camera.type='ORTHO';camera.ortho_scale=100
    camera.clip_end=5000
    floor=mesh_obj('Ground',[(-1000,-1000,0),(1000,-1000,0),(1000,1000,0),(-1000,1000,0)],[(0,1,2,3)],mat('Studio grey','DDE2E6',0,.64))
    return view,floor

def render(objs,view,floor,direction,fill,path):
    import numpy as np
    view.rotation_euler=(-V(direction)).to_track_quat('-Z','Y').to_euler()
    view.location=V(direction).normalized()*235
    rotation=view.rotation_euler.to_matrix()
    clouds=[]
    for obj in objs:
        vs=np.empty(len(obj.data.vertices)*3,dtype=np.float32)
        obj.data.vertices.foreach_get('co',vs)
        clouds.append(vs.reshape((-1,3)))
    pts=np.vstack(clouds)
    projected=pts@np.array(rotation)
    center=V((projected.max(axis=0)+projected.min(axis=0))/2)
    span=np.ptp(projected,axis=0)
    scale=100*fill/max(span[0],span[1]/.78)
    offset=-(rotation@center)*scale
    for obj in objs:
        obj.location=offset
        obj.scale=(scale,)*3
    floor.location.z=pts[:,2].min()*scale+offset.z-.015
    scene.render.filepath=str(path)
    bpy.ops.render.render(write_still=True)
    for obj in objs:bpy.data.objects.remove(obj,do_unlink=True)


shell=mat('Satin black ABS','19191D',0,.32)
cap=mat('Textured lid','202024',0,.48)
edge=mat('Injection seam','101015',0,.27)
inside=mat('Acoustic cavity','050507',0,.74)
mold=mat('Moulded polarity','37373D',0,.34)
tin=mat('Tin plated leads','C3C5C6',.84,.23)
mask=mat('Green solder mask','096939',.12,.32)
track=mat('Covered traces','26874A',.27,.33)
pad=mat('Solder fillet','B3B2AA',.78,.28)
copper=mat('Copper test pads','BE8144',.7,.26)
def buzzer(active):
    global part
    part='Active' if active else 'Passive'
    h=9.5 if active else 8.5
    split=3.1 if active else 2.4
    # Circular bore, recessed diaphragm and radiused rim. Keep the underside open.
    lathe(shell,(0,0,0),[(0,5.82),(.04,5.94),(.15,6),(split-.14,6),
        (split-.05,5.94),(split,5.86),(split+.11,5.86),(split+.16,5.99),
        (split+.28,6),(h-.22,6),(h-.1,5.97),(h-.03,5.9),(h,5.78),
        (h,5.67),(h-.62,5.67),(.25,5.53),(0,5.53)],96,closed=True)
    ring(edge,0,0,split+.06,5.89,5.85,.09,n=96)
    lathe(cap,(0,0,0),[(h-.54,5.8),(h,5.8),(h,5.7),(h,1.22),(h,1.14),
        (h-.045,1.06),(h-.12,1.02),(h-.54,1.02)],96,closed=True)
    cyl(inside,0,0,h-1.1,5.74,1.08,n=72)
    # Slightly raised polarity boss over the longer, positive terminal.
    ring(mold,-3.81,0,h+.024,1.13,1.04,.055)
    box(mold,-3.81,0,h+.055,1.48,.23,.115,.04)
    for y in (-.43,.43): box(mold,-3.81,y,h+.055,.23,.63,.115,.04)
    cyl(edge if active else mask,0,0,.9,5.64,.6,n=80)
    if not active:
        for sign in [-1,1]:
            box(track,sign*2.38,0,.58,2.9,1.18,.05)
            box(track,sign*1.1,sign*1.95,.58,.79,4,.05)
            box(pad,sign*3.81,0,.54,2.18,2.32,.14,.06)
            box(copper,sign*1.1,sign*4.25,.53,1.18,.6,.12,.04)
            for i in range(3):
                cyl(copper,sign*(2.2+i*.68),sign*2.7,.54,.19,.14,n=18)
    for sign in [-1,1]:
        x=sign*3.81
        lathe(edge if active else pad,(x,0,0),[(-.06,.32),(.05,.42),(.31,.59),(.49,.96),(.61,.99)],40)
        length=5.8 if sign<0 else 4.6
        cyl(tin,x,0,(.5-length)/2,.30,length+.5,b=.07,n=32)
    return commit()

if __name__=='__main__':
    view,floor=studio(640,16)
    for active in [True,False]:
        name='buzzer-active' if active else 'buzzer-passive'
        objs=buzzer(active)
        export(name,objs)
        render(objs,view,floor,(.42,-1,.71),.88,out/(name+'.png'))

    # Separate inspection view of the recessed passive PCB and solder fillets.
    underside=buzzer(False)
    for obj in underside:
        obj.data.transform(Matrix.Rotation(pi,4,'X'))
    preview=out.parent/'docs'/'screenshots'
    preview.mkdir(parents=True,exist_ok=True)
    render(underside,view,floor,(.32,-1,1.1),.88,preview/'buzzer-passive-back.png')
