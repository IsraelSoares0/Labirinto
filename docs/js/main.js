import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildGraph, dijkstra, astar } from "./search.js";

// ---------- 0. Qual tela mostrar? ----------
// Sem ?maze= na URL: página de seleção. Com ?maze=arquivo.json: visualizador 3D.
const mazeFile = new URLSearchParams(location.search).get("maze");

if (mazeFile && /^[\w.-]+\.json$/.test(mazeFile)) {
  try {
    const res = await fetch(`data/${mazeFile}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    startViewer(await res.json());
  } catch (err) {
    showMenu(`Não foi possível abrir "${mazeFile}" (${err.message}).`);
  }
} else {
  showMenu();
}

// ---------- Página de seleção: lista os labirintos de data/index.json ----------
async function showMenu(error) {
  const menu = document.getElementById("menu");
  const list = document.getElementById("maze-list");
  const msg = menu.querySelector("p");
  menu.hidden = false;
  document.body.style.overflow = "auto";

  let mazes;
  try {
    const res = await fetch("data/index.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    mazes = await res.json();
  } catch (err) {
    msg.textContent = "Não encontrei data/index.json. Gere os labirintos com src/export_json.py.";
    return;
  }

  msg.textContent = error ?? (mazes.length ? "Escolha um labirinto." : "Nenhum labirinto em data/.");
  for (const m of mazes) {
    const a = document.createElement("a");
    a.href = `?maze=${encodeURIComponent(m.file)}`;
    a.innerHTML = `<strong>${m.width}×${m.height}</strong>` +
                  `<span>${m.loop_percentage}% de loops · seed ${m.seed}</span>`;
    const li = document.createElement("li");
    li.appendChild(a);
    list.appendChild(li);
  }
}

// ---------- Visualizador 3D ----------
function startViewer(maze) {
  // ---------- 1. Dimensões do labirinto gerado pelo Python ----------
  const rows = maze.grid.length;       // 2*altura + 1
  const cols = maze.grid[0].length;    // 2*largura + 1

  document.getElementById("info").hidden = false;
  document.getElementById("panel").hidden = false;
  document.getElementById("info").textContent =
    `${maze.width}×${maze.height} células · seed ${maze.seed} · ${maze.loop_percentage}% de loops`;

  // ---------- 2. Cena, câmera e renderizador ----------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x111418);

  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1000);
  const size = Math.max(cols, rows);
  camera.position.set(0, size * 0.9, size * 0.9);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(devicePixelRatio);
  renderer.setSize(innerWidth, innerHeight);
  document.body.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, 0);

  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(size, size * 1.5, size * 0.5);
  scene.add(sun);

  // ---------- 3. Chão ----------
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(cols, rows),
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
    new THREE.BoxGeometry(1, 2, 1),
    new THREE.MeshStandardMaterial({ color: 0x6c7a89 }),
    wallCells.length
  );

  const matrix = new THREE.Matrix4();
  wallCells.forEach(([c, r], i) => {
    // centraliza o labirinto na origem; o cubo fica apoiado no chão (y = 0.5)
    matrix.setPosition(c - cols / 2 + 0.5, 0.5, r - rows / 2 + 0.5);
    walls.setMatrixAt(i, matrix);
  });
  walls.instanceMatrix.needsUpdate = true;
  scene.add(walls);

  // ---------- 5. Busca de caminho: clique para marcar origem e destino ----------
  const adj = buildGraph(maze);
  const floorZ = maze.nodes[0][2];   // andar dos nós (z), hoje sempre 0

  // (coluna, linha) da grade ASCII -> posição no mundo; a célula (x, y) fica em (2x+1, 2y+1)
  const gridToWorld = (c, r, h) => new THREE.Vector3(c - cols / 2 + 0.5, h, r - rows / 2 + 0.5);
  const nodeXY = (k) => k.split(",").map(Number);   // "x,y,z" -> [x, y, z]

  // Ladrilhos coloridos no chão (visitados e caminho), também com InstancedMesh
  function tiles(color, max, height) {
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.9, height, 0.9),
      new THREE.MeshStandardMaterial({ color }),
      max
    );
    mesh.count = 0;
    mesh.frustumCulled = false;   // o número de instâncias muda depois do primeiro quadro
    scene.add(mesh);
    return mesh;
  }
  const visitedTiles = tiles(0x3b6ea5, maze.nodes.length, 0.04);
  const pathTiles = tiles(0xffc857, 2 * maze.nodes.length, 0.1);

  function addTile(mesh, pos) {
    matrix.makeTranslation(pos.x, pos.y, pos.z);
    mesh.setMatrixAt(mesh.count++, matrix);
    mesh.instanceMatrix.needsUpdate = true;
  }

  function marker(color) {
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.35, 1.2, 24),
      new THREE.MeshStandardMaterial({ color })
    );
    m.visible = false;
    scene.add(m);
    return m;
  }
  const startMarker = marker(0x2ecc71);   // verde = origem
  const goalMarker = marker(0xe74c3c);    // vermelho = destino

  const algoSelect = document.getElementById("algo");
  const resultBox = document.getElementById("result");
  let start = null, goal = null, anim = null;

  function clearSearch() {
    visitedTiles.count = pathTiles.count = 0;
    anim = null;
  }

  function reset() {
    clearSearch();
    start = goal = null;
    startMarker.visible = goalMarker.visible = false;
    resultBox.textContent = "Clique numa célula para marcar a origem.";
  }

  function placeMarker(m, k) {
    const [x, y] = nodeXY(k);
    m.position.copy(gridToWorld(2 * x + 1, 2 * y + 1, 0.6));
    m.visible = true;
  }

  function runSearch() {
    clearSearch();
    const algos = { dijkstra: ["Dijkstra", dijkstra], astar: ["A*", astar] };
    const lines = [];
    for (const [id, [name, fn]] of Object.entries(algos)) {
      const t0 = performance.now();
      const res = fn(adj, start, goal);
      const ms = performance.now() - t0;
      if (id === algoSelect.value) anim = { res, i: 0 };   // só o escolhido é animado
      lines.push(`${id === algoSelect.value ? "▶" : "  "} ${name}: custo ${res.cost} · ` +
                 `${res.explored} nós explorados · ${ms.toFixed(2)} ms`);
    }
    resultBox.textContent = lines.join("\n");
  }

  function pickCell(point) {
    // posição no mundo -> índice contínuo na grade -> célula (x, y) mais próxima
    const clamp = (v, max) => Math.min(max, Math.max(0, v));
    const x = clamp(Math.round((point.x + cols / 2 - 1.5) / 2), maze.width - 1);
    const y = clamp(Math.round((point.z + rows / 2 - 1.5) / 2), maze.height - 1);
    const k = `${x},${y},${floorZ}`;

    if (!start || goal) {            // 1º clique (ou recomeço): origem
      reset();
      start = k;
      placeMarker(startMarker, k);
      resultBox.textContent = "Agora clique no destino.";
    } else {                         // 2º clique: destino e busca
      goal = k;
      placeMarker(goalMarker, k);
      runSearch();
    }
  }

  // Clique sem arrastar = escolher célula; arrastar continua girando a câmera
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downAt = null;
  renderer.domElement.addEventListener("pointerdown", (e) => { downAt = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (e.button !== 0 || !downAt) return;
    if (Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
    pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects([walls, floor])[0];
    if (hit) pickCell(hit.point);
  });

  algoSelect.addEventListener("change", () => { if (start && goal) runSearch(); });
  document.getElementById("reset").addEventListener("click", reset);
  reset();

  // A cada quadro, pinta alguns nós visitados; no fim, desenha o caminho
  function stepAnimation() {
    if (!anim) return;
    const { visited, path } = anim.res;
    const perFrame = Math.max(1, Math.ceil(visited.length / 90));   // ~1,5 s de animação
    for (let n = 0; n < perFrame && anim.i < visited.length; n++, anim.i++) {
      const [x, y] = nodeXY(visited[anim.i]);
      addTile(visitedTiles, gridToWorld(2 * x + 1, 2 * y + 1, 0.02));
    }
    if (anim.i < visited.length) return;

    path.forEach((k, i) => {
      const [x, y] = nodeXY(k);
      addTile(pathTiles, gridToWorld(2 * x + 1, 2 * y + 1, 0.05));
      if (i > 0) {                   // corredor entre o nó anterior e este
        const [px, py] = nodeXY(path[i - 1]);
        addTile(pathTiles, gridToWorld(x + px + 1, y + py + 1, 0.05));
      }
    });
    anim = null;
  }

  // ---------- 6. Loop de animação e redimensionamento ----------
  renderer.setAnimationLoop(() => {
    stepAnimation();
    controls.update();
    renderer.render(scene, camera);
  });

  addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });
}
