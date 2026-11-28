import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { modelRegions, regionColour } from '../lib/model-regions.ts';

test('separate objects sharing a material still have different colours', () => {
  const material = new THREE.MeshBasicMaterial();
  const a = new THREE.Mesh(new THREE.BoxGeometry(), material);
  const b = new THREE.Mesh(new THREE.BoxGeometry(), material);
  b.position.x = 3; b.updateMatrixWorld();
  const regions = modelRegions([a, b]);
  const first = regions.regionAt(a, 0, new THREE.Vector3());
  const second = regions.regionAt(b, 0, new THREE.Vector3(3, 0, 0));
  assert.notEqual(first, second);
  assert.notEqual(regionColour(first).getHex(), regionColour(second).getHex());
});

test('disconnected parts of a merged single-material mesh remain distinct', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0,0,0, 1,0,0, 0,1,0, 5,0,0, 6,0,0, 5,1,0,
  ], 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  const regions = modelRegions([mesh]);
  assert.equal(regions.count, 2);
  assert.notEqual(regions.regionAt(mesh, 0, new THREE.Vector3()), regions.regionAt(mesh, 1, new THREE.Vector3(5,0,0)));
});

test('a fused single-material surface receives stable spatial colour regions', () => {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2, 24, 16), new THREE.MeshBasicMaterial());
  const first = modelRegions([mesh]), second = modelRegions([mesh]);
  assert.equal(first.count, 5);
  const ids = new Set();
  const vertices = mesh.geometry.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    const point = new THREE.Vector3().fromBufferAttribute(vertices, i);
    const id = first.regionAt(mesh, 0, point);
    assert.equal(id, second.regionAt(mesh, 0, point));
    ids.add(id);
  }
  assert.equal(ids.size, 5);
});
