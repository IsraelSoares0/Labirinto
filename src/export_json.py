import json
from pathlib import Path

from maze_graph import generate_maze, render_ascii

# ---- parâmetros do labirinto ----
SEED = 42
OUTPUT_DIR = Path(__file__).parent.parent / "docs" / "data"


def export_maze(maze, width, height, **meta):
    """Converte o labirinto em um dicionário pronto para virar JSON."""
    return {
        **meta,
        "width": width,
        "height": height,
        # Visualização: uma string por linha, '#' = parede, ' ' = caminho
        "grid": render_ascii(maze, width, height).split("\n"),
        # Grafo (para as buscas nas próximas etapas)
        "nodes": [[x, y, z] for (x, y, z) in maze.nodes],
        "edges": [[list(u), list(v), w] for u, v, w in maze.edges(data="weight")],
    }


def write_index(output_dir):
    """Lista os labirintos em data/index.json (o navegador não consegue listar pastas)."""
    entries = []
    for path in output_dir.glob("maze_*.json"):
        d = json.loads(path.read_text(encoding="utf-8"))
        entries.append({
            "file": path.name,
            "width": d["width"],
            "height": d["height"],
            "loop_percentage": d.get("loop_percentage"),
            "seed": d.get("seed"),
        })
    entries.sort(key=lambda e: (e["width"] * e["height"], e["loop_percentage"] or 0))
    (output_dir / "index.json").write_text(json.dumps(entries, indent=2), encoding="utf-8")
    return entries


if __name__ == "__main__":
    print("Informe o tamanho do labirinto: ")
    WIDTH = int(input("Largura: "))
    HEIGHT = int(input("Altura: "))
    LOOP_PCT = int(input("Porcentagem de paredes retiradas: "))
    
    _, _, maze = generate_maze(WIDTH, HEIGHT, LOOP_PCT, seed=SEED)
    data = export_maze(maze, WIDTH, HEIGHT, seed=SEED, loop_percentage=LOOP_PCT)

    OUTPUT = OUTPUT_DIR / f"maze_{WIDTH}x{HEIGHT}_{LOOP_PCT}pct.json"
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(data), encoding="utf-8")
    print(f"Salvo em {OUTPUT} ({len(data['nodes'])} nós, {len(data['edges'])} arestas)")

    entries = write_index(OUTPUT_DIR)
    print(f"Índice atualizado: {len(entries)} labirintos em {OUTPUT_DIR / 'index.json'}")