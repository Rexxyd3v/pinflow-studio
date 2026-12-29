import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// An orthographic pan or zoom maps exactly onto a crop of the previous
// projection. Keep a small overscan margin for zooming out in either direction.
// Only used while interacting. The settled frame always renders the real scene.
export function cameraPreview(renderer:T.WebGLRenderer) {
  const size=new T.Vector2(),center=new T.Vector3(),crop=new T.Vector3();
  const saved=new T.OrthographicCamera();
  let frame:T.FramebufferTexture|undefined;
  let valid=false;
  const material=new T.ShaderMaterial({
    depthWrite:false,depthTest:false,blending:T.NoBlending,
    uniforms:{bitmap:{value:null},crop:{value:crop}},
    vertexShader:`
      varying vec2 sampleAt;
      uniform vec3 crop;
      void main(){
        sampleAt=crop.xy+(uv-.5)*crop.z;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    // Already tone-mapped, premultiplied and encoded in the drawing buffer.
    fragmentShader:`
      varying vec2 sampleAt;
      uniform sampler2D bitmap;
      void main(){gl_FragColor=texture2D(bitmap,sampleAt);}`
  });
  const quad=new FullScreenQuad(material);
  function buffer(){
    renderer.getDrawingBufferSize(size);
    if(!frame||frame.image.width!==size.x||frame.image.height!==size.y){
      frame?.dispose();
      frame=new T.FramebufferTexture(size.x,size.y);
      frame.minFilter=frame.magFilter=T.LinearFilter;
      material.uniforms.bitmap.value=frame;
      valid=false;
    }
    return frame;
  }
  return {
    invalidate(){valid=false;},
    // Reuse the settled image on the first zoom-in, before the overscan pass.
    capture(camera:T.OrthographicCamera){
      saved.copy(camera);
      renderer.copyFramebufferToTexture(buffer());
      valid=true;
    },
    draw(scene:T.Scene,camera:T.OrthographicCamera){
      const texture=buffer();
      const scale=saved.zoom/camera.zoom;
      center.copy(camera.position).project(saved);
      if(!valid||camera.quaternion.angleTo(saved.quaternion)>1e-6||scale<.72||
        Math.max(Math.abs(center.x),Math.abs(center.y))+scale>1.000001){
        saved.copy(camera);
        saved.zoom/=1.12;
        saved.updateProjectionMatrix();
        renderer.render(scene,saved);
        renderer.copyFramebufferToTexture(texture);
        crop.set(.5,.5,saved.zoom/camera.zoom);
        valid=true;
      }else crop.set(.5+center.x*.5,.5+center.y*.5,scale);
      quad.render(renderer);
    },
    dispose(){frame?.dispose();material.dispose();quad.dispose();}
  };
}
