# Labirinto 3D com grafos

> Projeto final de DCA3702 (Algoritmos e Estrutura de Dados II, UFRN).

**Página interativa** → `https://israelsoares0.github.io/Projeto_Labirinto/`
**Vídeo de apresentação (até 15 min)** → `https://youtu.be/-kqIPCJKsQI`

## Equipe

| Nome completo | Matrícula |
| --- | --- |
| Israel Soares de Castro Filho | 20250070780 |

## O problema

Um labirinto pode ser descrito inteiramente como um grafo: cada célula é um nó e cada corredor aberto entre duas células vizinhas é uma aresta. Com essa modelagem, o projeto responde a duas perguntas.

1. Como gerar labirintos aleatórios, reproduzíveis e com quantidade controlada de caminhos alternativos?
2. Quanto trabalho o A\* economiza em relação ao Dijkstra para encontrar o mesmo menor caminho entre duas células?

O labirinto é gerado em Python com a biblioteca **NetworkX**, exportado em JSON e visualizado em 3D no navegador, onde o visitante escolhe origem e destino e acompanha as duas buscas.

## Geração do labirinto

Toda a geração está em [src/maze_graph.py](src/maze_graph.py) e acontece em três passos, sempre sobre objetos `networkx.Graph`.

### 1. Grafo completo da grade

A função `build_grid_graph(width, height, floor, seed)` cria um `nx.Graph` com um nó para cada célula da grade. Cada nó é identificado pela tupla `(x, y, z)`, em que `z` é o andar (hoje sempre 0), e guarda essas coordenadas como atributos.

Em seguida, cada célula é ligada à vizinha da direita e à de baixo. Essas arestas representam todos os corredores **possíveis**, ou seja, uma grade sem nenhuma parede interna. Cada aresta recebe dois atributos:

| Atributo | Valor | Usado por |
| --- | --- | --- |
| `weight` | sempre `1.0` (comprimento de um corredor) | Dijkstra e A\* |
| `rand` | número aleatório entre 0 e 1 | Kruskal, para sortear o labirinto |

Uma grade de `L × A` células tem `L·A` nós e `(L−1)·A + L·(A−1)` arestas. As arestas são criadas sempre na mesma ordem, então a sequência de números sorteados, e portanto o labirinto, depende apenas da `seed`.

### 2. Labirinto perfeito com Kruskal

A função `generate_perfect_maze` aplica o Kruskal do NetworkX sobre o grafo completo, usando o atributo aleatório como custo:

```python
maze = nx.minimum_spanning_tree(grid, weight="rand", algorithm="kruskal")
```

A árvore geradora mínima liga todas as células sem formar nenhum ciclo. Isso é exatamente um **labirinto perfeito**: existe um, e apenas um, caminho entre quaisquer duas células. Como os custos são aleatórios, cada `seed` produz uma árvore diferente. O código confirma o resultado com `nx.is_tree(maze)`, que verifica se o grafo é conexo e tem `|V| − 1` arestas.

Cada aresta do grafo completo que **não** entrou na árvore corresponde a uma parede que continua de pé.

### 3. Loops: remoção de paredes

Um labirinto perfeito tem um único caminho entre dois pontos, o que deixa pouco para comparar entre algoritmos de busca. A função `add_loops(grid, perfect_maze, percentage, seed)` derruba uma porcentagem das paredes restantes:

1. Lista as arestas do grafo completo que não estão na árvore (as paredes).
2. Sorteia `round(paredes × porcentagem / 100)` delas.
3. Copia a árvore e adiciona essas arestas, com os mesmos atributos do grafo completo.

Cada parede derrubada cria exatamente um ciclo independente, então o número de ciclos do labirinto final é `E − V + 1`, igual ao número de paredes removidas. Com 0% o labirinto continua perfeito; com 100% ele volta a ser a grade completa.

O sorteio das paredes usa um gerador próprio, derivado da `seed`. Assim, mudar a porcentagem não altera o labirinto perfeito por baixo: o mesmo labirinto base apenas ganha mais ou menos atalhos.

A função `generate_maze(width, height, loop_percentage, floor, seed)` encadeia os três passos e devolve a grade completa, o labirinto perfeito e o labirinto com loops.

### Verificações

Ao rodar `python src/maze_graph.py` é gerado um labirinto 10 × 10 com 25% de loops, desenhado em texto, e o script confere com o NetworkX que:

- o labirinto final é conexo (`nx.is_connected`);
- o número de ciclos independentes é igual ao número de paredes removidas;
- 0% mantém uma árvore e 100% devolve a grade completa;
- todos os corredores têm peso 1.0;
- a mesma `seed` gera o mesmo labirinto, e uma `seed` diferente gera outro.

```
Grade completa:    180 arestas
Labirinto perfeito: 99 arestas (sobraram 81 paredes)
Paredes removidas: 20 (25% de 81)
Labirinto final:   119 arestas

#####################
#     # #           #
# # ### # ### ### ###
#   #       # # #   #
### ### ##### # ### #
...
```

### Exportação para a página

[src/export_json.py](src/export_json.py) pergunta largura, altura e porcentagem de paredes retiradas, gera o labirinto com `seed = 42` e grava `docs/data/maze_<L>x<A>_<P>pct.json` com:

- `grid`: o desenho do labirinto, uma string por linha (`#` = parede, espaço = corredor), usado para montar as paredes em 3D;
- `nodes` e `edges`: o grafo do labirinto (nós `[x, y, z]` e arestas `[u, v, peso]`), usado pelas buscas;
- `width`, `height`, `seed` e `loop_percentage`.

Depois atualiza `docs/data/index.json`, a lista de labirintos que a página mostra.

## O que a página permite

A página publicada em `docs/` roda inteira no navegador, sem servidor.

