import * as T from 'three';
import {accessory,cameraMount,lift,type Layout} from '../bench.ts';
import {registerSceneCamera} from '../../boards/esp/cameraBridge.ts';

// The hinge is at the return bend of the FPC. Coordinates are in millimetres.
const hinge=new T.Vector3(0,.13,9.55);
const glass=new T.Vector3(0,6.68,-5.5);
const axis=new T.Vector3(1,0,0);
export function flexPoint(point:T.Vector3,angle:number){
  return point.clone().sub(hinge).applyAxisAngle(axis,angle).add(hinge);
}
export function poseCameraPart(layout:Layout,board:string,group:T.Group,kind:string,height:number){
  const host=layout.parts[board];
  const turn=-(host.turn??0)*Math.PI/2;
  const upright=host.upright?Math.PI/2:0;
  const q=new T.Quaternion().setFromEuler(new T.Euler(upright,turn,0,'YXZ'));
  // Turn the card with the socket. Keep the header tips pointing out of the back.
  const offset=new T.Vector3(0,kind==='camMb'?.3:height+(kind==='ovLens'?13.02:kind==='microSd'?11.32:0),kind==='microSd'?-15.46:0);
  if(host.upright)offset.y-=cameraMount.depth;
  group.position.copy(offset.applyQuaternion(q)).add(new T.Vector3(host.x,lift(board,host)+(host.upright?cameraMount.center:0),host.z));
  group.quaternion.copy(q);
  if(kind==='microSd')group.rotateY(-Math.PI/2);
}

export function poseFlex(group:T.Group,mounted:boolean,tilt:number){
  const angle=T.MathUtils.degToRad(mounted?tilt:0);
  const offset=flexPoint(new T.Vector3(),angle);
  // GLTF nodes use a 1:1000 scale under the millimetre conversion root.
  const model=group.children[0];
  for(const node of model.children){
    if(node.name.startsWith('Fold'))node.visible=mounted;
    else if(node.name.startsWith('Loose'))node.visible=!mounted;
    else{
      node.position.copy(offset).divideScalar(model.scale.x);
      node.rotation.x=angle;
    }
  }
}

// Render on demand for either the live view or a firmware capture. The editor camera and the visible
// canvas are untouched, and the lens inherits the chassis's current world pose.
export function connectCamera(renderer:T.WebGLRenderer,scene:T.Scene,groups:Record<string,T.Group>,layout:()=>Layout,revision:()=>number){
  const eye=new T.PerspectiveCamera(57,4/3,.45,8000);
  const sky=new T.Color(0xcddce3);
  let target:T.WebGLRenderTarget|undefined;
  let pixels=new Uint8Array(0);
  let image:ImageData|undefined;
  let lastBoard="",lastRevision=-1;
  let lastContext:CanvasRenderingContext2D|undefined;
  // Keep at most one GPU readback in flight. A still requested by firmware
  // always uses the current scene. Live playback presents the last completed frame.
  type Readback={revision:number;pixels:Uint8Array<ArrayBuffer>;ready:boolean};
  let pending:Readback|undefined;
  let asyncRead=true;
  const unregister=registerSceneCamera((board,ctx,still)=>{
    const data=layout(),key=accessory(data,board,'ovLens');
    const lens=key&&groups[key];
    if(!lens||!lens.visible||!lens.parent||renderer.getContext().isContextLost())return false;
    const angle=T.MathUtils.degToRad(data.parts[board].tilt??0);
    const {width,height}=ctx.canvas;
    const rev=revision();
    let changed=false;
    if(pending&&(still||board!==lastBoard||ctx!==lastContext)){
      // An interrupted transfer still owns its destination until its fence fires.
      if(!pending.ready)pixels=new Uint8Array(width*height*4);
      pending=undefined;
    }
    if(!image||!target||target.width!==width||target.height!==height){
      pending=undefined;
      lastContext=undefined;
      target?.dispose();
      target=new T.WebGLRenderTarget(width,height,{colorSpace:T.SRGBColorSpace});
      pixels=new Uint8Array(width*height*4);
      image=ctx.createImageData(width,height);
    }
    const present=(bytes:Uint8Array,version:number)=>{
      const stride=width*4;
      for(let y=0;y<height;y++)image!.data.set(bytes.subarray(y*stride,(y+1)*stride),(height-y-1)*stride);
      ctx.putImageData(image!,0,0);
      lastBoard=board;lastRevision=version;lastContext=ctx;
      changed=true;
    };
    if(pending){
      if(!pending.ready)return 'unchanged';
      present(pending.pixels,pending.revision);
      pixels=pending.pixels;
      pending=undefined;
    }
    if(lastBoard===board&&lastRevision===rev&&lastContext){
      if(ctx===lastContext)return changed||'unchanged';
      ctx.putImageData(image,0,0);
      lastContext=ctx;
      return true;
    }
    lens.updateWorldMatrix(true,false);
    eye.position.copy(flexPoint(glass,angle).applyMatrix4(lens.matrixWorld));
    eye.up.set(0,0,-1).applyAxisAngle(axis,angle).transformDirection(lens.matrixWorld);
    const forward=new T.Vector3(0,1,0).applyAxisAngle(axis,angle).transformDirection(lens.matrixWorld);
    eye.lookAt(eye.position.clone().add(forward));
    const before=renderer.getRenderTarget(),background=scene.background;
    const shadow=renderer.shadowMap.needsUpdate;
    try{
      scene.background=sky;
      lens.visible=false;
      renderer.shadowMap.needsUpdate=false;
      renderer.setRenderTarget(target);
      renderer.render(scene,eye);
      if(!still&&asyncRead&&lastBoard===board&&lastContext===ctx&&renderer.readRenderTargetPixelsAsync){
        const task:Readback={revision:rev,pixels,ready:false};
        pending=task;
        void renderer.readRenderTargetPixelsAsync(target,0,0,width,height,task.pixels)
          .then(()=>{task.ready=true;})
          .catch(()=>{if(pending===task){pending=undefined;asyncRead=false;}});
        const gl=renderer.getContext() as WebGL2RenderingContext;
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
        return changed||'unchanged';
      }
      renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
    }finally{
      renderer.setRenderTarget(before);
      renderer.shadowMap.needsUpdate=shadow;
      lens.visible=true;
      scene.background=background;
    }
    present(pixels,rev);
    return true;
  });
  return ()=>{unregister();pending=undefined;target?.dispose();};
}
