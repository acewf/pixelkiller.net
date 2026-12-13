/** Plan units to plate px. */
export const U = 40;

/** A point on the plates' view (the floor's yaw, flattened, as `ISO` draws it) at height y: SVG x,y. */
export const at = (x: number, y: number, z: number) => `${Math.round((x - z) * 0.707 * U)},${Math.round((x + z) * 0.409 * U - y * 0.82 * U)}`;

/** A colour darkened to `k` of itself, as the cube's side faces are. */
const shade = (hex: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("")}`;

/**
 * A box from (x0, y0, z0) to (x1, y1, z1): its two faces toward the viewer in the cube's side tones and its top.
 * Drawn back to front by the caller.
 */
export function IsoBox({ b: [x0, y0, z0, x1, y1, z1], fill }: { b: readonly number[]; fill: string }) {
  return (
    <g>
      <polygon points={`${at(x0, y0, z1)} ${at(x1, y0, z1)} ${at(x1, y1, z1)} ${at(x0, y1, z1)}`} fill={shade(fill, 0.42)} />
      <polygon points={`${at(x1, y0, z0)} ${at(x1, y0, z1)} ${at(x1, y1, z1)} ${at(x1, y1, z0)}`} fill={shade(fill, 0.63)} />
      <polygon points={`${at(x0, y1, z0)} ${at(x1, y1, z0)} ${at(x1, y1, z1)} ${at(x0, y1, z1)}`} fill={fill} />
    </g>
  );
}
