"""Fine-scale procedural finishes, baked into the exported GLB with planar UVs."""
import numpy as np
from buzzers import bpy

def finish(objects, material, strength=.07, pitch=12, aspect=1, shadows=None):
    for obj in objects:
        if obj.data.materials[0]!=material:continue
        mesh=obj.data
        layer=mesh.uv_layers.new()
        for i,loop in enumerate(mesh.loops):
            u,v,w=mesh.vertices[loop.vertex_index].co
            layer.data[i].uv=((u+.68*w)/pitch,(v+.45*w)*aspect/pitch)
    if material.node_tree.nodes.get('Image Texture'):return
    rng=np.random.default_rng(74)
    n=512 if shadows else 128
    y,x=np.indices((n,n),dtype=np.float32)/n
    grain=1+rng.normal(0,strength,(n,n))
    grain+=rng.normal(0,.45*strength,(n,1))
    if shadows:
        # Soft contact occlusion around populated areas of the PCB.
        for u,v,w,h in shadows:
            r=np.maximum(abs(x*pitch-u)-w/2,0)**2+np.maximum(abs(y*pitch-v)-h/2,0)**2
            grain*=1-.49*np.exp(-r/1.45)
    pixels=np.ones((n,n,4),dtype=np.float32)
    pixels[:,:,:3]=np.clip(grain[:,:,None]*material.diffuse_color[:3],0,1)
    image=bpy.data.images.new(material.name+' grain',width=n,height=n,alpha=False)
    image.pixels.foreach_set(np.where(pixels>.0031308,1.055*pixels**(1/2.4)-.055,12.92*pixels).flatten())
    image.pack()
    tree=material.node_tree
    tex=tree.nodes.new('ShaderNodeTexImage')
    tex.image=image
    tree.links.new(tex.outputs['Color'],tree.nodes.get('Principled BSDF').inputs['Base Color'])
