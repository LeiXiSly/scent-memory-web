import * as THREE from "three";

const count = 145;

export function fireflyField() {
  const positions = new Float32Array(count * 3);
  const anchors = new Float32Array(count * 3);
  const colours = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  let state = 6714;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const palette = [0xc8edb5, 0x91d9ce, 0xf5cc89, 0xe7b1c6].map(value => new THREE.Color(value));
  for (let i = 0; i < count; i++) {
    const a = i * 3;
    anchors[a] = random();
    anchors[a + 1] = random() ** 1.7;
    anchors[a + 2] = random();
    palette[i % palette.length].toArray(colours, a);
    phases[i] = random() * Math.PI * 6;
    sizes[i] = .58 + random() * .9;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("tint", new THREE.BufferAttribute(colours, 3));
  geometry.setAttribute("phase", new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute("glowSize", new THREE.BufferAttribute(sizes, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, pixelRatio: { value: 1 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      uniform float time;
      uniform float pixelRatio;
      attribute vec3 tint;
      attribute float phase;
      attribute float glowSize;
      varying vec3 vTint;
      varying float vLight;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        float wave = .5 + .5 * sin(time * (1.05 + .018 * phase) + phase);
        vLight = .2 + .8 * wave * wave;
        vTint = tint;
        gl_PointSize = pixelRatio * clamp(66.0 * glowSize / max(1.0, -eye.z), 3.5, 19.0);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      varying vec3 vTint;
      varying float vLight;
      void main() {
        float radius = length(gl_PointCoord - .5) * 2.0;
        if (radius > 1.0) discard;
        float core = exp(-24.0 * radius * radius);
        float halo = exp(-5.4 * radius * radius) * (1.0 - smoothstep(.55, 1.0, radius));
        gl_FragColor = vec4(vTint, vLight * (.9 * core + .42 * halo));
        #include <colorspace_fragment>
      }`,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 1;
  const min = new THREE.Vector3(), size = new THREE.Vector3();
  return {
    points,
    setBounds(bounds: THREE.Box3) {
      min.copy(bounds.min).add(new THREE.Vector3(-.8, .45, -.8));
      bounds.getSize(size);
      size.x += 1.6;
      size.y = Math.max(2.2, size.y * .77);
      size.z += 1.6;
    },
    update(time: number, pixelRatio: number) {
      for (let i = 0; i < count; i++) {
        const a = i * 3, phase = phases[i];
        positions[a] = min.x + anchors[a] * size.x + Math.sin(time * .45 + phase) * .48;
        positions[a + 1] = min.y + anchors[a + 1] * size.y + Math.sin(time * .52 + phase) * .27;
        positions[a + 2] = min.z + anchors[a + 2] * size.z + Math.cos(time * .4 + phase) * .45;
      }
      geometry.attributes.position.needsUpdate = true;
      material.uniforms.time.value = time;
      material.uniforms.pixelRatio.value = pixelRatio;
    },
  };
}
