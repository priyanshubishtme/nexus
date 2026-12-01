/** Deterministic force-directed layout (seeded), used by the knowledge graph and project network. */
export interface GNode {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

function seeded(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export function layout(ids: string[], edges: [string, string][], opts: { dims?: 2 | 3; iterations?: number; spread?: number } = {}): Map<string, GNode> {
  const dims = opts.dims ?? 3;
  const spread = opts.spread ?? 6;
  const nodes = new Map<string, GNode>();
  for (const id of ids) {
    const r = seeded(id);
    nodes.set(id, { id, x: (r() - 0.5) * spread, y: (r() - 0.5) * spread, z: dims === 3 ? (r() - 0.5) * spread : 0, vx: 0, vy: 0, vz: 0 });
  }
  const list = [...nodes.values()];
  const valid = edges.filter(([a, b]) => nodes.has(a) && nodes.has(b) && a !== b);
  const iterations = opts.iterations ?? 220;
  for (let it = 0; it < iterations; it++) {
    const cool = 1 - it / iterations;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let dz = a.z - b.z;
        let d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 0.01) {
          dx = 0.1;
          d2 = 0.01;
        }
        const f = 1.4 / d2;
        a.vx += dx * f;
        a.vy += dy * f;
        a.vz += dz * f;
        b.vx -= dx * f;
        b.vy -= dy * f;
        b.vz -= dz * f;
      }
    }
    for (const [ia, ib] of valid) {
      const a = nodes.get(ia)!;
      const b = nodes.get(ib)!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.01;
      const f = (d - 1.8) * 0.06;
      a.vx += (dx / d) * f;
      a.vy += (dy / d) * f;
      a.vz += (dz / d) * f;
      b.vx -= (dx / d) * f;
      b.vy -= (dy / d) * f;
      b.vz -= (dz / d) * f;
    }
    for (const n of list) {
      n.vx -= n.x * 0.01;
      n.vy -= n.y * 0.01;
      n.vz -= n.z * 0.01;
      n.x += n.vx * 0.5 * cool;
      n.y += n.vy * 0.5 * cool;
      if (dims === 3) n.z += n.vz * 0.5 * cool;
      n.vx *= 0.6;
      n.vy *= 0.6;
      n.vz *= 0.6;
    }
  }
  return nodes;
}
