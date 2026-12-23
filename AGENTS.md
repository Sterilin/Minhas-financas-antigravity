# AGENTS.md — Regras Permanentes do Minhas Finanças Pro

> **Leitura obrigatória e curta** (otimizada para economia de tokens). Siga estas 4 regras em TODA conversa sobre este projeto, sem precisar que o usuário as repita.

## 1. Protocolo de Economia de Tokens
- **SEMPRE comece lendo apenas:**
  1. `docs/INDEX.md` (mapa exato de arquivos, funções e módulos)
  2. `schemas/manifest.schema.json` (versão atual e ponteiros para os schemas)
- **NÃO varra o repositório inteiro.** Abra somente os arquivos listados em `docs/INDEX.md` e o schema JSON diretamente relacionado à tarefa.
- Prefira módulos pequenos e isolados (`src/features/<modulo>/`, `src/services/<dominio>/`).

## 2. Protocolo de Versão, Schemas e Checkpoints
- **Confirmação de versão obrigatória:** Antes de finalizar uma alteração ou adição, confirme com o usuário qual versão deseja usar (`0.x.0` para novas funcionalidades ou marcos planejados).
  - Se o usuário **não informar** nenhuma versão no texto, **assuma incremento de patch** (`+0.0.1`, ex.: `0.1.0` → `0.1.1`).
  - Versões principais (`1.0.0`, `2.0.0`...) **somente** quando o usuário declarar explicitamente.
- **Checklist de toda entrega:**
  1. Atualizar `version` em `package.json`.
  2. Atualizar `appVersion` e `checkpoints` em `schemas/manifest.schema.json` (e o schema específico alterado, se houver).
  3. Atualizar `docs/INDEX.md` (se criou/moveu/renomeou arquivos) e `CHANGELOG.md`.
  4. Trabalhar em branch própria (`feat/vX.Y.Z-descricao` ou `fix/vX.Y.Z-descricao`), nunca direto em `main`.
  5. Criar tag anotada de checkpoint (`git tag -a vX.Y.Z -m "..."`) e abrir **Pull Request** didático para `main`.

## 3. Estilo de Resposta (Para Leigos & Ensino)
O usuário é iniciante em GitHub. **Toda resposta de entrega** deve ser escrita em **português claro e didático**, contendo:
1. **O que foi feito** — resumo simples do ponto de vista de quem usa o site.
2. **Como foi feito por baixo dos panos** — explicação curta sem jargão solto (quando usar um termo técnico, traduza em 1 frase).
3. **O que aconteceu no GitHub** — explique o que é a *branch*, *commit*, *tag de checkpoint* e *Pull Request* daquela entrega e como o usuário pode conferir ou voltar atrás se quiser.
4. **Próxima versão** — sempre pergunte se o usuário confirma a próxima versão (`0.x.0` ou `0.x.y`; padrão patch se não responder).

## 4. Regras de Arquitetura e Segurança
- **Stack:** React + TypeScript + Vite + **CSS puro modular** (`src/styles/tokens.css`). **Não usar Tailwind CSS.**
- **Visual:** Apple Liquid Glass minimalista — claro (branco/gelo) e escuro (preto profundo `#090a0d`, sem roxo/violeta). Cores vivas apenas para dados financeiros (verde receita, vermelho gasto, azul saldo).
- **Segurança:** Repositório é **público** (GitHub Pages). **NUNCA** commitar PDFs, extratos, backups JSON, tokens, senhas ou chaves privadas.
- **Autenticação:** Em produção (`!import.meta.env.DEV`), o Login Google OAuth travado no e-mail autorizado é **100% obrigatório**. Qualquer modo de pré-visualização local deve existir apenas atrás de `import.meta.env.DEV`.
