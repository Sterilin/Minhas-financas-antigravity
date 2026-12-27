# Minhas Finanças Pro

Aplicativo pessoal de organização financeira reconstruído do zero com **React + TypeScript + Vite + CSS Modular (Apple Liquid Glass)**, **Login Google OAuth obrigatório** e integração direta com o **Google Drive** (zero dados financeiros no repositório).

> **Versão atual:** `v0.10.0` — Planejamento da Casa Própria (múltiplos cenários Pronto/IPCA e Planta/INCC, meta composta em 4 fases em cascata com FGTS + balde Casa Própria, simulador SAC × PRICE + amortização + Regra dos 30%, comparativo Alugar + Investir × Comprar × Esperar e atalho no Resumo).
> **Publicado em:** https://sterilin.github.io/Minhas-financas-antigravity/

## Navegação Rápida

- [Guia para IA e Regras do Projeto (`AGENTS.md`)](./AGENTS.md)
- [Contexto Arquitetural (`docs/CONTEXT.md`)](./docs/CONTEXT.md)
- [Índice de Arquivos e Módulos (`docs/INDEX.md`)](./docs/INDEX.md)
- [Versionamento e Checkpoints (`docs/VERSIONING.md`)](./docs/VERSIONING.md)
- [Cronograma de Etapas (`docs/ROADMAP.md`)](./docs/ROADMAP.md)
- [Como Configurar o Login Google (`docs/GOOGLE_OAUTH_SETUP.md`)](./docs/GOOGLE_OAUTH_SETUP.md)
- [Histórico de Alterações (`CHANGELOG.md`)](./CHANGELOG.md)
- [Schemas Estruturados (`schemas/`)](./schemas/)

## Como rodar localmente

```bash
npm install
npm run dev
```

## Scripts úteis

| Comando | O que faz |
| :--- | :--- |
| `npm run dev` | Abre o site em modo de desenvolvimento local |
| `npm run typecheck` | Confere se não existem erros de TypeScript |
| `npm run test:run` | Roda todos os testes automatizados |
| `npm run build` | Gera a versão final otimizada na pasta `dist/` |
| `npm run preview` | Testa localmente a versão final de produção |

## Privacidade & Segurança

Este repositório é **público** para aproveitar o **GitHub Pages gratuito**, mas contém **apenas o código-fonte do site**. Nenhum extrato, PDF, senha, token ou dado financeiro real é armazenado no GitHub.
