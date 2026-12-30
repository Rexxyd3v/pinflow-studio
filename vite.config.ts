import {defineConfig} from 'vite';
import {packModel} from './scripts/pack-models.mjs';

export default defineConfig({
  optimizeDeps:{include:['@dimforge/rapier3d-compat']},
  plugins:[{
    name:'pinflow-models',apply:'build',
    async generateBundle(_,bundle){
      for(const asset of Object.values(bundle)){
        if(asset.type==='asset'&&asset.fileName.endsWith('.glb'))asset.source=await packModel(asset.source);
      }
    }
  }],
  build:{
    rollupOptions:{
      output:{
        // Keep large libraries independently cacheable when the editor changes.
        manualChunks(id){
          if(id.includes('/node_modules/blockly/'))return 'blockly';
          if(id.includes('/node_modules/three/build/'))return 'three';
        }
      }
    }
  }
});
