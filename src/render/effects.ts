import * as THREE from 'three';
import type { Params } from '../sim/params.ts';
import { createContact, type Terrain } from '../sim/terrain.ts';
import type { Light } from './light.ts';
import type { RiderView } from './scene.ts';

const MAX_PARTICLES = 2000;

const VERTEX = `
  attribute float alpha;
  attribute float scale;
  varying float vAlpha;
  void main() {
    vAlpha = alpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = scale * 300.0 / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

// Lit like the snow it came from (tint, set from the sun and sky each frame) and tone-mapped
// with the scene, so at golden hour it is the slope's pink, not a paper white.
const FRAGMENT = `
  uniform vec3 tint;
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = dot(d, d);
    if (r > 0.25) discard;
    gl_FragColor = vec4(tint, vAlpha * (1.0 - r * 4.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
const SPRAY_ALBEDO = 0.9; // snow's
const SPRAY_SUN = 0.6; // the cosine a puff faces the sun at, on average

export type Spray = {
  object: THREE.Points;
  update(view: RiderView, params: Params, dt: number, snow: number): void;
};

/**
 * Snow thrown off the engaged edge. Render-side, so `Math.random` is fine here — none of
 * this reaches the sim. Emission is driven by `scrub`: a flat base at speed throws
 * nothing, a hard carve throws a wall of it. In untracked powder (`snow` 1) the base throws
 * a bow wave even running straight, and every particle is lighter: higher, bigger, longer.
 */
export function createSpray(light: Light): Spray {
  const positions = new Float32Array(MAX_PARTICLES * 3);
  const alphas = new Float32Array(MAX_PARTICLES);
  const scales = new Float32Array(MAX_PARTICLES);
  const velocities = new Float32Array(MAX_PARTICLES * 3);
  const lives = new Float32Array(MAX_PARTICLES);

  const positionAttribute = new THREE.BufferAttribute(positions, 3);
  const alphaAttribute = new THREE.BufferAttribute(alphas, 1);
  const scaleAttribute = new THREE.BufferAttribute(scales, 1);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', positionAttribute);
  geometry.setAttribute('alpha', alphaAttribute);
  geometry.setAttribute('scale', scaleAttribute);
  geometry.setDrawRange(0, MAX_PARTICLES);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

  const tint = new THREE.Color(1, 1, 1);
  const lit = new THREE.Color();
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { tint: { value: tint } },
    transparent: true,
    depthWrite: false,
  });

  const object = new THREE.Points(geometry, material);
  object.frustumCulled = false;

  const up = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();

  let cursor = 0;
  let pending = 0;
  let burstFired = false;

  let loft = 1; // this frame's powder lightness, × rise, size and life

  const spawn = (view: RiderView, p: Params, edgeSign: number): void => {
    const i = cursor;
    cursor = (cursor + 1) % MAX_PARTICLES;

    // Thrown from the engaged edge, which is the downhill side of the board.
    const offset = -edgeSign * 0.13;
    positions[i * 3] = view.position.x + right.x * offset;
    positions[i * 3 + 1] = view.position.y + right.y * offset + 0.05;
    positions[i * 3 + 2] = view.position.z + right.z * offset;

    const launch = p.spray.launch * (0.5 + Math.random());
    const rise = p.spray.rise * loft * (0.5 + Math.random());
    velocities[i * 3] = -edgeSign * right.x * launch + up.x * rise + (Math.random() - 0.5) * p.spray.spread;
    velocities[i * 3 + 1] = -edgeSign * right.y * launch + up.y * rise + (Math.random() - 0.5) * p.spray.spread;
    velocities[i * 3 + 2] = -edgeSign * right.z * launch + up.z * rise + (Math.random() - 0.5) * p.spray.spread;

    lives[i] = p.spray.life * loft * (0.6 + Math.random() * 0.4);
    scales[i] = p.spray.size * loft * (0.6 + Math.random() * 0.8);
  };

  return {
    object,

    update(view, params, dt, snow) {
      // Lambert's albedo/π × (sun + sky), as the snow below gets it.
      tint.copy(light.sun.color).multiplyScalar(light.sun.intensity * SPRAY_SUN);
      tint.add(lit.copy(light.fill.color).multiplyScalar(light.fill.intensity)).multiplyScalar(SPRAY_ALBEDO / Math.PI);
      loft = 1 + (params.spray.powderLoft - 1) * snow;
      up.set(view.groundNormal.x, view.groundNormal.y, view.groundNormal.z).normalize();
      forward.set(Math.sin(view.heading), 0, Math.cos(view.heading));
      forward.addScaledVector(up, -forward.dot(up)).normalize();
      right.crossVectors(up, forward);

      // One burst on touchdown, scaled by how hard it was. Reads the landing before the
      // rider does anything about it, which is the point of the feedback.
      if (view.absorb > 0 && view.impact > 1 && !burstFired) {
        burstFired = true;
        const burst = Math.min(Math.round(view.impact * 12), 260);
        for (let i = 0; i < burst; i++) spawn(view, params, i % 2 === 0 ? 1 : -1);
      } else if (view.absorb <= 0) {
        burstFired = false;
      }

      if ((view.mode === 'grounded' || view.mode === 'walled') && (view.scrub > 0 || snow > 0)) {
        const intensity = Math.min(view.scrub / params.spray.scrubRef, 1);
        const wave = snow * Math.min(view.speed / params.spray.powderSpeed, 1);
        pending += (intensity * params.spray.rate + wave * params.spray.powderRate) * dt;
        const edgeSign = view.edge >= 0 ? 1 : -1;
        while (pending >= 1) {
          pending -= 1;
          // The bow wave comes off both sides; the carve's off the engaged edge.
          spawn(view, params, Math.random() * (intensity + wave) < wave ? (Math.random() < 0.5 ? 1 : -1) : edgeSign);
        }
      } else {
        pending = 0;
      }

      const fade = params.spray.life * 0.5;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const life = (lives[i] ?? 0) - dt;
        if (life <= 0) {
          lives[i] = 0;
          alphas[i] = 0;
          continue;
        }
        lives[i] = life;

        const b = i * 3;
        const vy = (velocities[b + 1] ?? 0) - params.spray.gravity * dt;
        velocities[b + 1] = vy;
        positions[b] = (positions[b] ?? 0) + (velocities[b] ?? 0) * dt;
        positions[b + 1] = (positions[b + 1] ?? 0) + vy * dt;
        positions[b + 2] = (positions[b + 2] ?? 0) + (velocities[b + 2] ?? 0) * dt;
        alphas[i] = Math.min(1, life / fade) * 0.85;
      }

      positionAttribute.needsUpdate = true;
      alphaAttribute.needsUpdate = true;
      scaleAttribute.needsUpdate = true;
    },
  };
}

