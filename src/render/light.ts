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
// Golden hour (`light.golden` 1): the low sun pink-orange through the long air, the shadows the
// lavender of the sky away from it, the haze at the horizon mauve.
const GOLD_SUN = 0xff9a70;
const GOLD_FILL = 0x9a90d8;
const GOLD_BOUNCE = 0xcbb6dc;
const GOLD_ZENITH = 0x5d6db6;
const GOLD_HORIZON = 0xc9a3bd;
// A clear afternoon (`light.sunny` 1): the sun yellow, the haze at the horizon pale gold, the
// shadows the blue of the sky overhead.
const SUNNY_SUN = 0xffdd9a;
const SUNNY_FILL = 0x9fb6f2;
const SUNNY_BOUNCE = 0xeae6dc;
const SUNNY_ZENITH = 0x3f78d4;
const SUNNY_HORIZON = 0xf2ddb0;
// A lit slope at night (`light.night` 1): the "sun" is the floodlights, white and a little cold;
// the sky black, a shade warmer at the horizon where a town is. Where the floodlights fall is
// render/lamps.ts: pools round each pole, dark between.
const NIGHT_SUN = 0xf2f5ff;
const NIGHT_FILL = 0x262b3c;
const NIGHT_BOUNCE = 0x1f2028;
const NIGHT_ZENITH = 0x020308;
const NIGHT_HORIZON = 0x0f0c0d;
const TONE_MAPS = [THREE.NoToneMapping, THREE.NeutralToneMapping, THREE.ACESFilmicToneMapping, THREE.AgXToneMapping] as const;

export type Light = {
  sun: THREE.DirectionalLight;
  fill: THREE.HemisphereLight;
  sky: THREE.Mesh;
  fog: THREE.Fog;
  /** Sun, shadow square and sky follow `camera`; params read live. */
  update(camera: THREE.PerspectiveCamera, params: Params, low?: boolean): void;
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
  const colours = new THREE.BufferAttribute(new Float32Array(corners.count * 3), 3);
  dome.setAttribute('color', colours);
  const zenith = new THREE.Color();
  const horizon = new THREE.Color();
  const c = new THREE.Color();
  const gold = new THREE.Color();
  const warm = new THREE.Color();
  const dark = new THREE.Color();
  /** Every colour of the light, from day (0) to golden hour (`t` 1), then toward a sunny afternoon (`u` 1), then toward night (`n` 1). */
  const tint = (t: number, u: number, n: number): void => {
    const mix = (out: THREE.Color, day: number, dusk: number, sunny: number, night: number): THREE.Color => out.set(day).lerp(gold.set(dusk), t).lerp(warm.set(sunny), u).lerp(dark.set(night), n);
    mix(sun.color, SUN, GOLD_SUN, SUNNY_SUN, NIGHT_SUN);
    mix(fill.color, SKY_FILL, GOLD_FILL, SUNNY_FILL, NIGHT_FILL);
    mix(fill.groundColor, SNOW_BOUNCE, GOLD_BOUNCE, SUNNY_BOUNCE, NIGHT_BOUNCE);
    mix(zenith, ZENITH, GOLD_ZENITH, SUNNY_ZENITH, NIGHT_ZENITH);
    mix(horizon, HORIZON, GOLD_HORIZON, SUNNY_HORIZON, NIGHT_HORIZON);
    fog.color.copy(horizon);
    (scene.background as THREE.Color).copy(horizon); // in place: the scene keeps this Color
    for (let i = 0; i < corners.count; i++) {
      c.copy(horizon).lerp(zenith, Math.pow(Math.max(0, corners.getY(i)), 0.6));
      colours.setXYZ(i, c.r, c.g, c.b);
    }
    colours.needsUpdate = true;
  };
  tint(0, 0, 0);
  let tinted = 0;
  let sunned = 0;
  let nighted = 0;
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
    update(camera, params, low = false) {
      const p = params.light;
      if (p.golden !== tinted || p.sunny !== sunned || p.night !== nighted) {
        tinted = p.golden;
        sunned = p.sunny;
        nighted = p.night;
        const clamp = (v: number): number => Math.min(1, Math.max(0, v));
        tint(clamp(p.golden), clamp(p.sunny), clamp(p.night));
      }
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
      const px = Math.max(256, Math.round(low ? Math.min(p.shadowMap, params.quality.lowShadowMap) : p.shadowMap));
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
