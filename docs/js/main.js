import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildGraph, dijkstra, astar } from "./search.js";

const $ = (id) => document.getElementById(id);

async function fetchJSON(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ---------- 0. Qual tela mostrar? ----------
// Sem ?maze= na URL: página de seleção. Com ?maze=arquivo.json: visualizador 3D.
const mazeFile = new URLSearchParams(location.search).get("maze");

if (mazeFile && /^[\w.-]+\.json$/.test(mazeFile)) {
  $("loading").hidden = false;
  try {
    const maze = await fetchJSON(`data/${mazeFile}`);
    $("loading").hidden = true;
    startViewer(maze);
  } catch (err) {
    $("loading").hidden = true;
    history.replaceState(null, "", "./");
    showMenu(`Não foi possível abrir "${mazeFile}" (${err.message}).`);
  }
} else {
  showMenu();
}

// =====================================================================
// Página de seleção: lista os labirintos de data/index.json
// =====================================================================
async function showMenu(error) {
  document.body.classList.add("menu-page");
  $("menu").hidden = false;
  const status = $("menu-status");
  const alert = (text) => { status.textContent = text; status.hidden = false; };
  if (error) alert(error);

  let mazes;
  try {
    mazes = await fetchJSON("data/index.json");
  } catch {
    alert("Não encontrei data/index.json. Gere os labirintos com src/export_json.py.");
    return;
  }
  if (!mazes.length) { alert("Nenhum labirinto em data/."); return; }
  $("menu-count").textContent =
    `${mazes.length} ${mazes.length === 1 ? "labirinto disponível" : "labirintos disponíveis"}`;

  const list = $("maze-list");
  for (const m of mazes) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.className = "card";
    a.href = `?maze=${encodeURIComponent(m.file)}`;
    a.innerHTML = `
      <div class="thumb"><canvas aria-hidden="true"></canvas></div>
      <div class="card-body">
        <strong>${m.width} × ${m.height}</strong>
        <div class="chips">
          <span class="chip">${m.loop_percentage}% de loops</span>
          <span class="chip">${m.width * m.height} células</span>
        </div>
        <small>seed ${m.seed}</small>
      </div>`;
    li.appendChild(a);
    list.appendChild(li);

    // miniatura desenhada a partir da grade ASCII (carrega em paralelo)
    const thumb = a.querySelector(".thumb");
    fetchJSON(`data/${m.file}`)
      .then((d) => drawThumb(thumb.querySelector("canvas"), d.grid))
      .catch(() => {})
      .finally(() => thumb.classList.add("loaded"));
  }
}

/** Desenha a grade num canvas, com corredores 3× mais largos que as paredes. */
function drawThumb(canvas, grid) {
  const W = 1, C = 3;
  const size = (i) => (i % 2 === 0 ? W : C);
  const start = (i) => Math.ceil(i / 2) * W + Math.floor(i / 2) * C;
  const rows = grid.length, cols = grid[0].length;
  canvas.width = start(cols - 1) + W;
  canvas.height = start(rows - 1) + W;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#12161b";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#7d8b9c";
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      if (grid[r][c] === "#") ctx.fillRect(start(c), start(r), size(c), size(r));
  canvas.classList.add("ready");
}

/** Liga um grupo de botões .segmented; devolve { value, set(v) }. */
function segmented(id, onChange) {
  const el = $(id);
  const set = (v) => { for (const b of el.children) b.setAttribute("aria-pressed", b.dataset.value === v); };
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    set(b.dataset.value);
    onChange?.(b.dataset.value);
  });
  return {
    get value() { return el.querySelector('[aria-pressed="true"]').dataset.value; },
    set,
  };
}