/**
 * Untracked powder, drawn: how much of it is under the board (0 piste, 1 powder, as the sim
 * rides it), and the board riding under its surface while on the snow. Lowers the drawn
 * rider only — the sim's contact stays on the surface.
 */
export type Powder = { apply(view: RiderView, terrain: Terrain, params: Params, dt: number): number };

export function createPowder(): Powder {
  const contact = createContact();
  let sink = 0; // m, eased
  return {
    apply(view, terrain, params, dt) {
      terrain.sample(view.position.x, view.position.z, contact);
      const snow = params.powder.mix * (1 - contact.groomed);
      const target = view.mode === 'grounded' ? params.spray.powderSink * snow : 0;
      sink += (target - sink) * (1 - Math.exp(-params.spray.sinkRate * dt));
      view.position.y -= sink;
      return snow;
    },
  };
}

const MAX_SEGMENTS = 3000;
const ACROSS = 3; // vertices across a track: edge, middle, edge
const TELEPORT = 5; // m in one frame: only a reset moves the rider that far

const TRACK_VERTEX = `
  attribute vec4 track; // across −1..1, along m, snow 0..1, sun side (+ right, × how low)
  attribute float shadow; // fraction of the width the sun-side lip shades
  varying vec4 vTrack;
  varying float vShadow;
  varying float vDistance;
  void main() {
    vTrack = track;
    vShadow = shadow;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDistance = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

// Shades are × the snow, 1 leaves it as it is. Written straight to the screen and blended as
// twice snow × colour, so 0.5 here is no change.
const TRACK_FRAGMENT = `
  uniform float floorShade;
  uniform float shadowShade;
  uniform float sunlit;
  uniform float pisteShade;
  uniform float ragged;
  uniform float streaks;
  varying vec4 vTrack;
  varying float vShadow;
  varying float vDistance;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    float along = vTrack.y;
    float snow = vTrack.z;
    // Ragged edges: the line wanders a little, side by side independently.
    float u = vTrack.x + (noise(vec2(along * 1.7, vTrack.x > 0.0 ? 3.0 : 9.0)) - 0.5) * ragged;
    float inside = 1.0 - smoothstep(0.6, 1.0, abs(u));
    // Powder: the floor, the sun-side lip's shadow reaching across it, the far wall lit.
    float s = u * sign(vTrack.w);
    float lit = abs(vTrack.w);
    float edge = 1.0 - 2.0 * vShadow;
    float shade = mix(floorShade, shadowShade, smoothstep(edge - 0.25, edge + 0.15, s));
    shade = mix(shade, sunlit, lit * smoothstep(0.35, 0.8, -s) * (1.0 - smoothstep(0.8, 1.0, -s)));
    shade = mix(pisteShade, shade, snow);
    // Streaks along the line, like corduroy: the board's base and edges drawn through it.
    shade *= 1.0 + (noise(vec2(along * 0.6, u * 9.0)) - 0.5) * streaks;
    shade = mix(1.0, shade, inside * (1.0 - smoothstep(60.0, 200.0, vDistance)));
    // Snow in shade goes blue: keep more of the blue than the red and green.
    vec3 colour = vec3(shade, shade, mix(shade, 1.0, 0.35));
    gl_FragColor = vec4(colour * 0.5, 1.0);
  }
