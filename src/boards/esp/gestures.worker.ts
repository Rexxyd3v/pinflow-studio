import {FilesetResolver, GestureRecognizer} from '@mediapipe/tasks-vision';
import loader from '../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import binary from '../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';
import fallbackLoader from '../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js?url';
import fallbackBinary from '../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm?url';

let model:GestureRecognizer;
async function init(){
  const simd=await FilesetResolver.isSimdSupported();
  model=await GestureRecognizer.createFromOptions({
    wasmLoaderPath:simd?loader:fallbackLoader,wasmBinaryPath:simd?binary:fallbackBinary
  },{
    baseOptions:{modelAssetPath:'/gestures/gesture_recognizer.task',delegate:'CPU'},
    runningMode:'VIDEO',numHands:1
  });
  self.postMessage({ready:true});
}
self.onmessage=({data}:{data:ImageBitmap})=>{
  try{
    const result=model.recognizeForVideo(data,performance.now());
    const best=result.gestures[0]?.[0];
    self.postMessage({name:best?.categoryName??'None',score:best?.score??0});
  }catch(error){self.postMessage({error:String(error)});}
  finally{data.close();}
};
void init().catch(error=>self.postMessage({error:String(error)}));
