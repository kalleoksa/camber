import * as THREE from 'three';
import type { Params } from '../sim/params.ts';

/**
 * Sun, sky and haze. On near-white snow the shadows are what show the shape of the ground, so
 * the sun sits low and across the fall line, every lip and roll casts, and the fill comes from
 * a blue sky: the shadow side of anything is the sky's colour, not grey.
 * The shadow map covers one square of ground ahead of the camera and follows it.
 */
const SUN = 0xfff4cc; // warm, so lit snow and shadow pull apart in hue as well as value
const SKY_FILL = 0xb5c2ff; // light from above: the colour every shadow takes
const SNOW_BOUNCE = 0xe4eaf6; // light from below, off the snow
const ZENITH = 0x3d6cce;
const HORIZON = 0xd6e2f0; // also the haze: far snow fades to it
const TONE_MAPS = [THREE.NoToneMapping, THREE.NeutralToneMapping, THREE.ACESFilmicToneMapping, THREE.AgXToneMapping] as const;

export type Light = {
  sun: THREE.DirectionalLight;
  fill: THREE.HemisphereLight;
  sky: THREE.Mesh;
  fog: THREE.Fog;
  /** Sun, shadow square and sky follow `camera`; params read live. */
  update(camera: THREE.PerspectiveCamera, params: Params): void;
};

export function createLight(scene: THREE.Scene, renderer: THREE.WebGLRenderer): Light {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const sun = new THREE.DirectionalLight(SUN, 3);
  sun.castShadow = true;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06; // m; keeps the snow from shadowing itself in stripes at a low sun
  sun.shadow.camera.near = 1;
  scene.add(sun, sun.target);

  const fill = new THREE.HemisphereLight(SKY_FILL, SNOW_BOUNCE, 2.5);
  scene.add(fill);

  const fog = new THREE.Fog(HORIZON, 150, 900);
  scene.fog = fog;
  scene.background = new THREE.Color(HORIZON);

  // A dome round the camera: deep blue overhead to haze at the horizon and below it. Not tone
  // mapped, like the background and the fog it meets at the horizon (three applies fog after
  // the tone map), so they stay one colour.
  const dome = new THREE.SphereGeometry(1, 32, 16);
  const corners = dome.getAttribute('position');
  const colours = new Float32Array(corners.count * 3);
  const zenith = new THREE.Color(ZENITH);
  const horizon = new THREE.Color(HORIZON);
  const c = new THREE.Color();
  for (let i = 0; i < corners.count; i++) {
    const y = corners.getY(i);
    c.copy(horizon).lerp(zenith, Math.pow(Math.max(0, y), 0.6));
    c.toArray(colours, i * 3);
  }
  dome.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const sky = new THREE.Mesh(
    dome,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }),
  );
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  scene.add(sky);

  const toSun = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const focus = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  let mapSize = 0;
  let boxSize = 0;

  return {
    sun,
    fill,
    sky,
    fog,
    update(camera, params) {
      const p = params.light;
      sun.intensity = p.sunIntensity;
      fill.intensity = p.fill;
      // Changing the operator recompiles materials; three notices by itself.
      renderer.toneMapping = TONE_MAPS[Math.round(p.toneMap)] ?? THREE.NoToneMapping;
      renderer.toneMappingExposure = p.exposure;
      fog.near = p.fogNear;
      fog.far = p.fogFar;

      // Azimuth from straight down the hill (−Z) round toward +X.
      const ce = Math.cos(p.sunElevation);
      toSun.set(Math.sin(p.sunAzimuth) * ce, Math.sin(p.sunElevation), -Math.cos(p.sunAzimuth) * ce);

      const size = Math.max(10, p.shadowSize);
      const px = Math.max(256, Math.round(p.shadowMap));
      if (px !== mapSize) {
        mapSize = px;
        sun.shadow.mapSize.set(px, px);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
      if (size !== boxSize) {
        boxSize = size;
        const cam = sun.shadow.camera;
        cam.left = -size / 2;
        cam.right = size / 2;
        cam.top = size / 2;
        cam.bottom = -size / 2;
        cam.far = size * 4;
        cam.updateProjectionMatrix();
      }

      // The square's centre: ahead of the camera along the ground, where the view is.
      camera.getWorldDirection(forward);
      forward.y = 0;
      if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
      forward.normalize();
      focus.copy(camera.position).addScaledVector(forward, p.shadowAhead);
      // Snapped to whole shadow texels across the sun's view, so shadow edges hold still
      // instead of crawling as the camera moves.
      u.crossVectors(up, toSun).normalize();
      v.crossVectors(toSun, u);
      const texel = size / px;
      const a = Math.round(focus.dot(u) / texel) * texel;
      const b = Math.round(focus.dot(v) / texel) * texel;
      const d = focus.dot(toSun);
      focus.copy(u).multiplyScalar(a).addScaledVector(v, b).addScaledVector(toSun, d);
      sun.target.position.copy(focus);
      sun.position.copy(focus).addScaledVector(toSun, size * 2);
      sun.target.updateMatrixWorld();

      sky.position.copy(camera.position);
      sky.scale.setScalar(camera.far * 0.95);
    },
  };
}
