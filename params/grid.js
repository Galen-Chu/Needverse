// The world grid shared by every theme (SA 8.2 layer 3): the structure field is sampled on this lattice,
// and the XZ culling grid sorts every instanced buffer.
export const NX = 512, NY = 80, NZ = 512, VS = 0.75, OX = -192, OY = -56, OZ = -192;
export const CELLS = 16, CELLW = 24; // culling grid over XZ
export const NCHUNK = 7; // 3 small + 3 large rock chunk meshes + pebbles