`;

/**
 * The board's line in the snow, drawn like the corduroy: shading painted into the snow's own
 * colour, soft and ragged at the edges, streaked along its length — not geometry. A ribbon
 * laid on the surface behind the board while it is on the snow. In powder a trench `depth`
 * deep: the lip on the sun's side shades the floor as far as the sun is low, the far wall
 * catches it. On the piste a faint cut. Turned across its line — a shifty, a speed check —
 * the board sweeps a wider, shallower swath. The oldest segment is overwritten when full.
 */
export type Tracks = { object: THREE.Mesh; update(view: RiderView, terrain: Terrain, params: Params): void; clear(): void };

export function createTracks(): Tracks {
  const verts = MAX_SEGMENTS * 2 * ACROSS;
  const positions = new Float32Array(verts * 3);
  const tracks = new Float32Array(verts * 4);
  const shadows = new Float32Array(verts);
  const index = new Uint32Array(MAX_SEGMENTS * (ACROSS - 1) * 6);
  for (let s = 0; s < MAX_SEGMENTS; s++) {
    // Row 0 is the previous point, row 1 this one.
    const v = s * 2 * ACROSS;
    for (let c = 0; c < ACROSS - 1; c++) {
      const a = v + c;
      const b = v + ACROSS + c;
      index.set([a, a + 1, b, b, a + 1, b + 1], (s * (ACROSS - 1) + c) * 6);
    }
  }
  const positionAttribute = new THREE.BufferAttribute(positions, 3);
  const trackAttribute = new THREE.BufferAttribute(tracks, 4);
  const shadowAttribute = new THREE.BufferAttribute(shadows, 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', positionAttribute);
  geometry.setAttribute('track', trackAttribute);
  geometry.setAttribute('shadow', shadowAttribute);
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.setDrawRange(0, 0);

  const uniforms = {
    floorShade: { value: 1 },
    shadowShade: { value: 1 },
    sunlit: { value: 1 },
    pisteShade: { value: 1 },
    ragged: { value: 0 },
    streaks: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: TRACK_VERTEX,
    fragmentShader: TRACK_FRAGMENT,
    uniforms,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.SrcColorFactor, // src·dst + dst·src: twice the snow times the colour
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const object = new THREE.Mesh(geometry, material);
  object.frustumCulled = false;

  const contact = createContact();
  const up = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const base = new THREE.Vector3();
  const toSun = new THREE.Vector3();
  // This point's cross-section, kept to join the next one to: per column x, y, z, across,
  // along, snow, sun side, shadow.
  const STRIDE = 8;
  const row = new Float32Array(ACROSS * STRIDE);
  let has = false;
  let cursor = 0;
  let segments = 0;
  let along = 0; // m of line laid
  let lastX = 0; // the rider last frame, to tell a reset from riding
  let lastZ = 0;

  const put = (v: number, r: number): void => {
    positions[v * 3] = row[r] ?? 0;
    positions[v * 3 + 1] = row[r + 1] ?? 0;
    positions[v * 3 + 2] = row[r + 2] ?? 0;
    tracks[v * 4] = row[r + 3] ?? 0;
    tracks[v * 4 + 1] = row[r + 4] ?? 0;
    tracks[v * 4 + 2] = row[r + 5] ?? 0;
    tracks[v * 4 + 3] = row[r + 6] ?? 0;
    shadows[v] = row[r + 7] ?? 0;
  };
  const touched = (attribute: THREE.BufferAttribute): void => {
    const size = attribute.itemSize;
    attribute.addUpdateRange(cursor * 2 * ACROSS * size, 2 * ACROSS * size);
    attribute.needsUpdate = true;
  };
  const clear = (): void => {
    has = false;
    cursor = 0;
    segments = 0;
    along = 0;
    geometry.setDrawRange(0, 0);
  };

  return {
    object,

    update(view, terrain, params) {
      const t = params.tracks;
      uniforms.floorShade.value = t.floorShade;
      uniforms.shadowShade.value = t.shadowShade;
      uniforms.sunlit.value = t.sunlit;
      uniforms.pisteShade.value = t.pisteShade;
      uniforms.ragged.value = t.ragged;
      uniforms.streaks.value = t.streaks;
      const x = view.position.x;
      const z = view.position.z;
      // A reset puts the rider back on the same line, and the last run's track under this
      // one stacks into stripes: start clean.
      if ((x - lastX) ** 2 + (z - lastZ) ** 2 > TELEPORT * TELEPORT) clear();
      lastX = x;
      lastZ = z;
      if (view.mode !== 'grounded' || view.speed < 1) {
        has = false;
        return;
      }
      let step = 0;
      if (has) {
        const dx = x - base.x;
        const dz = z - base.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < t.spacing * t.spacing) return;
        if (d2 > 16 * t.spacing * t.spacing) has = false; // a gap, not a line
        else step = Math.sqrt(d2);
      }
      along += step;
      terrain.sample(x, z, contact);
      const snow = params.powder.mix * (1 - contact.groomed);
      up.set(contact.normal.x, contact.normal.y, contact.normal.z).normalize();
      // Along the travel, not the board: a skid's line runs where the rider goes.
      forward.set(Math.sin(view.course), 0, Math.cos(view.course));
      forward.addScaledVector(up, -forward.dot(up)).normalize();
      right.crossVectors(up, forward);
      base.set(x, contact.height, z).addScaledVector(up, t.lift);

      // The board across its line: past a carve's own few degrees of lag it sweeps snow aside,
      // and the same snow spread over a wider swath leaves it shallower.
      const yaw = view.heading + view.shifty - view.course;
      const narrow = t.pisteWidth + (t.width - t.pisteWidth) * snow;
      const swept = t.cut * Math.max(0, Math.abs(Math.sin(yaw)) - Math.sin(t.carveSlip));
      const width = narrow + swept;
      const depth = (t.depth * narrow) / width;
      const ce = Math.cos(params.light.sunElevation);
      toSun.set(Math.sin(params.light.sunAzimuth) * ce, Math.sin(params.light.sunElevation), -Math.cos(params.light.sunAzimuth) * ce);
      const sunAcross = toSun.dot(right); // + the sun is to the right of the line
      const sunUp = Math.max(toSun.dot(up), 0.05);
      const low = Math.min(1, Math.abs(sunAcross) / sunUp);
      // The sun-side lip shades the floor this far across, as a fraction of the width.
      const shadow = Math.min(0.9, (depth * Math.abs(sunAcross)) / sunUp / width);

      if (has) {
        const v = cursor * 2 * ACROSS;
        for (let c = 0; c < ACROSS; c++) put(v + c, c * STRIDE);
      }
      for (let c = 0; c < ACROSS; c++) {
        const side = c - 1; // −1 left, 0 middle, +1 right
        const r = c * STRIDE;
        row[r] = base.x + right.x * side * width * 0.5;
        row[r + 1] = base.y + right.y * side * width * 0.5;
        row[r + 2] = base.z + right.z * side * width * 0.5;
        row[r + 3] = side;
        row[r + 4] = along;
        row[r + 5] = snow;
        row[r + 6] = (sunAcross >= 0 ? 1 : -1) * Math.max(low, 1e-3);
        row[r + 7] = shadow;
      }
      if (has) {
        const v = cursor * 2 * ACROSS + ACROSS;
        for (let c = 0; c < ACROSS; c++) put(v + c, c * STRIDE);
        touched(positionAttribute);
        touched(trackAttribute);
        touched(shadowAttribute);
        cursor = (cursor + 1) % MAX_SEGMENTS;
        segments = Math.min(segments + 1, MAX_SEGMENTS);
        geometry.setDrawRange(0, segments * (ACROSS - 1) * 6);
      }
      has = true;
    },

    clear,
  };
}
