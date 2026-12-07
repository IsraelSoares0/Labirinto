import random

import networkx as nx


def build_grid_graph(width, height, weight_min, weight_max, floor=0, seed=None):
    """
    Grafo completo de um andar: cada nó é uma interseção (x, y, z) e cada
    aresta é um corredor possível entre células vizinhas.

    O peso (distância) de cada aresta é sorteado uniformemente em [weight_min, weight_max]. 
    A seed garante que o mesmo grafo seja gerado sempre que os parâmetros forem iguais.
    """
    if weight_min <= 0 or weight_max < weight_min:
        raise ValueError("É necessário 0 < weight_min <= weight_max")

    rng = random.Random(seed)
    G = nx.Graph()

    for y in range(height):
        for x in range(width):
            G.add_node((x, y, floor), x=x, y=y, z=floor)

    # A ordem de criação das arestas é fixa
    for y in range(height):
        for x in range(width):
            if x + 1 < width:
                G.add_edge((x, y, floor), (x + 1, y, floor),
                           weight=rng.uniform(weight_min, weight_max))
            if y + 1 < height:
                G.add_edge((x, y, floor), (x, y + 1, floor),
                           weight=rng.uniform(weight_min, weight_max))
    return G


def generate_perfect_maze(width, height, weight_min=1.0, weight_max=10.0,
                          floor=0, seed=None):
    """
    Passo 1: gera o grafo completo com pesos aleatórios em [min, max].
    Passo 2: aplica Kruskal para obter a árvore geradora mínima, que é o labirinto perfeito (conexo, sem ciclos).

    Retorna (grade_completa, labirinto).
    """
    grid = build_grid_graph(width, height, weight_min, weight_max, floor, seed)
    maze = nx.minimum_spanning_tree(grid, weight="weight", algorithm="kruskal")

    assert nx.is_tree(maze)  # conexo e com |V| - 1 arestas
    return grid, maze


def add_loops(grid, perfect_maze, percentage, seed=None):
    """
    Cria loops removendo paredes: conecta nós vizinhos que ainda não estão ligados no labirinto.

    percentage: 0 a 100, relativo à quantidade de paredes RESTANTES após o
                Kruskal (arestas do grafo completo que não estão na árvore).

    Não altera o labirinto perfeito: devolve um novo grafo. As arestas
    adicionadas mantêm o peso sorteado na geração do grafo completo.
    """
    if not 0 <= percentage <= 100:
        raise ValueError("percentage deve estar entre 0 e 100")

    # Paredes restantes (ordem determinística)
    walls = [(u, v) for u, v in grid.edges if not perfect_maze.has_edge(u, v)]

    n_remove = round(len(walls) * percentage / 100)

    # Sorteio com stream próprio: mexer na porcentagem não altera o labirinto base
    rng = random.Random(None if seed is None else f"loops-{seed}")
    chosen = rng.sample(walls, n_remove)

    maze = perfect_maze.copy()
    for u, v in chosen:
        maze.add_edge(u, v, **grid.edges[u, v])
    return maze


def generate_maze(width, height, weight_min=1.0, weight_max=10.0,
                  loop_percentage=0.0, floor=0, seed=None):
    """Pipeline completo: grafo completo -> Kruskal -> loops.

    Retorna (grade_completa, labirinto_perfeito, labirinto_com_loops).
    """
    grid, perfect = generate_perfect_maze(width, height, weight_min, weight_max, floor, seed)
    
    maze = add_loops(grid, perfect, loop_percentage, seed)
    
    return grid, perfect, maze


def render_ascii(maze, width, height):
    """Desenha um andar em texto. '#' = parede, ' ' = caminho."""
    out = [["#"] * (2 * width + 1) for _ in range(2 * height + 1)]

    for y in range(height):
        for x in range(width):
            out[2 * y + 1][2 * x + 1] = " "

    for (x1, y1, _), (x2, y2, _) in maze.edges:
        out[y1 + y2 + 1][x1 + x2 + 1] = " "

    return "\n".join("".join(row) for row in out)


if __name__ == "__main__":
    WIDTH, HEIGHT = 100, 100            # parâmetro 1: tamanho do labirinto
    LOOP_PCT = 25                     # parâmetro 2: % de paredes restantes removidas
    W_MIN, W_MAX = 1.0, 10.0          # faixa dos pesos das arestas
    SEED = 42

    grid, perfect, maze = generate_maze(WIDTH, HEIGHT, W_MIN, W_MAX, LOOP_PCT, seed=SEED)

    walls_left = grid.number_of_edges() - perfect.number_of_edges()
    loops = maze.number_of_edges() - perfect.number_of_edges()
    print(f"Grade completa:    {grid.number_of_edges()} arestas")
    print(f"Labirinto perfeito: {perfect.number_of_edges()} arestas "
          f"(sobraram {walls_left} paredes)")
    print(f"Paredes removidas: {loops} ({LOOP_PCT}% de {walls_left})")
    print(f"Labirinto final:   {maze.number_of_edges()} arestas\n")
    print(render_ascii(maze, WIDTH, HEIGHT))

    # --- Verificações ---
    
    assert nx.is_connected(maze)
    assert loops == round(walls_left * LOOP_PCT / 100)
    
    # número de ciclos independentes = E - V + 1 = quantidade de paredes removidas
    assert maze.number_of_edges() - maze.number_of_nodes() + 1 == loops
    
    # 0% mantém o labirinto perfeito; 100% devolve a grade completa
    assert nx.is_tree(add_loops(grid, perfect, 0, SEED))
    assert add_loops(grid, perfect, 100, SEED).number_of_edges() == grid.number_of_edges()
    
    # reprodutibilidade
    again = generate_maze(WIDTH, HEIGHT, W_MIN, W_MAX, LOOP_PCT, seed=SEED)[2]
    edges = lambda g: {frozenset(e) for e in g.edges}
    assert edges(again) == edges(maze)
    print("\nVerificações OK (conexo, ciclos corretos, 0% e 100%, seed reproduzível).")