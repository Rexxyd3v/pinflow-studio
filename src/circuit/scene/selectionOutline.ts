import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Render only the selection to a mask. The screen-space border stays the same
// width at every camera zoom and doesn't change shared model materials.
export function createSelectionOutline(renderer:T.WebGLRenderer) {
  const mask=new T.WebGLRenderTarget(1,1,{depthBuffer:false,samples:2});
  const white=new T.MeshBasicMaterial({side:T.DoubleSide,depthTest:false});
  const size=new T.Vector2();
  const pixel=new T.Vector2();
  const border=new T.ShaderMaterial({
    uniforms:{silhouette:{value:mask.texture},pixel:{value:pixel}},
    transparent:true,depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 coord;
      void main() {
        coord=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      uniform sampler2D silhouette;
      uniform vec2 pixel;
      void main() {
        float inside=texture2D(silhouette,coord).a;
        float edge=0.,halo=0.;
        for(int i=0;i<8;i++) {
          float angle=float(i)*0.78539816;
          vec2 direction=pixel*vec2(cos(angle),sin(angle));
          edge=max(edge,texture2D(silhouette,coord+direction*1.65).a);
          halo=max(halo,texture2D(silhouette,coord+direction*2.65).a);
        }
        float alpha=mix(max(edge*.95,halo*.32),.034,inside);
        vec3 color=mix(vec3(1.),vec3(0.,.72,.49),max(edge,inside));
        gl_FragColor=vec4(color,alpha);
      }`
  });
  const quad=new FullScreenQuad(border);
  function draw(scene:T.Scene,camera:T.Camera,targets:T.Object3D[]) {
    if(!targets.length) return;
    renderer.getDrawingBufferSize(size);
    mask.setSize(size.x,size.y);
    pixel.set(renderer.getPixelRatio()/size.x,renderer.getPixelRatio()/size.y);
    const layers=camera.layers.mask;
    const shadows=renderer.shadowMap.enabled;
    const override=scene.overrideMaterial;
    const autoClear=renderer.autoClear;
    try {
      for(const target of targets) target.traverse(node=>node.layers.enable(1));
      camera.layers.set(1);
      renderer.shadowMap.enabled=false;
      scene.overrideMaterial=white;
      renderer.setRenderTarget(mask);
      renderer.render(scene,camera);
      renderer.setRenderTarget(null);
      renderer.autoClear=false;
      quad.render(renderer);
    } finally {
      renderer.setRenderTarget(null);
      renderer.autoClear=autoClear;
      scene.overrideMaterial=override;
      renderer.shadowMap.enabled=shadows;
      camera.layers.mask=layers;
      for(const target of targets) target.traverse(node=>node.layers.disable(1));
    }
  }
  return {draw,dispose(){
    mask.dispose();
    white.dispose();
    border.dispose();
    quad.dispose();
  }};
}
