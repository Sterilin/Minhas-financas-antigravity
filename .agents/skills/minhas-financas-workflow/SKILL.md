---
name: minhas-financas-workflow
description: Fluxo obrigatório do projeto Minhas Finanças Pro (economia de tokens via INDEX e schemas, versionamento SemVer com confirmação, checkpoints Git/PR e respostas didáticas para leigos).
---

# Workflow — Minhas Finanças Pro

Use este fluxo sempre que trabalhar no repositório `Sterilin/Minhas-financas-antigravity`.

## 1. Leitura mínima (economia de tokens)
1. Leia apenas `docs/INDEX.md` e `schemas/manifest.schema.json`.
2. Abra somente os arquivos e schemas ligados diretamente à tarefa pedida.

## 2. Versão & Checkpoint obrigatório
1. Sempre pergunte/confirme a versão da entrega (`0.x.0` para novas funções ou etapas do `docs/ROADMAP.md`).
2. Se o usuário **não citar nenhuma versão** no pedido, assuma incremento de patch (`+0.0.1`, ex.: `0.1.0` → `0.1.1`).
3. Versões principais (`1.0.0`, `2.0.0`) **somente** quando o usuário disser explicitamente.
4. Ao entregar, atualize em conjunto:
   - `package.json` (`version`)
   - `schemas/manifest.schema.json` (`appVersion`, `updatedAt`, `checkpoints`)
   - Schema(s) JSON alterado(s), se houver
   - `docs/INDEX.md` (se arquivos mudaram) e `CHANGELOG.md`
5. Crie branch própria (`feat/vX.Y.Z-slug` ou `fix/vX.Y.Z-slug`), rode `npm run typecheck`, `npm run test:run` e `npm run build`, faça commit, crie tag anotada `vX.Y.Z` e abra Pull Request didático para `main`.

## 3. Formato de resposta (para leigos & ensino)
Explique sempre em português simples:
- **O que foi feito** (visão prática de quem usa o site)
- **Como foi feito por baixo dos panos** (sem jargões sem explicação)
- **O que aconteceu no GitHub** (explicando branch, commit, tag e PR da entrega)
- **Confirmação da próxima versão** (`0.x.0` ou `0.x.y`, padrão patch se não responder)

## 4. Limites de Segurança e Design
- **Sem Tailwind CSS** — apenas CSS modular com tokens (`src/styles/tokens.css`).
- **Apple Liquid Glass**: Claro (branco/gelo) e Escuro (preto profundo `#090a0d`, sem roxo/violeta).
- **Zero dados reais no GitHub** (repositório público para GitHub Pages).
- **Login Google obrigatório em produção** (`!import.meta.env.DEV`).
