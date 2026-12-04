"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import * as THREE from "three";
import { modelRegions, regionColour } from "@/lib/model-regions";
import { fireflyField } from "@/lib/point-cloud-fireflies";
import { walkControls, type WalkDirection } from "@/lib/point-cloud-walk";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

export type ModelData = { buffer: ArrayBuffer; id: string };
export type ViewMode = "orbit" | "walk";
export type MemoryViewerHandle = {
  capture: () => string | null;
  exportPointCloud: () => Promise<Blob | null>;
  setMovement: (direction: WalkDirection, pressed: boolean) => void;
};
type Props = { model: ModelData | null; season: string; rotate: boolean; reset: number; mode?: ViewMode; onReady: (count: number) => void; onError: (message: string) => void };
type World = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  walk: ReturnType<typeof walkControls>;
  fireflies: ReturnType<typeof fireflyField>;
  content: THREE.Group;
  bounds: THREE.Box3;
  isDemo: boolean;
  mode: ViewMode;
  orbitPosition: THREE.Vector3;
  orbitTarget: THREE.Vector3;
  disposed: boolean;
  sequence: number;
};

function placeContent(state: World, content: THREE.Group, isDemo: boolean) {
  state.scene.remove(state.content);
  dispose(state.content);
  state.content = content;
  state.scene.add(content);
  state.bounds.setFromObject(content);
  state.fireflies.setBounds(state.bounds);
  state.isDemo = isDemo;
  if (state.mode === "walk") state.walk.start(state.bounds, state.isDemo);
}

const palettes: Record<string, number[]> = {
  Spring: [0x9ebcae, 0xc3bd9f, 0xa9b7b3, 0xb6a7b3, 0x829f99],
  Summer: [0x8ba99f, 0xb6b28f, 0xc0a694, 0x91a8ae, 0x9b978c],
  Autumn: [0xb49c8d, 0xa8aa90, 0xb2a1ad, 0x839f9c, 0xc0b29b],
  Winter: [0xaebdc0, 0xbdb4bc, 0x91a5b2, 0xa7aba2, 0x8f9e9e],
};
const fallbackPalette = palettes.Autumn;

function seeded(seed = 1847) {
  let value = seed >>> 0;
  return () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296; };
}

