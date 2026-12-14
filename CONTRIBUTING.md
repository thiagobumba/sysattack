# Como trabalhar neste repositório (fluxo git)

Resumo de uma página. A versão completa está em [`docs/07-desenvolvimento.md`](docs/07-desenvolvimento.md#fluxo-de-trabalho-e-versionamento).

## Branches

| Branch | Para quê | Quem recebe |
|---|---|---|
| `main` | Só versões **oficiais** publicadas. Cada commit em `main` tem uma tag `vX.Y.Z`. | Pull request de `release/X.Y.Z` (ou de `hotfix/*`) |
| `claude/dev` | **Integração**: tudo que está pronto para a próxima versão. Os scripts de atualização (`atualizar.ps1`) leem esta branch. | Pull request de `feature/*` e `bugfix/*` |
| `feature/<nome>` | Uma funcionalidade nova. Nasce de `claude/dev`. | — |
| `bugfix/<nome>` | **Um bug por branch**, nasce de `claude/dev`. Ex.: `bugfix/spot-relatorio-vazio`. | — |
| `release/X.Y.Z` | Preparação da versão: RCs, ajustes finais, `version.json` e CHANGELOG. Nasce de `claude/dev`. | — |
| `hotfix/<nome>` | Correção urgente de uma versão já oficial. Nasce de `main` e volta para `main` **e** `claude/dev`. | — |

## Ciclo de uma versão

```
feature/* ─┐
bugfix/*  ─┴─► claude/dev ──► release/1.2.0 ──► (tags v1.2.0-rc.1, v1.2.0-rc.2 …) ──► main ──► tag v1.2.0
                   ▲                                                                    │
                   └──────────────────────── merge de volta (sincroniza) ◄──────────────┘
```

1. **Feature ou bug:** crie a branch a partir de `claude/dev`, faça os commits (em português, dizendo o que mudou e por quê), abra um pull request para `claude/dev` e mescle com merge commit (`--no-ff`). Apague a branch depois.
2. **Release candidate:** quando o escopo da versão fecha, crie `release/X.Y.Z` a partir de `claude/dev`. Daqui para frente só entram correções de bugs encontrados nos testes. Cada rodada de testes é marcada com `vX.Y.Z-rc.N` (pré-lançamento no GitHub, com o `.war` anexado) e o `stage` em `version.json` fica `RC`.
3. **Versão final:** com o RC aprovado, ajuste `version.json` (`stage: "Oficial"`, data), mova "Não publicado" no CHANGELOG para a versão, abra o pull request `release/X.Y.Z` → `main`, mescle, crie a tag `vX.Y.Z` e a release no GitHub com os dois `.war` (Tomcat 9 e Tomcat 10/11).
4. **Sincronize:** mescle `main` de volta em `claude/dev` para os dois ficarem iguais.
5. **Hotfix:** bug crítico na versão oficial → `hotfix/<nome>` a partir de `main`, pull request para `main`, tag de correção (`vX.Y.Z+1`) e mescle também em `claude/dev`.

## Nomes de versão e tag

- Versão: `MAIOR.MENOR.CORREÇÃO` (ex.: `1.2.0`). Funcionalidade nova sobe o MENOR; só correção sobe a CORREÇÃO.
- Tags: `v1.2.0-alpha`, `v1.2.0-beta`, `v1.2.0-rc.1`, `v1.2.0`. Apenas `vX.Y.Z` (sem sufixo) é versão oficial.
- Todo o resto (mensagem de commit, documentação, CHANGELOG, `?v=NN`) segue o fluxo obrigatório do [`CLAUDE.md`](CLAUDE.md).

## Antes de abrir o pull request

- [ ] Compila (`mvn -q compile`; para Tomcat 10/11 também `-Pjakarta`).
- [ ] CHANGELOG ("Não publicado") e `docs/` atualizados.
- [ ] `?v=NN` aumentado nos quatro HTML quando mexeu em `js/` ou `css/`.
- [ ] Sem segredos no commit (`config.properties`, chaves, senhas).
