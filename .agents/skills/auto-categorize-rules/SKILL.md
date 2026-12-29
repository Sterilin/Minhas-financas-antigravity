---
name: auto-categorize-rules
description: >-
  Protocolo recorrente e 100% privado para ler categorias atuais, regras,
  edições manuais e extratos no Google Drive, reconciliar o dicionário genérico
  brasileiro e propor associações de lançamentos "Sem Categoria" com aprovação
  obrigatória antes de atualizar minhas-financas-sync.json.
---

# Auto-Categorize Rules — Minhas Finanças Pro

Use esta skill sempre que o usuário pedir para **atualizar regras de categorias automaticamente**, **aprender com as edições manuais** ou **preencher lançamentos "Sem Categoria"** no repositório `Sterilin/Minhas-financas-antigravity`.

## 0. Limites de Segurança e Privacidade (Invioláveis)
- **Zero dados pessoais no Git:** este repositório é público (GitHub Pages). **NUNCA** copie extratos, PDFs, planilhas, backups JSON, IDs privados do Drive, nomes de pessoas ou estabelecimentos pessoais para dentro do repositório ou de qualquer commit.
- **Área temporária isolada:** baixe arquivos do Google Drive **exclusivamente** para `/tmp/` e apague artefatos sensíveis ao terminar se necessário.
- **Planilha legado somente leitura:** nunca edite células diretamente na planilha original `Historico-Legado-2019-2025`. Todo preenchimento vai para `minhas-financas-sync.json` (100% reversível).
- **Dicionário público (`defaultRules.ts`):** apenas grandes marcas nacionais genéricas brasileiras (zero nomes próprios, lojas de bairro pessoais ou descrições de Pix de terceiros) podem ser propostas para `src/services/categorizer/defaultRules.ts`.

## 1. Leitura do Estado Atual no Google Drive (em `/tmp/`)
Localize e baixe usando o CLI `gdrive readonly`:
1. **`minhas-financas-sync.json`** (na pasta privada de backup configurada no app):
   - Leia `settings.categoryGroups`, `settings.categoryDefinitions`, `categoryRules`, `manualOverrides` e `settings.accounts` (para obter as pastas de cada conta/cartão e `legacySheetName`).
2. **Todos os extratos atuais** (PDFs, OFX e CSV nas pastas configuradas de cada conta/cartão).
3. **Planilha de histórico legado** (ex.: `Historico-Legado-2019-2025`), exportada para `/tmp/` como `.xlsx` via `gdrive readonly export <id> /tmp/legacy.xlsx --format xlsx`.
4. Processe usando exatamente a lógica do projeto (`src/services/pdf/`, `src/services/importers/ofxCsvParser.ts`, `src/services/legacy/xlsxParser.ts` e `src/services/categorizer/categorizer.ts`) para reproduzir fielmente quais transações caem em `Sem Categoria` ou em cada regra.

## 2. As 3 Análises Obrigatórias
1. **Aprender das Edições Manuais (`manualOverrides`):**
   - **Mantenha todas as edições manuais existentes intactas** como garantia.
   - Extraia padrões reutilizáveis (`extractMerchantSignature` / `suggestMerchantPattern`) para criar regras automáticas que cubram outras transações iguais (passadas e futuras).
2. **Higiene & Reconciliação com `defaultRules.ts`:**
   - Compare `categoryRules` atuais do Drive com `DEFAULT_CATEGORY_RULES` (`src/services/categorizer/defaultRules.ts`).
   - Proponha adicionar marcas genéricas ausentes **adaptando os nomes de categoria às categorias atuais do usuário** (ex.: se o usuário renomeou `Educação` para `Curso`, adapte a regra para `Curso` — nunca crie categorias fantasmas).
   - Audite as regras antigas e sinalize qualquer regra genérica demais ou que esteja classificando estabelecimentos na categoria errada.
3. **Preenchimento de `"Sem Categoria"` (Extratos atuais + Legado):**
   - Separe todos os itens sem categoria (tanto dos extratos atuais quanto do histórico legado) em duas listas claras:
     - **Alta confiança** → candidatas a **Regra automática** (`categoryRules`).
     - **Dúvidas / Casos pontuais** → apresente data, valor, descrição e sugestão para o usuário escolher entre *Regra automática*, *Edição manual* (`manualOverrides`) ou *Ignorar*.

## 3. Portão de Aprovação Obrigatório (Antes de Gravar)
- **NUNCA** execute `gdrive mutate update` sem confirmação explícita do usuário.
- Apresente tabelas organizadas em português claro:
  1. Regras novas extraídas das edições manuais;
  2. Regras genéricas novas vindas de `defaultRules.ts` (mostrando adaptações de nome);
  3. Alertas sobre regras antigas com possível erro ou conflito de prioridade;
  4. Propostas para `"Sem Categoria"` separadas em **Alta confiança** vs. **Dúvidas / Pontuais**.
- Aguarde o "ok" ou ajustes do usuário antes de gravar.

## 4. Gravação Segura & Sincronização
Após aprovação explícita:
1. Atualize `minhas-financas-sync.json` mantendo `schemaVersion: "1.0.0"`, preservando todos os demais campos (`settings`, `goals`, `portfolio`, `homePlan`, `manualOverrides` existentes) e atualizando `updatedAt` para o timestamp ISO atual (`new Date().toISOString()`).
2. Valide o JSON resultante contra `schemas/sync-state.schema.json` e `schemas/category-rule.schema.json` (zero duplicatas de `id` ou `pattern` conflitante, todas as categorias apontando para nomes válidos em `settings.categoryDefinitions`).
3. Suba com `gdrive mutate update <fileId> /tmp/sync-state-updated.json` (preserva o mesmo ID de arquivo no Drive).
4. Oriente o usuário a clicar em **Sincronizar** no site para puxar as novas regras e edições imediatamente.
5. Se houver novas grandes marcas nacionais genéricas aprovadas para o repositório, atualize `src/services/categorizer/defaultRules.ts` em uma branch/PR separada seguindo `AGENTS.md` (com testes, versão e checklist de checkpoint).