function glowMaterial() {
  return new THREE.PointsMaterial({
    vertexColors: true,
    size: .11,
    sizeAttenuation: true,
    transparent: true,
    opacity: .92,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
}

function dispose(object: THREE.Object3D) {
  object.traverse(item => {
    if (!(item instanceof THREE.Mesh || item instanceof THREE.Points)) return;
    item.geometry?.dispose();
    for (const material of Array.isArray(item.material) ? item.material : [item.material]) material.dispose();
  });
}

function makeCloud(positions: number[], colors: number[], sizes: number[]) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("aSize", new THREE.Float32BufferAttribute(sizes, 1));
  geometry.computeBoundingSphere();
  return new THREE.Points(geometry, glowMaterial());
}

function demoPointCloud(season: string) {
  const root = new THREE.Group();
  const random = seeded(3021 + season.length);
  const palette = palettes[season] || fallbackPalette;
  const positions: number[] = [], colors: number[] = [], sizes: number[] = [];
  const push = (x: number, y: number, z: number, colorIndex: number, size = .7, light = 0) => {
    positions.push(x, y, z);
    const color = new THREE.Color(palette[colorIndex % palette.length]);
    color.offsetHSL((random() - .5) * .025, (random() - .5) * .035, light + (random() - .5) * .055);
    color.r = Math.min(1, color.r * 1.15); color.g = Math.min(1, color.g * 1.15); color.b = Math.min(1, color.b * 1.15);
    colors.push(color.r, color.g, color.b);
    sizes.push(size * (.72 + random() * .55));
  };
  for (let i = 0; i < 17000; i++) {
    const angle = random() * Math.PI * 2, radius = Math.sqrt(random()) * 6.1;
    const x = Math.cos(angle) * radius * 1.12, z = Math.sin(angle) * radius * .82;
    const y = -.65 + Math.sin(x * .7) * .06 + Math.cos(z * .8) * .05 + (random() - .5) * .045;
    push(x, y, z, i % 7 ? 3 : 1, .55, -.07);
  }
  for (let i = 0; i < 6500; i++) {
    const z = 5.2 - random() * 10.3, width = .65 + Math.cos(z * .48) * .12;
    const x = (random() - .5) * width * 2 + Math.sin(z * .35) * .55;
    push(x, -.53 + random() * .07, z, 4, .65, .06);
  }
  const trees: Array<[number, number, number, number]> = [[-4.9,-1.4,5.2,0],[-3.8,2.4,4.4,1],[-2.1,-3.8,5.8,2],[2.5,-3.6,5.4,0],[4.5,-1.2,4.7,1],[4.2,2.8,4.1,2],[-4.6,3.8,3.9,3]];
  for (const [x, z, height, tone] of trees) {
    for (let i = 0; i < 1250; i++) {
      const angle = random() * Math.PI * 2, h = random() * height, radius = (.12 + h * .02) * Math.sqrt(random());
      push(x + Math.cos(angle) * radius, -.58 + h, z + Math.sin(angle) * radius, 2, .55, -.06);
    }
    const clusters: Array<[number, number, number]> = [[0,0,0],[-.65,-.05,.2],[.6,.12,-.1],[-.2,.6,-.3],[.25,.75,.28]];
    for (const [cx, cy, cz] of clusters) for (let i = 0; i < 1100; i++) {
      const theta = random() * Math.PI * 2, v = random() * 2 - 1, radius = Math.cbrt(random()), radial = Math.sqrt(1 - v * v);
      push(x + cx + Math.cos(theta) * radial * radius * 1.15, height + cy + v * radius * .86, z + cz + Math.sin(theta) * radial * radius * .9, tone, .78, .02);
    }
  }
  const boxSurface = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, count: number, tone: number) => {
    for (let i = 0; i < count; i++) {
      const face = Math.floor(random() * 6);
      let x = (random() - .5) * sx, y = (random() - .5) * sy, z = (random() - .5) * sz;
      if (face < 2) x = (face ? .5 : -.5) * sx; else if (face < 4) y = (face === 3 ? .5 : -.5) * sy; else z = (face === 5 ? .5 : -.5) * sz;
      push(cx + x, cy + y, cz + z, tone, .72, .03);
    }
  };
  boxSurface(1.4,.05,.2,2.5,.16,.72,2300,0);
  for (let i = 0; i < 4; i++) boxSurface(1.4,.72+i*.21,.48,2.5,.09,.09,520,i%2?2:0);
  for (const x of [.3,2.5]) { boxSurface(x,-.28,.2,.11,.75,.11,420,4); boxSurface(x,.55,.48,.11,1.5,.11,520,4); }
  for (let i = 0; i < 2600; i++) if (random() < .36) push((random()-.5)*12,random()*6.5,(random()-.5)*9,i%palette.length,.35+random()*.45,.12);
  root.add(makeCloud(positions, colors, sizes));
  root.rotation.y = -.22;
  return root;
}

