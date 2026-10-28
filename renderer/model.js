// The character drawn from its 3D model (assets/sprig.glb, the v26 model, or
// assets/deepseek.glb) with three clips made in Blender: Walk (two steps a
// second, on the spot), Pull (walking backwards, leaning back, both arms out to
// hold a card) and Push (leaning in, arms out). Sprig's are named SprigWalk etc. Each clip moves his body on the spot,
// so the page moves him across the screen and plays the clip at the rate his
// feet would cover that ground.
//
// The camera looks down at him from 15 degrees, the same angle the turnaround
// drawings use, with flat colour from the baked shadows like those drawings.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Screen px per model unit. The turnaround drawings are 238.5 px per unit at
// full size; he is shown at 0.36 of that, then 0.8 again so he isn't too big.
export const PX_PER_UNIT = 238.5 * 0.36 * 0.8;
const TILT = (15 * Math.PI) / 180; // camera looks down by this much
// Ground each walk loop covers: two steps of 0.143 units each.
const LOOP_UNITS = 0.286;
export const PX_PER_LOOP = LOOP_UNITS * PX_PER_UNIT;
// A foot counts as lifted above this height (units), and as down again below FOOT_DOWN.
const FOOT_UP = 0.02;
const FOOT_DOWN = 0.006;
const BLEND_RATE = 8; // per second, how fast one clip fades into another
const MAX_LOOPS = 4; // walk loops per second at most (8 steps a second)
const LEAN_MAX = 0.24; // radians of forward lean at a full run
const PIVOT = 0.5 * PX_PER_UNIT; // px above his feet that he tumbles round

// `data` is the GLB file's bytes (an ArrayBuffer).
export async function createModel(canvas, data) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  // Orthographic, in CSS px: x right, y up (the page's y is flipped when placing him).
  const camera = new THREE.OrthographicCamera(0, 1, 0, -1, -2000, 2000);
  camera.position.set(0, 0, 1000);

  const gltf = await new GLTFLoader().parseAsync(data, "");
  const root = gltf.scene;

  // Flat colour: his baked shadows live in the vertex colours, so no lights.
  const meshes = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const old = o.material;
    const baked = Boolean(o.geometry.attributes.color);
    o.material = new THREE.MeshBasicMaterial({ color: baked ? 0xffffff : old.color, vertexColors: baked });
    o.frustumCulled = false;
    meshes.push(o);
  });

  // place (screen position) > spin (tumbling when thrown, round his middle) >
  // tilt (15 degrees toward the camera) > yaw (facing) > scale > model
  const place = new THREE.Group();
  const spin = new THREE.Group();
  const tilt = new THREE.Group();
  const yaw = new THREE.Group();
  tilt.rotation.x = TILT;
  tilt.position.y = -PIVOT;
  yaw.scale.setScalar(PX_PER_UNIT);
  yaw.add(root);
  tilt.add(yaw);
  spin.add(tilt);
  place.add(spin);
  scene.add(place);

  const mixer = new THREE.AnimationMixer(root);
  const clips = {};
  for (const clip of gltf.animations) {
    const action = mixer.clipAction(clip);
    action.setEffectiveWeight(0);
    action.play();
    clips[clip.name.replace(/^Sprig/, "").toLowerCase()] = { action, weight: 0 };
  }

  const tmp = new THREE.Vector3();
  const rootInv = new THREE.Matrix4();
  // Each leg bone's resting height, so we can tell how far the foot is lifted.
  place.updateMatrixWorld(true);
  rootInv.copy(root.matrixWorld).invert();
  const hips = root.getObjectByName("hips");
  const feet = ["leg_L", "leg_R"].map((name) => {
    const bone = root.getObjectByName(name);
    bone.getWorldPosition(tmp).applyMatrix4(rootInv);
    return { bone, rest: tmp.y, lifted: false };
  });

  let size = { w: 1, h: 1 };
  function resize(w, h, dpr) {
    size = { w, h };
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.left = 0;
    camera.right = w;
    camera.top = 0;
    camera.bottom = -h;
    camera.updateProjectionMatrix();
  }

  // Screen px of a point in the model's own space.
  function toScreen(v) {
    v.applyMatrix4(root.matrixWorld);
    return { x: v.x, y: -v.y };
  }

  // Move him to `pos` (page px, his feet), facing `facing` (screen degrees:
  // 0 right, 90 toward the viewer), playing `clip` for a body moving at `speed`
  // px per second. Returns the screen spots where a foot came down this frame.
  // `lean` (0 to 1) tips him forward, for running. `lift` (px) raises him off
  // the floor and `roll` (radians) tumbles him, for being picked up and thrown.
  function update(dt, { pos, facing, clip, speed, lean = 0, lift = 0, roll = 0 }) {
    place.position.set(pos.x, -(pos.y - lift) + PIVOT, 0);
    spin.rotation.z = -roll;
    // The model faces +Z (toward the camera) at yaw 0; facing 0 means nose to screen right.
    yaw.rotation.y = ((90 - facing) * Math.PI) / 180;

    const moving = Math.min(1, speed / 12);
    for (const [name, c] of Object.entries(clips)) {
      // Walk fades in with speed; pull and push hold their pose even standing still.
      const want = name === clip ? (clip === "walk" ? moving : 1) : 0;
      c.weight += (want - c.weight) * Math.min(1, BLEND_RATE * dt);
      c.action.setEffectiveWeight(c.weight);
      // At a run his little legs can't keep up step for step; cap the cadence.
      c.action.setEffectiveTimeScale(Math.min(speed / PX_PER_LOOP, MAX_LOOPS));
    }
    mixer.update(dt);
    // Lean forward from the hips, on top of whatever the clip is doing.
    if (lean > 0.001) hips.rotateX(lean * LEAN_MAX);
    place.updateMatrixWorld(true);

    // Footprints: a foot that was lifted and is now down again has just landed.
    const landed = [];
    rootInv.copy(root.matrixWorld).invert();
    for (const f of feet) {
      f.bone.getWorldPosition(tmp);
      tmp.applyMatrix4(rootInv); // back into model units
      const h = tmp.y - f.rest;
      if (h > FOOT_UP) f.lifted = true;
      else if (f.lifted && h < FOOT_DOWN) {
        f.lifted = false;
        tmp.y = 0;
        landed.push(toScreen(tmp));
      }
    }
    return landed;
  }

  function render() {
    renderer.render(scene, camera);
  }

  // Is the page point (px) on his body?
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function hit(x, y) {
    ndc.set((x / size.w) * 2 - 1, -(y / size.h) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.intersectObjects(meshes, false).length > 0;
  }

  return { resize, update, render, hit };
}
