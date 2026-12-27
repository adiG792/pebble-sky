// Logical name -> [Meshy name, Mixamo name (without the "mixamorig" prefix)].
// Ported from Notchling (MIT) to pure ES module for Pebble Sky.
const SIDES = { l: "Left", r: "Right" };
const TABLE = {
  hips: ["Hips", "Hips"],
  spine: ["Spine02", "Spine"],
  chest: ["Spine01", "Spine1"],
  upperChest: ["Spine", "Spine2"],
  neck: ["neck", "Neck"],
  head: ["Head", "Head"],
};
for (const [s, Side] of Object.entries(SIDES)) {
  Object.assign(TABLE, {
    [`${s}Shoulder`]: [`${Side}Shoulder`, `${Side}Shoulder`],
    [`${s}UpperArm`]: [`${Side}Arm`, `${Side}Arm`],
    [`${s}ForeArm`]: [`${Side}ForeArm`, `${Side}ForeArm`],
    [`${s}Hand`]: [`${Side}Hand`, `${Side}Hand`],
    [`${s}UpperLeg`]: [`${Side}UpLeg`, `${Side}UpLeg`],
    [`${s}LowerLeg`]: [`${Side}Leg`, `${Side}Leg`],
    [`${s}Foot`]: [`${Side}Foot`, `${Side}Foot`],
    [`${s}Toe`]: [`${Side}ToeBase`, `${Side}ToeBase`],
  });
  for (const f of ["Thumb", "Index", "Middle", "Ring", "Pinky"]) {
    for (const j of [1, 2, 3]) {
      TABLE[`${s}${f}${j}`] = [null, `${Side}Hand${f}${j}`];
    }
  }
}

export const LOGICAL_BONES = Object.keys(TABLE);
const MIXAMO_PREFIX = /^mixamorig\d*:?/;

export class BoneMap {
  constructor(root) {
    const bones = [];
    root.traverse((o) => {
      if (o.isBone) bones.push(o);
    });
    this.bones = bones;
    this.rig = bones.some((b) => MIXAMO_PREFIX.test(b.name))
      ? "mixamo"
      : bones.some((b) => b.name === "Spine01")
        ? "meshy"
        : "unknown";
    this.map = new Map();
    const byName = new Map(
      bones.map((b) => [b.name.replace(MIXAMO_PREFIX, ""), b]),
    );
    for (const [logical, [meshy, mixamo]] of Object.entries(TABLE)) {
      const b = byName.get(this.rig === "meshy" ? (meshy ?? "") : mixamo);
      if (b) this.map.set(logical, b);
    }
    this.missing = LOGICAL_BONES.filter((n) => !this.map.has(n));
  }

  get(logical) {
    return this.map.get(logical);
  }

  names() {
    return this.map.keys();
  }
}
