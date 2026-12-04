import * as THREE from 'three';
import type { Params } from '../sim/params.ts';
import { createContact, type Terrain } from '../sim/terrain.ts';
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

const FRAGMENT = `
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = dot(d, d);
    if (r > 0.25) discard;
    gl_FragColor = vec4(1.0, 1.0, 1.0, vAlpha * (1.0 - r * 4.0));
  }
`;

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
export function createSpray(): Spray {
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

  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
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
// Vertices across a track, left to right: berm, lip, wall foot, the shadow's edge (two, 1 cm
// apart, so it is crisp), wall foot, lip, berm.
const ACROSS = 8;
const EDGE = 0.005; // m, half the shadow edge's softness
const WALL = 0.02; // m, how much of a wall shows from above
const TELEPORT = 5; // m in one frame: only a reset moves the rider that far

/**
 * The board's line in the snow: a ribbon laid on the surface behind the board while it is on
 * the snow, blended as twice the snow times its colour, so 0.5 leaves the snow as it is, under
 * darkens and over lightens — a lit ribbon would come out flat white next to sunlit snow.
 * In powder a trench `depth` deep: the lip on the sun's side throws a crisp shadow across the
 * floor, as long as the sun is low; the far wall faces the sun and is bright; the displaced
 * snow banks up in berms either side. On the piste a thin cut line. Turned across its line —
 * a shifty, a speed check — the board cuts a wider swath. The oldest segment is overwritten
 * when the buffer is full.
 */
export type Tracks = { object: THREE.Mesh; update(view: RiderView, terrain: Terrain, params: Params): void; clear(): void };

export function createTracks(): Tracks {
  const verts = MAX_SEGMENTS * 2 * ACROSS;
  const positions = new Float32Array(verts * 3);
  const colours = new Float32Array(verts * 3);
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
  const colourAttribute = new THREE.BufferAttribute(colours, 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', positionAttribute);
  geometry.setAttribute('color', colourAttribute);
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.setDrawRange(0, 0);

  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.SrcColorFactor, // src·dst + dst·src: twice the snow times the colour
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const object = new THREE.Mesh(geometry, material);
  object.frustumCulled = false;
  // The blend works on what reaches the screen, so the colour must come out of the sRGB
  // conversion as written: 0.5 on screen is no change.
  const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

  const contact = createContact();
  const up = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const base = new THREE.Vector3();
  const toSun = new THREE.Vector3();
  // This point's cross-section, kept to join the next one to: per column x, y, z, shade.
  const row = new Float32Array(ACROSS * 4);
  const across = new Float32Array(ACROSS); // m from the middle, + right
  const shades = new Float32Array(ACROSS); // × the snow's brightness, 1 as it is
  let has = false;
  let cursor = 0;
  let segments = 0;
  let lastX = 0; // the rider last frame, to tell a reset from riding
  let lastZ = 0;

  const put = (v: number, r: number): void => {
    positions[v * 3] = row[r] ?? 0;
    positions[v * 3 + 1] = row[r + 1] ?? 0;
    positions[v * 3 + 2] = row[r + 2] ?? 0;
    const shade = row[r + 3] ?? 1;
    colours[v * 3] = linear(shade * 0.5);
    colours[v * 3 + 1] = linear(shade * 0.5);
    colours[v * 3 + 2] = linear(Math.min(1, shade < 1 ? shade + 0.06 : shade) * 0.5); // shade in snow is blue
  };
  const touched = (attribute: THREE.BufferAttribute): void => {
    attribute.addUpdateRange(cursor * 2 * ACROSS * 3, 2 * ACROSS * 3);
    attribute.needsUpdate = true;
  };

  return {
    object,

    update(view, terrain, params) {
      const t = params.tracks;
      const x = view.position.x;
      const z = view.position.z;
      // A reset puts the rider back on the same line, and the last run's track under this
      // one stacks into stripes: start clean.
      if ((x - lastX) ** 2 + (z - lastZ) ** 2 > TELEPORT * TELEPORT) this.clear();
      lastX = x;
      lastZ = z;
      if (view.mode !== 'grounded' || view.speed < 1) {
        has = false;
        return;
      }
      if (has) {
        const dx = x - base.x;
        const dz = z - base.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < t.spacing * t.spacing) return;
        if (d2 > 16 * t.spacing * t.spacing) has = false; // a reset or a teleport, not a line
      }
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
      const half = 0.5 * (narrow + swept);
      const depth = (t.depth * snow * narrow) / (narrow + swept);
      const berm = t.berm * snow;
      const ce = Math.cos(params.light.sunElevation);
      toSun.set(Math.sin(params.light.sunAzimuth) * ce, Math.sin(params.light.sunElevation), -Math.cos(params.light.sunAzimuth) * ce);
      const sunAcross = toSun.dot(right); // + the sun is to the right of the line
      const sunUp = Math.max(toSun.dot(up), 0.05);
      // The sun's-side lip shades the floor out to this far from its wall.
      const shadow = Math.max(0, Math.min((depth * Math.abs(sunAcross)) / sunUp, 2 * (half - WALL) - 2 * EDGE));
      const fromRight = sunAcross > 0;
      const edgeAt = fromRight ? half - WALL - shadow : -half + WALL + shadow;

      across[0] = -half - berm;
      across[1] = -half;
      across[2] = -half + WALL;
      across[3] = edgeAt - EDGE;
      across[4] = edgeAt + EDGE;
      across[5] = half - WALL;
      across[6] = half;
      across[7] = half + berm;
      // Powder: the sun's side lip and berm catch it, its wall foot is in the shadow; the far
      // wall faces it. The piste: one even cut.
      const lit = 1 + (t.sunlit - 1) * Math.min(1, Math.abs(sunAcross) / sunUp);
      const near = shades; // reads left to right; mirrored below when the sun is on the right
      near[0] = 1;
      near[1] = t.lipShade;
      near[2] = t.shadowShade;
      near[3] = t.shadowShade;
      near[4] = t.floorShade;
      near[5] = t.floorShade;
      near[6] = lit;
      near[7] = 1;
      if (fromRight) {
        for (let c = 0; c < ACROSS / 2; c++) {
          const a = shades[c] ?? 1;
          shades[c] = shades[ACROSS - 1 - c] ?? 1;
          shades[ACROSS - 1 - c] = a;
        }
      }

      if (has) {
        const v = cursor * 2 * ACROSS;
        for (let c = 0; c < ACROSS; c++) put(v + c, c * 4);
      }
      for (let c = 0; c < ACROSS; c++) {
        const u = across[c] ?? 0;
        const inside = c > 0 && c < ACROSS - 1;
        const piste = inside ? t.pisteShade : 1;
        const r = c * 4;
        row[r] = base.x + right.x * u;
        row[r + 1] = base.y + right.y * u;
        row[r + 2] = base.z + right.z * u;
        row[r + 3] = piste + ((shades[c] ?? 1) - piste) * snow;
      }
      if (has) {
        const v = cursor * 2 * ACROSS + ACROSS;
        for (let c = 0; c < ACROSS; c++) put(v + c, c * 4);
        touched(positionAttribute);
        touched(colourAttribute);
        cursor = (cursor + 1) % MAX_SEGMENTS;
        segments = Math.min(segments + 1, MAX_SEGMENTS);
        geometry.setDrawRange(0, segments * (ACROSS - 1) * 6);
      }
      has = true;
    },

    clear() {
      has = false;
      cursor = 0;
      segments = 0;
      geometry.setDrawRange(0, 0);
    },
  };
}
