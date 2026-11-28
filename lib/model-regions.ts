import * as THREE from "three";

// Region identity includes mesh, material and connected geometry. GLBs often
// reuse one material across separate objects, so material identity alone is
// insufficient. Weld coincident vertices to handle non-indexed exports too.
export function modelRegions(meshes: THREE.Mesh[]) {
  const regions = new Map<THREE.Mesh, Int32Array>();
  let count = 0;
  for (const mesh of meshes) {
    const geometry = mesh.geometry;
    const positions = geometry.getAttribute("position");
    const indices = geometry.getIndex();
    const triangles = Math.floor((indices?.count ?? positions.count) / 3);
    const parents = Int32Array.from({ length: triangles }, (_, i) => i);
    const find = (id: number): number => {
      while (parents[id] !== id) { parents[id] = parents[parents[id]]; id = parents[id]; }
      return id;
    };
    geometry.computeBoundingBox();
    const extent = geometry.boundingBox!.getSize(new THREE.Vector3()).length();
    const tolerance = Math.max(extent * 1e-6, 1e-9);
    const vertices = new Map<string, number>();
    for (let triangle = 0; triangle < triangles; triangle++) {
      for (let corner = 0; corner < 3; corner++) {
        const vertex = indices ? indices.getX(triangle * 3 + corner) : triangle * 3 + corner;
        const key = `${Math.round(positions.getX(vertex) / tolerance)},${Math.round(positions.getY(vertex) / tolerance)},${Math.round(positions.getZ(vertex) / tolerance)}`;
        const previous = vertices.get(key);
        if (previous === undefined) vertices.set(key, triangle);
        else parents[find(triangle)] = find(previous);
      }
    }
    const local = new Map<string, number>();
    const ids = new Int32Array(triangles);
    for (let triangle = 0; triangle < triangles; triangle++) {
      const group = geometry.groups.find(g => triangle * 3 >= g.start && triangle * 3 < g.start + g.count);
      const key = `${find(triangle)}:${group?.materialIndex ?? 0}`;
      if (!local.has(key)) local.set(key, count++);
      ids[triangle] = local.get(key)!;
    }
    regions.set(mesh, ids);
  }
  const bounds = new THREE.Box3();
  for (const mesh of meshes) bounds.expandByObject(mesh);
  const size = bounds.getSize(new THREE.Vector3());
  const longest = Math.max(size.x, size.y, size.z, 1e-9);
  // A fused, unsegmented model has no semantic part labels. Use stable spatial
  // regions as a fallback instead of making the whole object one colour.
  const seeds: THREE.Vector3[] = [];
  if (count === 1) {
    const samples: THREE.Vector3[] = [];
    for (const mesh of meshes) {
      const positions = mesh.geometry.getAttribute("position");
      const step = Math.max(1, Math.ceil(positions.count / 1500));
      for (let i = 0; i < positions.count; i += step) samples.push(new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld));
    }
    if (samples.length) seeds.push(samples[0].clone());
    while (seeds.length < 5 && samples.length) {
      let farthest = samples[0], distance = 0;
      for (const point of samples) {
        const nearest = Math.min(...seeds.map(seed => seed.distanceToSquared(point)));
        if (nearest > distance) { distance = nearest; farthest = point; }
      }
      if (distance < longest * longest * 1e-8) break;
      seeds.push(farthest.clone());
    }
    for (let pass = 0; pass < 6; pass++) {
      const sums = seeds.map(() => new THREE.Vector3()), totals = seeds.map(() => 0);
      for (const point of samples) {
        const nearest = nearestSeed(point, seeds);
        sums[nearest].add(point); totals[nearest]++;
      }
      seeds.forEach((seed, i) => { if (totals[i]) seed.copy(sums[i]).divideScalar(totals[i]); });
    }
  }
  return {
    count: seeds.length || count,
    regionAt(mesh: THREE.Mesh, triangle: number, point: THREE.Vector3) {
      return seeds.length ? nearestSeed(point, seeds) : regions.get(mesh)![triangle];
    },
  };
}

function nearestSeed(point: THREE.Vector3, seeds: THREE.Vector3[]) {
  let result = 0, best = Infinity;
  seeds.forEach((seed, i) => { const distance = seed.distanceToSquared(point); if (distance < best) { best = distance; result = i; } });
  return result;
}

export function regionColour(region: number) {
  const palette = [0x7fcbb2, 0xe8ad85, 0xa99bd7, 0x82b9dc, 0xd8c67c, 0xd68fa8, 0xa6c981];
  return region < palette.length ? new THREE.Color(palette[region])
    : new THREE.Color().setHSL((region * .61803398875) % 1, .4, .65);
}
