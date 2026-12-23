# Versionamento, Histórico e Checkpoints

Este projeto usa **Versionamento Semântico (`MAJOR.MINOR.PATCH`)** combinado com **Branches**, **Pull Requests** e **Tags anotadas** no GitHub.

## Como escolher o número da versão

| Tipo de mudança | Exemplo | Quando usar |
| :--- | :--- | :--- |
| **MAJOR (`X.0.0`)** | `1.0.0` | **Somente quando você disser explicitamente** (ex.: lançamento oficial completo). |
| **MINOR (`0.X.0`)** | `0.2.0`, `0.3.0` | Nova página, módulo ou etapa planejada do `docs/ROADMAP.md`. |
| **PATCH (`0.X.Y`)** | `0.1.1`, `0.1.2` | **Padrão automático** quando você não especificar versão (ajustes, correções, polimentos visuais). |

> **Regra de ouro:** em toda entrega a IA vai confirmar a versão com você. Se você não citar nenhuma versão no pedido, será assumido incremento de patch (`+0.0.1`).

## Dicionário rápido de GitHub (para leigos)

- **Branch (ramificação):** uma "cópia paralela" do código onde fazemos testes e alterações novas sem mexer na versão principal (`main`) que está no ar. Ex.: `feat/v0.1.0-foundation`.
- **Commit (salvamento):** um ponto salvo com descrição curta do que mudou.
- **Tag (checkpoint oficial):** uma etiqueta permanente (ex.: `v0.1.0`) que funciona como um **"save point" de videogame** — você sempre consegue ver ou restaurar exatamente como o site estava naquele dia.
- **Pull Request (PR):** um "pedido de revisão" visual no GitHub que mostra todas as linhas alteradas antes de juntar a branch nova na `main`. Quando você clica em **Merge**, o site no GitHub Pages é atualizado automaticamente.

## Como voltar a um checkpoint antigo (Rollback)

No GitHub (sem precisar usar terminal):
1. Abra o repositório e clique em **Tags** (ao lado do seletor de branch `main`).
2. Escolha a tag desejada (ex.: `v0.1.0`) para inspecionar ou baixar o código exato daquele momento.

No terminal (caso queira restaurar localmente):
```bash
git checkout v0.1.0
```
*(Para voltar ao estado atual depois: `git checkout main`)*