function pointCloudFromModel(source: THREE.Object3D) {
  source.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  let totalTriangles = 0;
  source.traverse(item => {
    if (!(item instanceof THREE.Mesh)) return;
    const position = item.geometry.getAttribute("position");
    const triangles = Math.floor((item.geometry.getIndex()?.count ?? position?.count ?? 0) / 3);
    if (position && triangles) { meshes.push(item); totalTriangles += triangles; }
  });
  const target = Math.min(92000, Math.max(36000, totalTriangles * 2));
  const random = seeded(9371);
  const positions: number[] = [], colors: number[] = [], sizes: number[] = [];
  const regions = modelRegions(meshes);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), point = new THREE.Vector3();
  for (const mesh of meshes) {
    const attribute = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const index = mesh.geometry.getIndex();
    const triangleCount = Math.floor((index?.count ?? attribute.count) / 3);
    const sampleCount = Math.max(500, Math.round(target * triangleCount / Math.max(1, totalTriangles)));
    for (let i = 0; i < sampleCount; i++) {
      const triangle = Math.min(triangleCount - 1, Math.floor(random() * triangleCount)), cursor = triangle * 3;
      const ia = index ? index.getX(cursor) : cursor, ib = index ? index.getX(cursor + 1) : cursor + 1, ic = index ? index.getX(cursor + 2) : cursor + 2;
      a.fromBufferAttribute(attribute, ia); b.fromBufferAttribute(attribute, ib); c.fromBufferAttribute(attribute, ic);
      let u = random(), v = random(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      point.copy(a).addScaledVector(b.clone().sub(a), u).addScaledVector(c.clone().sub(a), v).applyMatrix4(mesh.matrixWorld);
      positions.push(point.x, point.y, point.z);
      const base = regionColour(regions.regionAt(mesh, triangle, point));
      base.offsetHSL((random() - .5) * .025, (random() - .5) * .035, (random() - .5) * .07);
      base.r = Math.min(1, base.r * 1.14); base.g = Math.min(1, base.g * 1.14); base.b = Math.min(1, base.b * 1.14);
      colors.push(base.r, base.g, base.b); sizes.push(.55 + random() * .65);
    }
  }
  const cloud = new THREE.Group();
  if (positions.length) cloud.add(makeCloud(positions, colors, sizes));
  return { cloud, pointCount: positions.length / 3 };
}

