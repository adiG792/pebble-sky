// Rig-independent poser for Bob's 3D mascot (ported from Notchling, MIT).
import * as THREE from "three";

const ARM_REST_TARGET = [
  ["lUpperArm", new THREE.Vector3(0.12, -1, -0.02)],
  ["rUpperArm", new THREE.Vector3(-0.12, -1, -0.02)],
  ["lForeArm", new THREE.Vector3(0.06, -1, 0.1)],
  ["rForeArm", new THREE.Vector3(-0.06, -1, 0.1)],
];
const SHOULDER_LIFT = 0.5;

const _e = new THREE.Euler(0, 0, 0, "YXZ");
const _w = new THREE.Quaternion();
const _p = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _t = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _o = new THREE.Vector3();
const FINGER = /(Thumb|Index|Middle|Ring|Pinky)\d$/;
const _fe = new THREE.Euler(0, 0, 0, "XYZ");

export class Poser {
  constructor(root, map) {
    this.root = root;
    this.map = map;
    this.rest = new Map();
    this.logical = new Map();
    this.aim = new Map();
    this.axis = new Map(
      ARM_REST_TARGET.map(([n, v]) => [n, v.clone().normalize()]),
    );
    this.hipsRest = map.get("hips")?.position.clone();
    for (const b of map.bones) this.rest.set(b, b.quaternion.clone());
    for (const name of [...map.names()]) this.logical.set(map.get(name), name);

    const rootInv = root.getWorldQuaternion(new THREE.Quaternion()).invert();
    for (const [name, target] of ARM_REST_TARGET) {
      this.apply({});
      const bone = map.get(name);
      const child = bone?.children.find((c) => c.isBone);
      if (!bone || !child) continue;
      const dir = child
        .getWorldPosition(new THREE.Vector3())
        .sub(bone.getWorldPosition(new THREE.Vector3()));
      this.aim.set(
        name,
        new THREE.Quaternion().setFromUnitVectors(
          dir.applyQuaternion(rootInv).normalize(),
          target.clone().normalize(),
        ),
      );
    }
  }

  lift(side, pose) {
    const rot = pose[`${side}UpperArm`];
    if (!rot) return 0;
    const y = _v
      .copy(this.axis.get(`${side}UpperArm`))
      .applyEuler(_e.set(rot[0], rot[1], rot[2])).y;
    return SHOULDER_LIFT * THREE.MathUtils.smoothstep(y, -0.2, 0.9);
  }

  apply(pose) {
    this.root.updateMatrixWorld(true);
    const rootQ = this.root.getWorldQuaternion(_r);
    const hips = this.map.get("hips");
    const move = pose.hipsMove;
    if (hips && this.hipsRest) {
      _v.copy(this.hipsRest);
      if (move) {
        hips.parent
          .localToWorld(_v)
          .add(_o.set(move[0], move[1], move[2]).applyQuaternion(rootQ));
        hips.parent.worldToLocal(_v);
      }
      hips.position.copy(_v);
    }
    const lift = { l: this.lift("l", pose), r: this.lift("r", pose) };
    const added = { l: 0, r: 0 };
    for (const bone of this.map.bones) {
      const q0 = this.rest.get(bone);
      const name = this.logical.get(bone);
      let rot = name ? pose[name] : undefined;
      const aim = name ? this.aim.get(name) : undefined;
      const side = name?.[0];
      if (name === "lShoulder" || name === "rShoulder") {
        const s = side === "l" ? 1 : -1;
        const z = rot?.[2] ?? 0;
        const zt = s * Math.max(s * z, lift[side]);
        added[side] = zt - z;
        if (zt) rot = [rot?.[0] ?? 0, rot?.[1] ?? 0, zt];
      }
      if (rot && FINGER.test(name)) {
        bone.quaternion
          .copy(q0)
          .multiply(_t.setFromEuler(_fe.set(rot[0], rot[1], rot[2])));
      } else if (!rot && !aim) {
        bone.quaternion.copy(q0);
      } else {
        _w.identity();
        if (rot) _w.setFromEuler(_e.set(rot[0], rot[1], rot[2]));
        if (rot?.[3] && this.axis.has(name)) {
          _w.multiply(_t.setFromAxisAngle(this.axis.get(name), rot[3]));
        }
        if (aim) _w.multiply(aim);
        if ((name === "lUpperArm" || name === "rUpperArm") && added[side]) {
          _w.multiply(_t.setFromEuler(_e.set(0, 0, -added[side])));
        }
        _w.premultiply(rootQ).multiply(_p.copy(rootQ).invert());
        bone.parent.getWorldQuaternion(_p);
        bone.quaternion
          .copy(_p)
          .invert()
          .multiply(_w)
          .multiply(_p)
          .multiply(q0);
      }
      bone.updateWorldMatrix(false, false);
    }
  }
}
