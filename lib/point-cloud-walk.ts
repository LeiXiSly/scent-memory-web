import * as THREE from "three";

export type WalkDirection = "forward" | "backward" | "left" | "right";

const keys: Record<string, WalkDirection> = {
  ArrowUp: "forward", KeyW: "forward",
  ArrowDown: "backward", KeyS: "backward",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
};

export function walkControls(camera: THREE.PerspectiveCamera, viewport: HTMLDivElement) {
  const pressed = new Set<string>();
  const held = new Set<WalkDirection>();
  const bounds = new THREE.Box3();
  const look = new THREE.Euler(0, 0, 0, "YXZ");
  let active = false;
  let speed = 1;
  let pointer: number | null = null;
  let lastX = 0, lastY = 0;

  function clear() {
    pressed.clear();
    held.clear();
    if (pointer !== null && viewport.hasPointerCapture(pointer)) viewport.releasePointerCapture(pointer);
    pointer = null;
  }

  function start(sceneBounds: THREE.Box3, demo: boolean) {
    bounds.copy(sceneBounds);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const width = Math.max(size.x, size.z);
    const margin = Math.max(.65, width * .14);
    const eye = demo ? 1.6 : THREE.MathUtils.clamp(width * .15, .7, 1.6);
    bounds.expandByScalar(margin);
    camera.position.set(center.x, sceneBounds.min.y + eye, sceneBounds.max.z + margin * .65);
    look.set(-.06, 0, 0);
    camera.rotation.copy(look);
    speed = demo ? 2.25 : THREE.MathUtils.clamp(width * .23, .9, 2.5);
  }

  function keydown(event: KeyboardEvent) {
    if (!active || !keys[event.code] || event.altKey || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    pressed.add(event.code);
  }

  function keyup(event: KeyboardEvent) {
    pressed.delete(event.code);
  }

  function pointerdown(event: PointerEvent) {
    if (!active || !event.isPrimary || event.button !== 0) return;
    viewport.focus({ preventScroll: true });
    pointer = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    viewport.setPointerCapture(pointer);
  }

  function pointermove(event: PointerEvent) {
    if (!active || pointer !== event.pointerId) return;
    look.y -= (event.clientX - lastX) * .004;
    look.x = THREE.MathUtils.clamp(look.x - (event.clientY - lastY) * .004, -1.25, 1.25);
    lastX = event.clientX;
    lastY = event.clientY;
    camera.rotation.copy(look);
  }

  function pointerend(event: PointerEvent) {
    if (event.pointerId === pointer) pointer = null;
  }

  viewport.addEventListener("keydown", keydown);
  window.addEventListener("keyup", keyup);
  window.addEventListener("blur", clear);
  document.addEventListener("visibilitychange", clear);
  viewport.addEventListener("blur", clear);
  viewport.addEventListener("pointerdown", pointerdown);
  viewport.addEventListener("pointermove", pointermove);
  viewport.addEventListener("lostpointercapture", pointerend);

  const moving = (direction: WalkDirection) => held.has(direction) || Array.from(pressed).some(key => keys[key] === direction);
  return {
    start,
    clear,
    setActive(value: boolean) { active = value; clear(); },
    setMovement(direction: WalkDirection, value: boolean) {
      if (!value) held.delete(direction);
      else if (active) held.add(direction);
    },
    update(delta: number) {
      if (!active) return;
      const forward = Number(moving("forward")) - Number(moving("backward"));
      const side = Number(moving("right")) - Number(moving("left"));
      if (!forward && !side) return;
      const step = speed * delta / Math.hypot(forward, side);
      const sine = Math.sin(look.y), cosine = Math.cos(look.y);
      camera.position.x = THREE.MathUtils.clamp(camera.position.x + (side * cosine - forward * sine) * step, bounds.min.x, bounds.max.x);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z - (forward * cosine + side * sine) * step, bounds.min.z, bounds.max.z);
    },
    dispose() {
      clear();
      viewport.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", clear);
      viewport.removeEventListener("blur", clear);
      viewport.removeEventListener("pointerdown", pointerdown);
      viewport.removeEventListener("pointermove", pointermove);
      viewport.removeEventListener("lostpointercapture", pointerend);
    },
  };
}
