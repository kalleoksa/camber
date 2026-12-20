import * as THREE from 'three';

/**
 * The rider's own shadow. The sun's shadow map covers 160 m of hill at ~8 cm a texel: an arm is
 * a texel wide there, and its shadow swims as the rider crosses the grid. So the rider is left
 * out of that map and drawn into a small one that follows them, under a centimetre a texel, which
 * the materials patched with `sharpShadowed` read after their own lighting, with a soft edge.
 * The rider reads it too (`self`), as far as the light it is drawn from is the one that lights
 * them: not at night, when it follows the lamps and would black out the side the camera sees.
 */
const SIZE = 4.5; // m, side of the square round the rider, across the light
const PX = 512;
const DEPTH = 60; // m the map's depth range spans; the rider sits in the middle of it
const LAYER = 1;

const UNIFORMS = {
  rsMap: { value: null as THREE.Texture | null },
  rsMatrix: { value: new THREE.Matrix4() },
  rsOn: { value: 0 },
  rsBlur: { value: 0.03 / SIZE }, // the soft edge's half width, in the map's uv
  rsSelf: { value: 1 }, // how much of it the rider takes on themself
};

const patched = new WeakSet<THREE.Material>();

/** `material` takes the rider's shadow. Keeps whatever the material already does to its shader. */
export function sharpShadowed<T extends THREE.Material>(material: T, self = false): T {
  const lit = material as unknown as { isMeshStandardMaterial?: boolean; isMeshLambertMaterial?: boolean; isMeshPhongMaterial?: boolean };
  if (patched.has(material) || !(lit.isMeshStandardMaterial || lit.isMeshLambertMaterial || lit.isMeshPhongMaterial)) return material;
  patched.add(material);
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, UNIFORMS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRsP;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 rsW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          rsW = instanceMatrix * rsW;
        #endif
        vRsP = (modelMatrix * rsW).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRsP;\nuniform sampler2D rsMap;\nuniform mat4 rsMatrix;\nuniform float rsOn;\nuniform float rsBlur;\nuniform float rsSelf;')
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        if (rsOn > 0.5) {
          vec3 rs = (rsMatrix * vec4(vRsP, 1.0)).xyz * 0.5 + 0.5;
          if (rs.x > 0.0 && rs.x < 1.0 && rs.y > 0.0 && rs.y < 1.0) {
            float rsLit = 0.0;
            for (int i = -2; i <= 2; i++) {
              for (int j = -2; j <= 2; j++) {
                float d = unpackRGBAToDepth(texture2D(rsMap, rs.xy + vec2(float(i), float(j)) * 0.5 * rsBlur));
                rsLit += step(rs.z - ${(0.03 / DEPTH).toFixed(6)}, d);
              }
            }
            rsLit /= 25.0;${self ? '\n            rsLit = mix(1.0, rsLit, rsSelf);' : ''}
            reflectedLight.directDiffuse *= rsLit;
            reflectedLight.directSpecular *= rsLit;
          }
        }`,
      );
  };
  material.customProgramCacheKey = () => `${key.call(material)}|rs${self ? 'self' : ''}`;
  material.needsUpdate = true;
  return material;
}

/** Every lit material under `root` takes the rider's shadow. */
export function sharpShadowedUnder(root: THREE.Object3D, self = false): void {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const one of Array.isArray(m) ? m : m ? [m] : []) sharpShadowed(one, self);
  });
}

export type RiderShadow = {
  /** Draw `rider` into its map, seen from `toSun`. `self` 0..1: how much of it falls on the rider; `blur` m. Call before the frame is drawn. */
  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, rider: THREE.Object3D, toSun: THREE.Vector3, self: number, blur: number): void;
};

export function createRiderShadow(): RiderShadow {
  const target = new THREE.WebGLRenderTarget(PX, PX, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const camera = new THREE.OrthographicCamera(-SIZE / 2, SIZE / 2, SIZE / 2, -SIZE / 2, 0.1, DEPTH);
  camera.layers.set(LAYER);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  const centre = new THREE.Vector3();
  const clear = new THREE.Color();
  UNIFORMS.rsMap.value = target.texture;

  return {
    update(renderer, scene, rider, toSun, self, blur) {
      const shown = rider.visible;
      UNIFORMS.rsOn.value = shown ? 1 : 0;
      UNIFORMS.rsSelf.value = self;
      UNIFORMS.rsBlur.value = Math.max(blur, SIZE / PX / 2) / SIZE;
      if (!shown) return;
      rider.traverse((o) => {
        if (!o.castShadow) return;
        o.castShadow = false; // out of the sun's coarse map, into this one
        o.layers.enable(LAYER);
      });
      rider.getWorldPosition(centre);
      centre.y += 0.8;
      camera.position.copy(centre).addScaledVector(toSun, DEPTH / 2);
      camera.lookAt(centre);
      camera.updateMatrixWorld();
      UNIFORMS.rsMatrix.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

      // Only the depth pass: the sun's own shadow map is not redrawn for it.
      const background = scene.background;
      const auto = renderer.shadowMap.autoUpdate;
      const alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      scene.background = null;
      scene.overrideMaterial = depth;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(target);
      renderer.setClearColor(0xffffff, 1);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.setClearColor(clear, alpha);
      renderer.shadowMap.autoUpdate = auto;
      scene.overrideMaterial = null;
      scene.background = background;
    },
  };
}
