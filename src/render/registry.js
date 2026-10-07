// Global access to the active look, so world/entity modules never construct materials themselves.
//   mat(slot, opts)      -> material for a semantic slot (see render/materials.js SLOTS)
//   patch(material, o)   -> look's lighting patch (streetlights / lit windows) for custom materials
let current = null;
export function setLook(look) { current = look; }
export function getLook() { return current; }
export const mat = (slot, opts) => current.materials.get(slot, opts);
export const patch = (m, o) => current.patchMaterial(m, o);
// glTF materials enter the active look here (paint recolour, lighting patch; a photoreal look may substitute)
export const adoptMaterial = (m, o) => current.materials.adopt ? current.materials.adopt(m, o) : m;
