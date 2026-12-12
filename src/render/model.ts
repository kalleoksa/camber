import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * The rider's rigid gear is modelled, not generated: scripts/model-gear.py writes the files
 * in ./models. A file carries shape only. Its materials are names, and the game's own
 * palette supplies the material for each name, so colour stays in code.
 */
export async function loadModel(url: string): Promise<THREE.Group> {
  // The node scripts import these files for their data and never draw: nothing to load there.
  if (typeof document === 'undefined') return new THREE.Group();
  return (await new GLTFLoader().loadAsync(url)).scene;
}

/** A copy of one named object from a model, dressed in our materials by the file's material names. */
export function piece(model: THREE.Object3D, name: string, material: (name: string) => THREE.Material | undefined): THREE.Object3D {
  const found = model.getObjectByName(name);
  if (!found) throw new Error(`model has no object named "${name}"`);
  const copy = found.clone();
  copy.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const wanted = (o.material as THREE.Material).name;
    const ours = material(wanted);
    if (!ours) throw new Error(`model "${name}" asks for a material "${wanted}" the game has no colour for`);
    o.material = ours;
    o.castShadow = true;
  });
  return copy;
}
