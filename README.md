# Tetris

Tetris para celular e computador, feito com React, TypeScript, Vite e Canvas, com interface em português.

## Recursos

- Peças sorteadas em sacos de 7, prévia da próxima peça e peça fantasma.
- Pontuação com combos; o nível sobe a cada 10 linhas e a queda acelera.
- Recorde salvo no navegador.
- Efeitos sonoros sintetizados com Web Audio e vibração em aparelhos compatíveis.
- Pausa automática ao trocar de aba.

## Controles

| Ação | Teclado | Toque |
| --- | --- | --- |
| Mover | ← → | arrastar para os lados |
| Girar | ↑ ou Z | tocar no tabuleiro |
| Descer | ↓ | arrastar para baixo |
| Derrubar | Espaço | deslizar rápido para baixo |
| Pausar | P ou Esc | botão de pausa |
| Iniciar ou continuar | Enter | botão na tela |

No celular também há botões de controle abaixo do tabuleiro.

## Rodar localmente

Requer Node.js 22.13 ou superior e pnpm 11.25.0.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Abra http://localhost:5173. `pnpm build` gera o site estático em `dist/`, e `pnpm preview` serve essa versão.

## Publicação

O workflow `.github/workflows/pages.yml` publica o jogo no GitHub Pages a cada push na `main`.

## Estrutura

- `src/tetris-game.tsx`: lógica do jogo e interface.
- `src/audio-engine.ts`: efeitos sonoros.
- `src/styles.css`: estilos.

## Licença

[MIT](LICENSE).
