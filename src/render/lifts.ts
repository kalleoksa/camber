import * as THREE from 'three';
import { glow } from './lamps.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PlacedLift } from '../sim/obstacles.ts';

/**
 * The lifts as drawn (sim/lifts.ts, sim/obstacles.ts): pylons and stations at the size the sim
 * stops you at, two cables each with a little sag, and the carriers hanging still on them.
 *
 * In two groups: `near`, what stands on the ridden ground, for the park's own pass; `far`, what
 * stands past it, for the scenery's far pass (render/scenery.ts), where the mountains in front
 * of it hide it. A span that crosses from one to the other is in both.
 */
const SAG = 0.015; // of a span's length, the cable's dip at its middle
const SPAN_STEPS = 8; // line pieces a span is drawn with
const STATION_CABLE = 0.75; // of a station's height, where the cables leave it
const CARRIER: Record<string, { every: number; drop: number }> = {
  tbar: { every: 12, drop: 4 }, // m apart along a cable; m from the cable to the carrier
  chair: { every: 14, drop: 2.6 },
  gondola: { every: 45, drop: 2.2 },
};

const STEEL = new THREE.MeshLambertMaterial({ color: 0x8b939d });
const HOUSE = new THREE.MeshLambertMaterial({ color: 0x5f6873 });
const SEAT = new THREE.MeshLambertMaterial({ color: 0x2d333a });
const CABLE = new THREE.LineBasicMaterial({ color: 0x2a2d31 });
// A light pole's lit head (LiftKind.lamp): its own brightness, whatever the hour — not tone mapped, not hazed.
const LAMP = new THREE.MeshBasicMaterial({ color: 0xfff4d8, toneMapped: false, fog: false });

function carrierGeometry(kind: string): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number): void => {
    parts.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed());
  };
  if (kind === 'chair') {
    box(0.06, 2.4, 0.06, 0, -1.2, 0); // hanger
    box(1.9, 0.12, 0.6, 0, -2.45, 0); // seat, facing the way it travels
    box(1.9, 0.6, 0.08, 0, -2.1, -0.3); // back
  } else if (kind === 'gondola') {
    box(0.08, 0.8, 0.08, 0, -0.4, 0);
    box(1.8, 1.9, 1.8, 0, -1.8, 0);
  } else {
    box(0.04, 3.6, 0.04, 0, -1.8, 0); // T-bar rope
    box(1.0, 0.08, 0.08, 0, -3.65, 0);
  }
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('carrier geometry did not merge');
  return merged;
}

type Bucket = { near: THREE.Matrix4[]; far: THREE.Matrix4[] };
const bucket = (): Bucket => ({ near: [], far: [] });

export type LiftMeshes = { near: THREE.Group; far: THREE.Group; dispose(): void };