// =====================================================================
// Visualizador 3D
// =====================================================================
function startViewer(maze) {
  // ---------- 1. Dimensões do labirinto gerado pelo Python ----------
  const rows = maze.grid.length;       // 2*altura + 1
  const cols = maze.grid[0].length;    // 2*largura + 1

  // Na grade ASCII, índices pares são linhas de parede e ímpares são corredores.
  // No mundo 3D, cada parede tem WALL de espessura e cada corredor CORRIDOR de largura.
  const WALL = 2, CORRIDOR = 6;
  const thick = (i) => (i % 2 === 0 ? WALL : CORRIDOR);
  const startOf = (i) => Math.ceil(i / 2) * WALL + Math.floor(i / 2) * CORRIDOR;
  const worldW = startOf(cols - 1) + WALL;   // largura total (eixo x)
  const worldD = startOf(rows - 1) + WALL;   // profundidade total (eixo z)
  // centro, no mundo, do índice i da grade (labirinto centralizado na origem)
  const centerX = (c) => startOf(c) + thick(c) / 2 - worldW / 2;
  const centerZ = (r) => startOf(r) + thick(r) / 2 - worldD / 2;

  // ---------- Painel ----------
  $("panel").hidden = false;
  document.title = `Labirinto ${maze.width}×${maze.height} · Labirinto 3D`;
  $("maze-title").textContent = `Labirinto ${maze.width} × ${maze.height}`;
  $("maze-meta").innerHTML = [
    `${maze.loop_percentage}% de loops`,
    `${maze.width * maze.height} células`,
    `seed ${maze.seed}`,
  ].map((t) => `<span class="chip">${t}</span>`).join("");

  $("collapse").addEventListener("click", (e) => {
    const collapsed = $("panel").classList.toggle("collapsed");
    e.currentTarget.textContent = collapsed ? "▸" : "▾";
    e.currentTarget.setAttribute("aria-expanded", !collapsed);
  });

  // ---------- 2. Cena, câmera e renderizador ----------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0f1216);

  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 5000);
  const size = Math.max(worldW, worldD);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  document.body.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.05;   // não deixa a câmera ir para baixo do chão

  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1a1d22, 1.0));
  const sun = new THREE.DirectionalLight(0xffffff, 1.3);
  sun.position.set(size, size * 1.5, size * 0.5);
  scene.add(sun);

  // ---------- 3. Chão ----------
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(worldW, worldD),
    new THREE.MeshStandardMaterial({ color: 0x2b313a })
  );
  floor.rotation.x = -Math.PI / 2;   // o plano nasce em pé; deita ele
  scene.add(floor);

  // ---------- 4. Paredes: cada '#' vira um cubo ----------
  const wallCells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (maze.grid[r][c] === "#") wallCells.push([c, r]);
    }
  }

  // InstancedMesh: milhares de cubos desenhados numa única chamada à GPU
  const walls = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 10, 1),
    new THREE.MeshStandardMaterial({ color: 0x6c7a89 }),
    wallCells.length
  );

  const matrix = new THREE.Matrix4();
  const noRotation = new THREE.Quaternion();
  const pos = new THREE.Vector3(), scale = new THREE.Vector3();
  wallCells.forEach(([c, r], i) => {
    // cada bloco é esticado para a espessura da sua linha/coluna (WALL ou CORRIDOR)
    pos.set(centerX(c), 0.5, centerZ(r));
    scale.set(thick(c), 1, thick(r));
    walls.setMatrixAt(i, matrix.compose(pos, noRotation, scale));
  });
  walls.instanceMatrix.needsUpdate = true;
  scene.add(walls);

  // ---------- 5. Câmera: enquadramento e as vistas "perspectiva" e "de cima" ----------
  let camTween = null;

  // No desktop o painel cobre a esquerda da tela: desloca o centro da imagem para a direita
  const panelInset = () => (innerWidth > 640 ? $("panel").offsetWidth + 16 : 0);
  function updateViewOffset() {
    camera.aspect = innerWidth / innerHeight;
    camera.setViewOffset(innerWidth, innerHeight, -panelInset() / 2, 0, innerWidth, innerHeight);
  }
  updateViewOffset();

  function viewPose(kind) {
    // distância para o labirinto inteiro caber na área visível (com folga)
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const aspect = (innerWidth - panelInset()) / innerHeight;
    const d = Math.max(worldD / 2 / half, worldW / 2 / (half * aspect)) * 1.1;
    return kind === "top"
      ? new THREE.Vector3(0, d + 6, 0.01)         // 0.01: evita a singularidade do OrbitControls
      : new THREE.Vector3(0, d * 0.92, d * 0.7);  // oblíqua: a borda da frente fica mais perto
  }

  function setView(kind, animate = true) {
    const to = viewPose(kind);
    if (!animate) {
      camera.position.copy(to);
      controls.target.set(0, 0, 0);
      controls.update();   // já aponta a câmera para o centro, antes do 1º quadro
      return;
    }
    camTween = { from: camera.position.clone(), fromTarget: controls.target.clone(), to, t0: performance.now() };
  }

  function stepCamera(now) {
    if (!camTween) return;
    const t = Math.min(1, (now - camTween.t0) / 600);
    const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;   // easeInOutQuad
    camera.position.lerpVectors(camTween.from, camTween.to, e);
    controls.target.lerpVectors(camTween.fromTarget, new THREE.Vector3(), e);
    if (t === 1) camTween = null;
  }

  const view = segmented("view", (v) => setView(v));
  setView("persp", false);

  // ---------- 6. Busca de caminho: clique para marcar origem e destino ----------
  const adj = buildGraph(maze);
  const floorZ = maze.nodes[0][2];   // andar dos nós (z), hoje sempre 0

  // centro, no mundo, da célula (x, y) do labirinto; ela fica em (2x+1, 2y+1) na grade
  const cellToWorld = (x, y, h) => new THREE.Vector3(centerX(2 * x + 1), h, centerZ(2 * y + 1));
  const nodeXY = (k) => k.split(",").map(Number);   // "x,y,z" -> [x, y, z]

  // Ladrilhos coloridos no chão (visitados e caminho), também com InstancedMesh
  function tiles(color, max, height) {
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, height, 1),   // largura/profundidade vêm da escala
      new THREE.MeshStandardMaterial({ color }),
      max
    );
    mesh.count = 0;
    mesh.frustumCulled = false;   // o número de instâncias muda depois do primeiro quadro
    scene.add(mesh);
    return mesh;
  }
  const visitedTiles = tiles(0x3b6ea5, maze.nodes.length, 0.04);
  const pathTiles = tiles(0xffc857, maze.nodes.length, 0.1);
  pathTiles.material.emissive = new THREE.Color(0x664400);   // caminho levemente "aceso"
  const PATH_W = CORRIDOR / 3;   // largura da faixa amarela do caminho

  function addTile(mesh, center, sx, sz) {
    scale.set(sx, 1, sz);
    mesh.setMatrixAt(mesh.count++, matrix.compose(center, noRotation, scale));
    mesh.instanceMatrix.needsUpdate = true;
  }

  // Marcadores de origem e destino: pino + anel no chão
  const MARKER_H = 8;   // mais alto que as paredes, para ser visto de qualquer ângulo
  function marker(color) {
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25 });
    const m = new THREE.Group();
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(CORRIDOR * 0.18, CORRIDOR * 0.18, MARKER_H, 24), mat);
    pin.position.y = MARKER_H / 2;
    const ring = new THREE.Mesh(new THREE.RingGeometry(CORRIDOR * 0.3, CORRIDOR * 0.42, 32), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    m.add(pin, ring);
    m.visible = false;
    scene.add(m);
    return m;
  }
  const startMarker = marker(0x2ecc71);   // verde = origem
  const goalMarker = marker(0xe74c3c);    // vermelho = destino

  // Prévia translúcida da célula sob o mouse
  const hover = new THREE.Mesh(
    new THREE.BoxGeometry(CORRIDOR * 0.92, 0.06, CORRIDOR * 0.92),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false })
  );
  hover.visible = false;
  scene.add(hover);

  // ---------- Estado e textos do painel ----------
  const ALGOS = [
    { id: "astar", name: "A*", fn: astar },
    { id: "dijkstra", name: "Dijkstra", fn: dijkstra },
  ];
  let start = null, goal = null, anim = null, results = null;

  const statusEl = $("status"), statusText = $("status-text");
  const progressEl = $("progress"), progressBar = progressEl.firstElementChild;
  const replayBtn = $("replay");

  function setStatus(text, kind = "") {
    statusText.textContent = text;
    statusEl.dataset.kind = kind;
  }

  const fmtCost = (c) => (Number.isFinite(c) ? +c.toFixed(2) : "—");

  function renderResults() {
    $("results").hidden = !results;
    if (!results) return;
    const maxExp = Math.max(...results.map((r) => r.explored), 1);
    const minExp = Math.min(...results.map((r) => r.explored));
    $("results").querySelector("tbody").innerHTML = results.map((r) => `
      <tr data-id="${r.id}" class="${r.id === algo.value ? "active" : ""}" title="Animar ${r.name}">
        <th>${r.name}</th>
        <td>${fmtCost(r.cost)}</td>
        <td>
          <span class="${r.explored === minExp && results.length > 1 ? "winner" : ""}">${r.explored}</span>
          <div class="bar"><span style="width:${(100 * r.explored) / maxExp}%"></span></div>
        </td>
        <td>${r.ms.toFixed(2)} ms</td>
      </tr>`).join("");
  }

  $("results").addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-id]");
    if (tr) { algo.set(tr.dataset.id); animate(); }
  });

  const algo = segmented("algo", () => animate());
  const speed = segmented("speed");

  function clearSearch() {
    visitedTiles.count = pathTiles.count = 0;
    anim = null;
    progressEl.hidden = true;
  }

  function reset() {
    clearSearch();
    start = goal = results = null;
    startMarker.visible = goalMarker.visible = false;
    replayBtn.disabled = true;
    renderResults();
    setStatus("Clique numa célula para marcar a origem.", "start");
  }

  function placeMarker(m, k) {
    const [x, y] = nodeXY(k);
    m.position.copy(cellToWorld(x, y, 0));
    m.visible = true;
  }

  /** Roda os dois algoritmos (para a tabela) e anima o escolhido. */
  function runSearch() {
    results = ALGOS.map(({ id, name, fn }) => {
      const t0 = performance.now();
      const res = fn(adj, start, goal);
      return { id, name, res, cost: res.cost, explored: res.explored, ms: performance.now() - t0 };
    });
    replayBtn.disabled = false;
    animate();
  }

  /** (Re)começa a animação do algoritmo selecionado. */
  function animate() {
    if (!results) return;
    clearSearch();
    renderResults();
    const r = results.find((x) => x.id === algo.value);
    anim = { res: r.res, name: r.name, i: 0, j: 0, t0: performance.now(), dur: Number(speed.value) * 1000 };
    progressEl.hidden = anim.dur === 0;
  }

  function pickCell(point) {
    // posição no mundo -> índice contínuo na grade -> célula (x, y) mais próxima
    const clamp = (v, max) => Math.min(max, Math.max(0, v));
    // o centro da célula x fica em x·(WALL+CORRIDOR) + WALL + CORRIDOR/2 a partir da borda
    const toCell = (v, total) => Math.round((v + total / 2 - WALL - CORRIDOR / 2) / (WALL + CORRIDOR));
    const x = clamp(toCell(point.x, worldW), maze.width - 1);
    const y = clamp(toCell(point.z, worldD), maze.height - 1);
    return `${x},${y},${floorZ}`;
  }

  function choose(k) {
    if (!start || goal) {            // 1º clique (ou recomeço): origem
      reset();
      start = k;
      placeMarker(startMarker, k);
      setStatus("Agora clique no destino.", "goal");
    } else {                         // 2º clique: destino e busca
      goal = k;
      placeMarker(goalMarker, k);
      runSearch();
    }
  }

  // ---------- 7. Mouse: clique sem arrastar = escolher célula ----------
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downAt = null, pointerMoved = false, pointerInside = false;

  function cellUnderPointer() {
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects([walls, floor])[0];
    return hit ? pickCell(hit.point) : null;
  }

  const canvas = renderer.domElement;
  canvas.addEventListener("pointerdown", (e) => { downAt = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointermove", (e) => {
    pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    pointerMoved = pointerInside = true;
  });
  canvas.addEventListener("pointerleave", () => { pointerInside = false; hover.visible = false; });
  canvas.addEventListener("pointerup", (e) => {
    const from = downAt;
    downAt = null;
    if (e.button !== 0 || !from) return;
    if (Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 5) return;   // foi um arrasto
    pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    const k = cellUnderPointer();
    if (k) choose(k);
  });

  /** Atualiza a prévia de célula (no máximo uma vez por quadro). */
  function stepHover() {
    if (!pointerMoved) return;
    pointerMoved = false;
    const k = pointerInside && !downAt ? cellUnderPointer() : null;
    hover.visible = !!k;
    canvas.style.cursor = k ? "pointer" : "";
    if (!k) return;
    const [x, y] = nodeXY(k);
    hover.position.copy(cellToWorld(x, y, 0.06));
    hover.material.color.set(!start || goal ? 0x2ecc71 : 0xe74c3c);
  }

  // ---------- 8. Botões e atalhos de teclado ----------
  replayBtn.addEventListener("click", animate);
  $("reset").addEventListener("click", reset);
  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") reset();
    else if (e.key === "v" || e.key === "V") {
      const next = view.value === "top" ? "persp" : "top";
      view.set(next);
      setView(next);
    } else if (e.key === " " && results) {
      e.preventDefault();
      animate();
    }
  });
  reset();

  // ---------- 9. Animação da busca (baseada em tempo, não em quadros) ----------
  function stepAnimation(now) {
    if (!anim) return;
    const { visited, path } = anim.res;
    const t = now - anim.t0;

    // fase 1: nós explorados, ao longo de "dur" ms
    const nV = anim.dur ? Math.min(visited.length, Math.ceil((visited.length * t) / anim.dur)) : visited.length;
    for (; anim.i < nV; anim.i++) {
      const [x, y] = nodeXY(visited[anim.i]);
      addTile(visitedTiles, cellToWorld(x, y, 0.02), CORRIDOR * 0.9, CORRIDOR * 0.9);
    }
    progressBar.style.width = `${(100 * anim.i) / visited.length}%`;
    if (anim.i < visited.length) {
      setStatus(`${anim.name}: explorando… ${anim.i} / ${visited.length} nós`, "busy");
      return;
    }

    // fase 2: o caminho "cresce" da origem ao destino em 40% do tempo da fase 1
    const pathDur = anim.dur * 0.4;
    const nP = pathDur ? Math.min(path.length, Math.ceil((path.length * (t - anim.dur)) / pathDur)) : path.length;
    for (; anim.j < nP; anim.j++) {
      // uma faixa de centro a centro entre cada par de nós consecutivos do caminho
      const [x, y] = nodeXY(path[anim.j]);
      const [px, py] = anim.j > 0 ? nodeXY(path[anim.j - 1]) : [x, y];
      const a = cellToWorld(x, y, 0.05), b = cellToWorld(px, py, 0.05);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      addTile(pathTiles, mid, Math.abs(a.x - b.x) + PATH_W, Math.abs(a.z - b.z) + PATH_W);
    }
    if (anim.j < path.length) return;

    progressEl.hidden = true;
    setStatus(
      path.length
        ? `${anim.name}: caminho com ${path.length} células, custo ${fmtCost(anim.res.cost)}.`
        : `${anim.name}: não há caminho entre origem e destino.`,
      "done"
    );
    anim = null;
  }

  // ---------- 10. Loop de animação e redimensionamento ----------
  renderer.setAnimationLoop((now) => {
    stepCamera(now);
    stepAnimation(now);
    stepHover();
    controls.update();
    renderer.render(scene, camera);
  });

  addEventListener("resize", () => {
    updateViewOffset();
    renderer.setSize(innerWidth, innerHeight);
  });
}
