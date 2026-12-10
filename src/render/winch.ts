import * as THREE from 'three';
import type { RiderState } from '../sim/state.ts';
import type { Vec3 } from '../sim/vec3.ts';

/**
 * The winch, drawn: a post where it stands, and while you're towed the rope from your hands to
 * it, straight. Render only — reads the sim's winch fields, never writes them.
 */
export function createWinchView(scene: THREE.Scene): { update(state: RiderState, rider: Vec3): void } {
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.1, 0.6), new THREE.MeshStandardMaterial({ color: 0xd8325a, roughness: 0.6 }));
  post.visible = false;
  scene.add(post);
  const points = new Float32Array(6);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  const rope = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0x2b2b2b }));
  rope.frustumCulled = false;
  rope.visible = false;
  scene.add(rope);
  return {
    update(state, rider) {
      post.visible = state.winchSet;
      if (!state.winchSet) {
        rope.visible = false;
        return;
      }
      post.position.set(state.winchX, state.winchY - 0.45, state.winchZ);
      rope.visible = state.towed;
      if (!state.towed) return;
      points.set([rider.x, rider.y + 0.9, rider.z, state.winchX, state.winchY, state.winchZ]);
      const attr = geometry.attributes.position;
      if (attr) attr.needsUpdate = true;
    },
  };
}