const MemoryViewer = forwardRef<MemoryViewerHandle, Props>(function MemoryViewer(props, ref) {
  const mount = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;

  useImperativeHandle(ref, () => ({
    setMovement: (direction, pressed) => world.current?.walk.setMovement(direction, pressed),
    capture: () => {
      const state = world.current;
      if (!state) return null;
      state.renderer.render(state.scene, state.camera);
      try { return state.renderer.domElement.toDataURL("image/png"); } catch { return null; }
    },
    exportPointCloud: async () => {
      const state = world.current;
      if (!state) return null;
      const exportRoot = state.content.clone(true);
      const exportMaterials: THREE.Material[] = [];
      exportRoot.traverse(item => {
        if (!(item instanceof THREE.Points)) return;
        const material = new THREE.MeshBasicMaterial({ vertexColors: true });
        exportMaterials.push(material); item.material = material;
      });
      try {
        const result = await new GLTFExporter().parseAsync(exportRoot, { binary: true, onlyVisible: true });
        return result instanceof ArrayBuffer ? new Blob([result], { type: "model/gltf-binary" }) : null;
      } catch { return null; } finally { exportMaterials.forEach(material => material.dispose()); }
    },
  }), []);

  useEffect(() => {
    const container = mount.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" }); }
    catch { callbacks.current.onError("This browser cannot display WebGL. The finished GLB can still be downloaded."); return; }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace; container.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x020507); scene.fog = new THREE.FogExp2(0x020507, .022);
    const camera = new THREE.PerspectiveCamera(36, 1, .1, 120); camera.position.set(10.8, 6.4, 13.2);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.35, 0); controls.enableDamping = true; controls.dampingFactor = .045; controls.minDistance = 5; controls.maxDistance = 27; controls.maxPolarAngle = Math.PI / 2 + .07; controls.autoRotateSpeed = .24;
    const content = demoPointCloud(callbacks.current.season);
    const bounds = new THREE.Box3().setFromObject(content);
    const fireflies = fireflyField();
    fireflies.setBounds(bounds);
    scene.add(content, fireflies.points);
    const walk = walkControls(camera, container);
    const state: World = {
      scene, camera, renderer, controls, walk, fireflies, content, bounds, isDemo: true, mode: "orbit",
      orbitPosition: camera.position.clone(), orbitTarget: controls.target.clone(), disposed: false, sequence: 0,
    };
    world.current = state;
    const resize = () => {
      const { width, height } = container.getBoundingClientRect(); renderer.setSize(width, height, false); camera.aspect = width / Math.max(height, 1); camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize); observer.observe(container); resize();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let previous: number | undefined;
    let ambientTime = 0;
    renderer.setAnimationLoop(time => {
      const delta = previous === undefined ? 0 : Math.min((time - previous) / 1000, .05);
      previous = time;
      if (state.mode === "walk") walk.update(delta);
      else {
        controls.autoRotate = callbacks.current.rotate && !reducedMotion.matches;
        controls.update(delta);
      }
      if (!reducedMotion.matches) ambientTime += delta;
      fireflies.update(ambientTime, renderer.getPixelRatio());
      renderer.render(scene, camera);
    });
    return () => {
      state.disposed = true; state.sequence++; observer.disconnect(); renderer.setAnimationLoop(null);
      walk.dispose(); controls.dispose(); dispose(scene); renderer.dispose(); renderer.domElement.remove(); world.current = null;
    };
  }, []);

  useEffect(() => {
    const state = world.current;
    if (!state) { if (props.model) callbacks.current.onError("The model was generated, but this browser cannot display the point cloud."); return; }
    const sequence = ++state.sequence;
    if (!props.model) {
      placeContent(state, demoPointCloud(props.season), true);
      return;
    }
    const draco = new DRACOLoader().setDecoderPath(new URL("decoders/draco/", document.baseURI).href);
    new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder).parseAsync(props.model.buffer, "").then(gltf => {
      if (state.disposed || sequence !== state.sequence) { dispose(gltf.scene); return; }
      const { cloud, pointCount } = pointCloudFromModel(gltf.scene); dispose(gltf.scene);
      const box = new THREE.Box3().setFromObject(cloud), size = box.getSize(new THREE.Vector3()), longest = Math.max(size.x, size.y, size.z);
      if (!Number.isFinite(longest) || longest < .0001 || !pointCount) { dispose(cloud); throw new Error("empty"); }
      const center = box.getCenter(new THREE.Vector3());
      cloud.children.forEach(child => { if (child instanceof THREE.Points) child.geometry.translate(-center.x, -center.y, -center.z).scale(8.4 / longest, 8.4 / longest, 8.4 / longest); });
      cloud.position.y = .65; cloud.rotation.y = -.18;
      placeContent(state, cloud, false);
      callbacks.current.onReady(pointCount);
    }).catch(() => { if (!state.disposed && sequence === state.sequence) callbacks.current.onError("The model was generated, but its point cloud could not be loaded. Resume the saved task or download it later."); }).finally(() => draco.dispose());
  }, [props.model, props.season]);

  useEffect(() => {
    const state = world.current;
    if (!state) return;
    const mode = props.mode ?? "orbit";
    if (mode === state.mode) return;
    state.mode = mode;
    state.walk.setActive(mode === "walk");
    state.controls.enabled = mode === "orbit";
    if (mode === "walk") {
      state.orbitPosition.copy(state.camera.position);
      state.orbitTarget.copy(state.controls.target);
      state.camera.fov = 65;
      state.camera.near = .035;
      state.walk.start(state.bounds, state.isDemo);
      mount.current?.focus({ preventScroll: true });
    } else {
      state.camera.fov = 36;
      state.camera.near = .1;
      state.camera.position.copy(state.orbitPosition);
      state.controls.target.copy(state.orbitTarget);
      state.controls.update();
    }
    state.camera.updateProjectionMatrix();
  }, [props.mode]);

  useEffect(() => {
    const state = world.current;
    if (!state) return;
    if (state.mode === "walk") {
      state.walk.clear();
      state.walk.start(state.bounds, state.isDemo);
      return;
    }
    state.camera.position.set(10.8, 6.4, 13.2);
    state.controls.target.set(0, 1.35, 0);
    state.controls.update();
  }, [props.reset]);

  const walking = props.mode === "walk";
  return <div className="three-mount" ref={mount} role={walking ? "region" : "img"} tabIndex={walking ? 0 : undefined}
    aria-label={walking ? "First-person point cloud. Move with the arrow keys or WASD, and drag to look around." : "Interactive luminous point-cloud memory scene. Drag to rotate and scroll to zoom."} />;
});

export default MemoryViewer;
