import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

// ---------- 1. Carrega o labirinto gerado pelo Python ----------
const maze = await (await fetch("data/maze.json")).json();
const rows = maze.grid.length;       // 2*altura + 1
const cols = maze.grid[0].length;    // 2*largura + 1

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
  new THREE.BoxGeometry(1, 1, 1),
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

// ---------- 5. Loop de animação e redimensionamento ----------
renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});