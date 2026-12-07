import json
from pathlib import Path

from maze_graph import generate_maze, render_ascii

# ---- parâmetros do labirinto ----
WIDTH, HEIGHT = 30, 30
LOOP_PCT = 30
SEED = 42
OUTPUT = Path(__file__).parent.parent / "docs" / "data" / "maze.json"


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


if __name__ == "__main__":
    print("Informe o tamanho do labirinto: ")
    WIDTH = int(input("Largura: "))
    HEIGHT = int(input("Altura: "))
    LOOP_PCT = int(input("Porcentagem de paredes retiradas: "))
    
    _, _, maze = generate_maze(WIDTH, HEIGHT, LOOP_PCT, seed=SEED)
    data = export_maze(maze, WIDTH, HEIGHT, seed=SEED, loop_percentage=LOOP_PCT)

    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(json.dumps(data), encoding="utf-8")
    print(f"Salvo em {OUTPUT} ({len(data['nodes'])} nós, {len(data['edges'])} arestas)")