| Recurso | O que o visitante faz | Conteúdo da disciplina |
| --- | --- | --- |
| Seleção de labirintos | Escolhe um dos labirintos gerados, com miniatura, tamanho e porcentagem de loops | Modelagem do problema como grafo |
| Visualização 3D | Gira, aproxima e alterna entre vista em perspectiva e de cima | — |
| Menor caminho | Clica em duas células para marcar origem e destino | Dijkstra e A\* |
| Animação da busca | Vê os nós explorados na ordem em que foram expandidos e, em seguida, o caminho | Funcionamento das buscas |
| Comparação | Confere custo, nós explorados e tempo de cada algoritmo numa tabela | Eficiência do A\* frente ao Dijkstra |

### Como as buscas funcionam

As duas buscas estão em [docs/js/search.js](docs/js/search.js) e compartilham a mesma função, com uma fila de prioridade em heap binário mínimo:

- **Dijkstra** usa heurística nula e expande os nós em ordem de distância à origem.
- **A\*** soma à distância percorrida a **distância de Manhattan** até o destino. Como só há movimentos horizontais e verticais e todo corredor custa 1, essa estimativa nunca passa do custo real, e o A\* encontra o mesmo menor caminho que o Dijkstra.

Nos labirintos perfeitos (0% de loops) existe um só caminho, então as duas buscas devolvem o mesmo trajeto e a diferença está apenas em quantos nós cada uma precisa explorar. À medida que a porcentagem de loops cresce, surgem atalhos e o A\* tende a explorar bem menos nós, porque a heurística orienta a busca na direção do destino.

## Labirintos publicados

Todos foram gerados com `seed = 42`.

| Labirinto | Nós | Arestas da grade | Arestas da árvore | Paredes restantes | Paredes removidas | Arestas finais |
| --- | --- | --- | --- | --- | --- | --- |
| 5 × 10, 5% | 50 | 85 | 49 | 36 | 2 | 51 |
| 5 × 10, 30% | 50 | 85 | 49 | 36 | 11 | 60 |
| 20 × 20, 0% | 400 | 760 | 399 | 361 | 0 | 399 |
| 20 × 20, 15% | 400 | 760 | 399 | 361 | 54 | 453 |
| 20 × 20, 60% | 400 | 760 | 399 | 361 | 217 | 616 |
| 30 × 20, 5% | 600 | 1.150 | 599 | 551 | 28 | 627 |
| 50 × 50, 5% | 2.500 | 4.900 | 2.499 | 2.401 | 120 | 2.619 |
| 50 × 50, 25% | 2.500 | 4.900 | 2.499 | 2.401 | 600 | 3.099 |

## Estrutura do repositório

```
.
├── README.md                  este arquivo
├── src/
│   ├── maze_graph.py          geração do labirinto com NetworkX (grade, Kruskal, loops)
│   └── export_json.py         gera um labirinto e grava o JSON usado pela página
├── docs/                      página publicada pelo GitHub Pages
│   ├── index.html             seleção de labirintos e painel do visualizador
│   ├── js/main.js             cena 3D (three.js), interação e animação
│   ├── js/search.js           Dijkstra, A* e heap mínimo
│   └── data/                  labirintos gerados e o índice index.json
├── tests/
├── requirements.txt
└── pytest.ini
```

## Como reproduzir

```bash
# 1. Instalar a dependência
pip install -r requirements.txt

# 2. Conferir o gerador (desenha um labirinto 10 × 10 e roda as verificações)
python src/maze_graph.py

# 3. Gerar um novo labirinto para a página (pede largura, altura e porcentagem)
python src/export_json.py

# 4. Abrir a página no computador (ela precisa de um servidor, não abre por duplo clique)
python -m http.server 8000 --directory docs
# depois acesse http://localhost:8000
```

## Como publicar a página

1. Envie o repositório para o GitHub.
2. Abra **Settings → Pages**.
3. Em **Build and deployment**, escolha **Deploy from a branch**, o ramo `main` e a pasta `/docs`.
4. Aguarde cerca de um minuto e acesse o endereço mostrado na mesma tela.

## Dependências e licenças

| Item | Origem | Licença |
| --- | --- | --- |
| NetworkX 3.7 | [networkx.org](https://networkx.org/) | BSD-3-Clause |
| three.js 0.160 | [mrdoob/three.js](https://github.com/mrdoob/three.js), carregado pelo CDN jsDelivr | MIT |

## Limitações

- Todos os labirintos têm um único andar. O modelo já guarda a coordenada `z` em cada nó, mas ainda não há ligações entre andares.
- Todos os corredores têm o mesmo peso (1.0), então o Dijkstra se comporta como uma busca em largura. Pesos variáveis deixariam a comparação mais rica.
- O Kruskal com custos aleatórios gera labirintos válidos, mas não sorteia todas as árvores geradoras com a mesma probabilidade.
- A `seed` usada por `src/export_json.py` é fixa (42); para outros labirintos do mesmo tamanho é preciso alterá-la no código.
- O three.js é carregado de um CDN, então a página precisa de internet para abrir.

## Declaração de uso de IA

| Modelo | Etapa | Como foi usado | Como o resultado foi revisado |
| --- | --- | --- | --- |
| Claude (Anthropic), modelo Opus 5.5 | Página web (`docs/`) | Geração da página de seleção, do visualizador 3D e da animação das buscas | Página conferida visualmente com os labirintos gerados |
| Claude (Anthropic), modelo Opus 5.5 | Código em geral | Resolução de problemas e erros encontrados no código | Correções testadas executando o gerador e a página |
| Claude (Anthropic), modelo Opus 5.5 | Documentação | Geração deste README | Revisão e correções do texto gerado |
