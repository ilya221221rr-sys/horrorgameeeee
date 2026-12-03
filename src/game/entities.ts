import * as THREE from "three";
import { M } from "./gfx";

const mk = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
  const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.castShadow = true; me.receiveShadow = true; return me;
};
const bx = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

export class Human {
  group = new THREE.Group();
  legL = new THREE.Group(); legR = new THREE.Group(); armL = new THREE.Group(); armR = new THREE.Group();
  phase = 0;
  constructor(kind: "sara" | "stalker") {
    const dark = kind === "stalker";
    const top = dark ? M.clothDark : M.clothBlue, pants = dark ? M.clothDark : M.clothPants;
    this.group.add(mk(bx(0.46, 0.62, 0.26), top, 0, 1.1, 0));
    this.legL.position.set(-0.12, 0.82, 0); this.legR.position.set(0.12, 0.82, 0);
    for (const l of [this.legL, this.legR]) { l.add(mk(bx(0.17, 0.82, 0.19), pants, 0, -0.41, 0)); this.group.add(l); }
    this.armL.position.set(-0.3, 1.4, 0); this.armR.position.set(0.3, 1.4, 0);
    for (const a of [this.armL, this.armR]) { a.add(mk(bx(0.12, 0.62, 0.14), top, 0, -0.31, 0)); if (!dark) a.add(mk(bx(0.1, 0.1, 0.12), M.skin, 0, -0.66, 0)); this.group.add(a); }
    if (dark) {
      const head = mk(new THREE.SphereGeometry(0.14, 12, 10), M.clothDark, 0, 1.58, 0.01); head.scale.set(1.15, 1.25, 1.25); this.group.add(head);
      const hood = mk(new THREE.ConeGeometry(0.2, 0.3, 10), M.clothDark, 0, 1.78, -0.03); this.group.add(hood);
      this.group.scale.setScalar(1.06);
    } else {
      this.group.add(mk(new THREE.SphereGeometry(0.12, 12, 10), M.skin, 0, 1.58, 0));
      const hair = mk(new THREE.SphereGeometry(0.135, 12, 10), M.hair, 0, 1.61, -0.02); hair.scale.set(1, 0.9, 1.05); this.group.add(hair);
      this.group.add(mk(bx(0.24, 0.35, 0.1), M.hair, 0, 1.45, -0.1));
      this.group.scale.setScalar(0.95);
    }
  }
  walk(dt: number, speed: number) {
    this.phase += dt * speed * 2.4;
    const s = Math.sin(this.phase) * Math.min(0.7, speed * 0.28);
    this.legL.rotation.x = s; this.legR.rotation.x = -s; this.armL.rotation.x = -s * 0.8; this.armR.rotation.x = s * 0.8;
  }
  still(dt = 0.1) {
    for (const p of [this.legL, this.legR, this.armL, this.armR]) p.rotation.x *= Math.max(0, 1 - dt * 6);
  }
}

export class Dog {
  group = new THREE.Group(); tail = new THREE.Group(); head = new THREE.Group(); legs: THREE.Mesh[] = []; body: THREE.Mesh;
  t = 0; lying = false; wag = 1;
  constructor() {
    this.body = mk(bx(0.34, 0.36, 0.85), M.fur, 0, 0.55, 0); this.group.add(this.body);
    this.group.add(mk(bx(0.3, 0.2, 0.4), M.furDark, 0, 0.62, 0.05));
    this.head.position.set(0, 0.8, 0.5);
    this.head.add(mk(bx(0.25, 0.25, 0.27), M.fur)); this.head.add(mk(bx(0.14, 0.12, 0.2), M.furDark, 0, -0.04, 0.2));
    this.head.add(mk(bx(0.05, 0.14, 0.08), M.furDark, -0.12, 0.1, -0.02)); this.head.add(mk(bx(0.05, 0.14, 0.08), M.furDark, 0.12, 0.1, -0.02));
    this.head.add(mk(bx(0.04, 0.04, 0.03), M.black, 0, -0.01, 0.31));
    this.group.add(this.head);
    for (const [x, z] of [[-0.12, 0.3], [0.12, 0.3], [-0.12, -0.3], [0.12, -0.3]]) { const l = mk(bx(0.09, 0.4, 0.09), M.fur, x, 0.2, z); this.legs.push(l); this.group.add(l); }
    this.tail.position.set(0, 0.7, -0.42); this.tail.add(mk(bx(0.06, 0.06, 0.34), M.furDark, 0, 0.08, -0.16)); this.tail.rotation.x = -0.6; this.group.add(this.tail);
  }
  setLie(b: boolean) {
    this.lying = b; this.body.position.y = b ? 0.3 : 0.55; this.head.position.y = b ? 0.5 : 0.8;
    this.legs.forEach((l) => (l.visible = !b)); this.tail.position.y = b ? 0.4 : 0.7;
  }
  update(dt: number, look?: THREE.Vector3) {
    this.t += dt;
    this.tail.rotation.y = Math.sin(this.t * 9 * this.wag) * 0.5 * this.wag;
    if (look) {
      const dx = look.x - this.group.position.x, dz = look.z - this.group.position.z;
      const target = Math.atan2(dx, dz) - this.group.rotation.y;
      const wrapped = Math.atan2(Math.sin(target), Math.cos(target));
      this.head.rotation.y += (Math.max(-1, Math.min(1, wrapped)) - this.head.rotation.y) * Math.min(1, dt * 4);
    }
  }
}

export function makeCar(body: THREE.Material, big = false) {
  const g = new THREE.Group(); const s = big ? 1.12 : 1;
  g.add(mk(bx(1.8, 0.62, 4.5), body, 0, 0.58, 0));
  g.add(mk(bx(1.66, 0.58, 2.5), M.carDark, 0, 1.15, -0.2));
  g.add(mk(bx(1.62, 0.06, 2.3), body, 0, 1.46, -0.2));
  for (const [x, z] of [[-0.9, 1.45], [0.9, 1.45], [-0.9, -1.45], [0.9, -1.45]]) {
    const w = mk(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 14), M.tire, x, 0.34, z); w.rotation.z = Math.PI / 2; g.add(w);
  }
  const head = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xfff0c0, emissiveIntensity: 0.0 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff1010, emissiveIntensity: 0.0 });
  for (const x of [-0.6, 0.6]) { g.add(mk(bx(0.35, 0.14, 0.05), head, x, 0.68, 2.26)); g.add(mk(bx(0.35, 0.14, 0.05), tail, x, 0.68, -2.26)); }
  g.userData.head = head; g.userData.tail = tail;
  if (big) { g.scale.set(1.08, 1.18, 1.1); }
  else g.scale.setScalar(s);
  return g;
}
