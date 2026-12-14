import { useEffect, useRef, useState } from 'react';
import {
  ACESFilmicToneMapping, Box3, DirectionalLight, MathUtils, Matrix4, Mesh,
  MeshStandardMaterial, Object3D, PerspectiveCamera, PMREMGenerator, Scene, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

type Part = { name: string; eye: number[]; model: string; image: string };

function disposeModel(model: Object3D) {
  model.traverse(node => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      material.dispose();
    }
  });
}

export default function ModelStage({ part, lit }: { part: Part; lit: boolean }) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reset = useRef<() => void>(null);
  const lighting = useRef<(on: boolean) => void>(null);
  const currentLight = useRef(lit);
  const [state, setState] = useState<'loading' | 'ready' | 'still'>('loading');

  useEffect(() => {
    currentLight.current = lit;
    lighting.current?.(lit);
  }, [lit]);

  useEffect(() => {
    const element = stage.current!;
    const surface = canvas.current!;
    const request = new AbortController();
    const scene = new Scene();
    const camera = new PerspectiveCamera(29, 1, .01, 120);
    let renderer: WebGLRenderer | undefined;
    let controls: OrbitControls | undefined;
    let environmentMap: ReturnType<PMREMGenerator['fromScene']> | undefined;
    let observer: ResizeObserver | undefined;
    let model: Object3D | undefined;
    let disposed = false;
    setState('loading');

    function draw() {
      if (!disposed) renderer?.render(scene, camera);
    }

    function frame() {
      if (!model || !controls) return;
      const direction = new Vector3().fromArray(part.eye).normalize();
      camera.position.copy(direction).multiplyScalar(5);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      model.updateMatrixWorld(true);
      const halfY = Math.tan(MathUtils.degToRad(camera.fov / 2));
      const point = new Vector3();
      const matrix = new Matrix4();
      let distance = 0;
      model.traverse(node => {
        if (!(node instanceof Mesh)) return;
        const positions = node.geometry.attributes.position;
        matrix.multiplyMatrices(camera.matrixWorldInverse, node.matrixWorld);
        for (let i = 0; i < positions.count; i++) {
          point.fromBufferAttribute(positions, i).applyMatrix4(matrix);
          const extent = Math.max(Math.abs(point.x) / camera.aspect, Math.abs(point.y));
          distance = Math.max(distance, 5 + point.z + 1.22 * extent / halfY);
        }
      });
      controls.target.set(0, 0, 0);
      camera.position.copy(direction).multiplyScalar(distance);
      controls.update();
      draw();
    }

    const showStill = () => {
      if (!disposed) setState('still');
    };

    function cleanup() {
      disposed = true;
      request.abort();
      observer?.disconnect();
      controls?.dispose();
      environmentMap?.dispose();
      if (model) disposeModel(model);
      renderer?.dispose();
      surface.removeEventListener('webglcontextlost', showStill);
      reset.current = null;
      lighting.current = null;
    }

    try {
      renderer = new WebGLRenderer({ canvas: surface, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.toneMapping = ACESFilmicToneMapping;
      renderer.toneMappingExposure = .94;
      const room = new RoomEnvironment();
      const pmrem = new PMREMGenerator(renderer);
      try {
        environmentMap = pmrem.fromScene(room, .035);
        scene.environment = environmentMap.texture;
        scene.environmentIntensity = .75;
      } finally {
        pmrem.dispose();
        room.dispose();
      }
      const key = new DirectionalLight(0xfff6eb, 1.52);
      key.position.set(-3, 7, 4);
      const rim = new DirectionalLight(0xe1f1ff, .73);
      rim.position.set(6, 2, -1);
      scene.add(key, rim);
      controls = new OrbitControls(camera, surface);
      controls.minDistance = .18;
      controls.maxDistance = 28;
      controls.zoomToCursor = true;
      controls.addEventListener('change', draw);
      reset.current = frame;
      observer = new ResizeObserver(() => {
        if (disposed || !element.clientWidth || !element.clientHeight) return;
        camera.aspect = element.clientWidth / element.clientHeight;
        camera.updateProjectionMatrix();
        renderer!.setSize(element.clientWidth, element.clientHeight, false);
        frame();
      });
      observer.observe(element);
      surface.addEventListener('webglcontextlost', showStill);
    } catch {
      showStill();
      return cleanup;
    }

    async function loadModel() {
      const response = await fetch(part.model, { signal: request.signal });
      if (!response.ok) throw new Error('Model could not be loaded.');
      const { scene: object } = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
      if (disposed) {
        disposeModel(object);
        return;
      }
      model = object;
      const bounds = new Box3().setFromObject(object, true);
      const size = bounds.getSize(new Vector3());
      const scale = 2 / Math.max(size.x, size.y, size.z);
      object.scale.setScalar(scale);
      object.position.copy(bounds.getCenter(new Vector3())).multiplyScalar(-scale);

      const lamps: { material: MeshStandardMaterial; strength: number }[] = [];
      object.traverse(node => {
        if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
        const material = node.material;
        if (/solder mask|PCB routes|Trace relief/.test(material.name)) material.roughness = .5;
        const boardLed = node.name.startsWith('Indicator_L_') && material.name.includes('amber');
        const lens = material.name.startsWith('Ruby red');
        const emitter = node.name.startsWith('Emitter_');
        if (!boardLed && !lens && !emitter) return;
        const lamp = boardLed ? material.clone() : material;
        node.material = lamp;
        lamp.emissive.setHex(boardLed ? 0xffa320 : 0xff0710);
        lamps.push({ material: lamp, strength: boardLed ? 2.8 : lens ? .82 : 4 });
      });
      lighting.current = on => {
        for (const { material, strength } of lamps) material.emissiveIntensity = on ? strength : 0;
        draw();
      };
      scene.add(object);
      lighting.current(currentLight.current);
      frame();
      setState('ready');
    }

    loadModel().catch(showStill);
    return cleanup;
  }, [part]);

  return <div ref={stage} className="lab-stage">
    <canvas ref={canvas} aria-label={part.name + ' interactive 3D model'} hidden={state === 'still'} />
    {state !== 'ready' && <img className="lab-still" src={part.image} alt={part.name} />}
    <div className="lab-stage-actions">
      <span>{state === 'loading' ? 'Loading model…' : state === 'still' ? 'Static preview · 3D rendering unavailable'
        : 'Drag to rotate · Scroll to zoom · Right-drag to pan'}</span>
      {state === 'ready' && <button onClick={() => reset.current?.()}>Reset view</button>}
    </div>
  </div>;
}
