## O que muda e por quê

<!-- Em português, linguagem de usuário. -->

## Tipo

- [ ] feature (nasce e volta para `claude/dev`)
- [ ] bugfix (um bug por pull request, volta para `claude/dev`)
- [ ] release / RC (`release/X.Y.Z`)
- [ ] hotfix (nasce de `main`, volta para `main` e `claude/dev`)

## Checklist

- [ ] Compila (`mvn -q compile`; `-Pjakarta` quando mexer em servlet)
- [ ] CHANGELOG ("Não publicado") atualizado
- [ ] `docs/` atualizada (guia, funcionalidades, API, modelo de dados)
- [ ] `?v=NN` aumentado nos quatro HTML (se mexeu em `js/` ou `css/`)
- [ ] `SCHEMA_VERSION` aumentado se o banco mudou (nada apagado)
- [ ] Sem segredos no commit
