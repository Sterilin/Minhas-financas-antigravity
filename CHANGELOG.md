# Changelog — Minhas Finanças Pro

Todas as mudanças notáveis deste projeto são registradas neste arquivo.
O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o versionamento segue [SemVer](https://semver.org/lang/pt-BR/) (veja `docs/VERSIONING.md`).

## [0.1.1] - 2026-12-23

### Corrigido & Melhorado
- **GitHub Actions em Node 24:** atualizado `actions/checkout` (`v4 → v7`), `actions/setup-node` (`v4 → v7`), `actions/upload-pages-artifact` (`v3 → v5`) e `actions/deploy-pages` (`v4 → v5`), eliminando o aviso de depreciação do Node 20.
- **Deploy GitHub Pages mais transparente:** adicionado fallback seguro (`vars || secrets`) e um passo de verificação que confirma no log se `VITE_GOOGLE_CLIENT_ID` e `VITE_ALLOWED_EMAIL` chegaram ao build (sem nunca imprimir o valor).
- **Guia OAuth (`docs/GOOGLE_OAUTH_SETUP.md`):** reforçado o aviso de que é preciso reexecutar o workflow **Deploy GitHub Pages** (ou aprovar um PR) e usar atualização forçada (`Ctrl+Shift+R`) após cadastrar variáveis no GitHub.
- **Teste de versão:** `schemas.test.ts` agora também confere se `APP_VERSION` em `src/config/appConfig.ts` está sincronizado com `package.json`.

## [0.1.0] - 2026-12-23

### Adicionado
- **Fundação do Projeto:** novo app do zero com React 19, TypeScript (modo estrito), Vite e CSS puro modular (sem Tailwind).
- **Kit para Economia de Tokens & Regras Permanentes:** `AGENTS.md`, `docs/CONTEXT.md`, `docs/INDEX.md`, `docs/VERSIONING.md`, `docs/ROADMAP.md`, `docs/GOOGLE_OAUTH_SETUP.md` e Skill `minhas-financas-workflow`.
- **Sistema de Schemas (JSON Schema Draft 2020-12):** `manifest`, `transaction`, `settings`, `category-rule`, `goal` e `module-registry` em `schemas/`.
- **Design System Apple Liquid Glass:**
  - Tema **Claro** (branco/gelo) e tema **Escuro** (preto profundo estilo Antigravity, sem roxo/violeta).
  - Controle estilo iPhone em **Configurações** com 4 presets (`Fosco`, `Sutil`, `Equilibrado`, `Vidro Intenso`), slider contínuo (`0–100%`) e pré-visualização ao vivo.
  - Barra de navegação flutuante de vidro (topo no desktop, base com menu `Mais` no celular).
  - Modo Privacidade (borra valores monetários com `blur`).
- **Segurança & Login Google OAuth 2.0:** integração com Google Identity Services travada no e-mail autorizado (`VITE_ALLOWED_EMAIL`) com token mantido apenas em memória. Pré-visualização local bloqueada automaticamente em produção (`import.meta.env.DEV`).
- **Configurações Interativas:** dia de início do mês fiscal configurável (padrão `16`), escopo do Pareto/Heatmap, chips editáveis de Categorias de Custo Fixo e Padrões Ignorados e IDs das 3 pastas do Google Drive.
- **Automação GitHub:** workflows de CI (`typecheck`, `test:run`, `build`) e deploy automático no GitHub Pages.
- **Testes Automatizados:** suítes para schemas, tokens Liquid Glass, tela de Configurações e autenticação.
