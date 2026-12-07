// Dijkstra e A* sobre o grafo exportado pelo Python (maze.json).
// Sem dependência do three.js: pode ser testado sozinho.

export const key = ([x, y, z]) => `${x},${y},${z}`;

/** Lista de adjacência: Map "x,y,z" -> [{ to: "x,y,z", w: peso }] */
export function buildGraph(maze) {
  const adj = new Map();
  for (const n of maze.nodes) adj.set(key(n), []);
  for (const [u, v, w] of maze.edges) {
    adj.get(key(u)).push({ to: key(v), w });
    adj.get(key(v)).push({ to: key(u), w });
  }
  return adj;
}

/** Heap binário mínimo: pop em O(log n). */
class MinHeap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(item, prio) {
    const a = this.a;
    a.push([prio, item]);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top[1];
  }
}

/** Heurística de Manhattan. minStep = menor custo de um passo (1.0 no projeto). */
export function manhattan(a, b, minStep = 1) {
  const [ax, ay] = a.split(",").map(Number);
  const [bx, by] = b.split(",").map(Number);
  return (Math.abs(ax - bx) + Math.abs(ay - by)) * minStep;
  // Com andares/elevadores, some aqui o termo de z sem superestimar o custo do elevador.
}

/**
 * Busca de menor caminho. Com h = () => 0 é Dijkstra; com Manhattan é A*.
 * Retorna { path, cost, visited, explored }:
 *   visited  = nós na ordem em que foram expandidos (para animar a busca)
 *   explored = visited.length (contador exibido na página)
 */
function search(adj, start, goal, h) {
  const dist = new Map([[start, 0]]);
  const prev = new Map();
  const closed = new Set();
  const visited = [];
  const open = new MinHeap();
  open.push(start, h(start, goal));

  while (open.size) {
    const u = open.pop();
    if (closed.has(u)) continue;          // entrada obsoleta do heap
    closed.add(u);
    visited.push(u);
    if (u === goal) break;

    for (const { to, w } of adj.get(u)) {
      const nd = dist.get(u) + w;
      if (nd < (dist.get(to) ?? Infinity)) {
        dist.set(to, nd);
        prev.set(to, u);
        open.push(to, nd + h(to, goal));
      }
    }
  }

  if (!dist.has(goal)) return { path: [], cost: Infinity, visited, explored: visited.length };
  const path = [goal];
  while (path[0] !== start) path.unshift(prev.get(path[0]));
  return { path, cost: dist.get(goal), visited, explored: visited.length };
}

export const dijkstra = (adj, start, goal) => search(adj, start, goal, () => 0);
export const astar = (adj, start, goal, minStep = 1) =>
  search(adj, start, goal, (n, g) => manhattan(n, g, minStep));