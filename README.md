# Tetris

Tetris para celular e computador, feito com React, TypeScript e Canvas, com interface em português.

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

Abra http://localhost:5173. Para gerar a versão de produção, use `pnpm build`.

## Publicar no GitHub Pages

O workflow `.github/workflows/pages.yml` publica o jogo a cada push na `main`. Antes do primeiro deploy, escolha **GitHub Actions** em **Settings → Pages → Source**.

Para gerar a versão estática localmente, na pasta `out/`:

```bash
NEXT_PUBLIC_BASE_PATH=/tetris-online pnpm build:pages
```

## Estrutura

- `app/tetris-game.tsx`: lógica do jogo e interface.
- `app/audio-engine.ts`: efeitos sonoros.
- `app/globals.css`: estilos.

O projeto partiu do template [vinext](https://github.com/cloudflare/vinext) do ChatGPT Sites, e parte dos arquivos do template continua no repositório.

## Licença

[MIT](LICENSE). Os arquivos de terceiros em `build/` e `vendor/` mantêm as próprias licenças.