export function createLiftMeshes(lifts: readonly PlacedLift[]): LiftMeshes {
  const pylons = bucket();
  const arms = bucket();
  const stations = bucket();
  const lamps = bucket();
  const stars: { near: number[]; far: number[] } = { near: [], far: [] }; // each lamp's glow, x, y, z
  const carriers = new Map<string, Bucket>();
  const cables: { near: number[]; far: number[] } = { near: [], far: [] };
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const put = (b: Bucket, ridden: boolean, pos: THREE.Vector3, yaw: number, scale: THREE.Vector3): void => {
    q.setFromAxisAngle(up, yaw);
    (ridden ? b.near : b.far).push(m.clone().compose(pos, q, scale));
  };

  for (const lift of lifts) {
    const k = lift.kind;
    const pts = lift.points;
    const last = pts.length - 1;
    // Each point's heading: along the line through it; and where its cables hang.
    const yaw = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)] ?? p;
      const b = pts[Math.min(last, i + 1)] ?? p;
      return Math.atan2(b.x - a.x, b.z - a.z);
    });
    // A row of light poles has a pole at its ends too, where a lift has its stations.
    const end = (i: number): boolean => (i === 0 || i === last) && !k.lamp;
    const top = pts.map((p, i) => p.y + (end(i) ? k.station[2] * STATION_CABLE : k.pylonHeight));
    pts.forEach((p, i) => {
      const y = yaw[i] ?? 0;
      if (end(i)) {
        const [l, w, h] = k.station;
        put(stations, p.ridden, new THREE.Vector3(p.x, p.y + h / 2, p.z), y, new THREE.Vector3(w, h, l));
      } else {
        put(pylons, p.ridden, new THREE.Vector3(p.x, p.y, p.z), y, new THREE.Vector3(k.pylonRadius, k.pylonHeight, k.pylonRadius));
        put(arms, p.ridden, new THREE.Vector3(p.x, p.y + k.pylonHeight, p.z), y, new THREE.Vector3(k.gauge + 1, 0.35, 0.35));
        if (k.lamp) {
          put(lamps, p.ridden, new THREE.Vector3(p.x, p.y + k.pylonHeight - 0.3, p.z), y, new THREE.Vector3(k.lamp, 0.3, 0.5));
          (p.ridden ? stars.near : stars.far).push(p.x, p.y + k.pylonHeight - 0.3, p.z);
        }
      }
    });
    // Cables and what hangs on them, span by span, either side.
    const spec = CARRIER[lift.kindName];
    for (let i = 0; i < last; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (!a || !b) continue;
      const ya = yaw[i] ?? 0;
      const yb = yaw[i + 1] ?? 0;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const into = [a.ridden || b.ridden ? cables.near : undefined, !a.ridden || !b.ridden ? cables.far : undefined];
      for (const side of [-1, 1]) {
        const off = (side * k.gauge) / 2;
        const ax = a.x + Math.cos(ya) * off;
        const az = a.z - Math.sin(ya) * off;
        const bx = b.x + Math.cos(yb) * off;
        const bz = b.z - Math.sin(yb) * off;
        const at = (t: number): [number, number, number] => [ax + (bx - ax) * t, (top[i] ?? 0) + ((top[i + 1] ?? 0) - (top[i] ?? 0)) * t - 4 * SAG * len * t * (1 - t), az + (bz - az) * t];
        for (let s = 0; s < SPAN_STEPS; s++) {
          const p0 = at(s / SPAN_STEPS);
          const p1 = at((s + 1) / SPAN_STEPS);
          for (const list of into) list?.push(...p0, ...p1);
        }
        if (!spec) continue;
        let c = carriers.get(lift.kindName);
        if (!c) {
          c = bucket();
          carriers.set(lift.kindName, c);
        }
        // Travelling up the line on one side, down it on the other.
        const face = Math.atan2(b.x - a.x, b.z - a.z) + (side > 0 ? 0 : Math.PI);
        for (let d = spec.every / 2; d < len; d += spec.every) {
          const [x, y, z] = at(d / len);
          put(c, a.ridden || b.ridden, new THREE.Vector3(x, y, z), face, new THREE.Vector3(1, 1, 1));
        }
      }
    }
  }

  const near = new THREE.Group();
  const far = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const instanced = (geometry: THREE.BufferGeometry, material: THREE.Material, b: Bucket): void => {
    disposables.push(geometry);
    for (const [list, group] of [
      [b.near, near],
      [b.far, far],
    ] as const) {
      if (list.length === 0) continue;
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((mat, i) => mesh.setMatrixAt(i, mat));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      mesh.castShadow = group === near;
      mesh.receiveShadow = group === near;
      group.add(mesh);
      disposables.push(mesh);
    }
  };
  // Unit shapes, scaled per instance: a pylon tapering to its top, a crossarm, a station.
  instanced(new THREE.CylinderGeometry(0.6, 1, 1, 8).translate(0, 0.5, 0), STEEL, pylons);
  instanced(new THREE.BoxGeometry(1, 1, 1), STEEL, arms);
  instanced(new THREE.BoxGeometry(1, 1, 1), HOUSE, stations);
  instanced(new THREE.BoxGeometry(1, 1, 1), LAMP, lamps);
  for (const [list, group] of [
    [stars.near, near],
    [stars.far, far],
  ] as const) {
    if (list.length === 0) continue;
    const points = glow(list, 0xfff4d8, 6);
    group.add(points);
    disposables.push(points.geometry, points.material as THREE.Material);
  }
  for (const [kind, c] of carriers) instanced(carrierGeometry(kind), SEAT, c);
  for (const [list, group] of [
    [cables.near, near],
    [cables.far, far],
  ] as const) {
    if (list.length === 0) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    const lines = new THREE.LineSegments(geometry, CABLE);
    lines.frustumCulled = false;
    group.add(lines);
    disposables.push(geometry);
  }
  return {
    near,
    far,
    dispose() {
      near.removeFromParent();
      far.removeFromParent();
      for (const d of disposables) d.dispose();
    },
  };
}
