# Emannuel Márdyan — site público + Central (painel interno)

Projeto sem dependências externas: Node.js 22.13+ (SQLite embutido `node:sqlite`).

| Caminho | O que é |
|---|---|
| `/` | Site público (`site/`) |
| `/painel/` | Central interna: financeiro, clientes, projetos, propostas, contratos, recibos e timbrado (`painel/`) |
| `/api/*` | API do painel (exige login) |
| `shared/` | Identidade: `brand.css` (cores e fontes) e `logo.svg` |

## Rodar

```
npm run acesso   # define a senha do painel (mín. 10 caracteres)
npm start        # http://127.0.0.1:5180
```

Variáveis: `PORT` (5180), `HOST` (127.0.0.1), `EM_DATA_DIR` (pasta do banco, padrão `data/`), `EM_HTTPS=1` atrás de HTTPS.

## Documentos no timbrado

Propostas, contratos e recibos abrem em A4 → **Gerar PDF** → “Salvar como PDF” (desative cabeçalhos e rodapés do navegador).
Cabeçalho, faixa lateral e rodapé se repetem em todas as páginas. Dados do timbrado e modelos de contrato ficam em **Configurações**.
Os modelos de contrato são um ponto de partida: revise com um advogado.

## Backup

Configurações → **Baixar backup** (JSON completo). O banco fica em `data/emannuel.db` (fora do git).

## Fotos

Coloque a foto real em `site/assets/emannuel.jpg`; o site troca o monograma pela foto automaticamente.
Projetos do portfólio: array `PROJETOS` no topo de `site/js/site.js`.
