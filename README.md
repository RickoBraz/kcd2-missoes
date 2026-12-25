# Missões de KCD2

Guia de missões, habilidades e troféus de *Kingdom Come: Deliverance II* em português, feito para o celular.
Funciona offline e guarda o progresso só no aparelho.

## Editar o guia

- `dados/missoes.json`: uma missão por linha. `abre` é a principal em que ela fica disponível; `prazo` é a principal que não deve ser iniciada antes dela. Se os dois forem iguais, a missão só existe durante essa principal e precisa terminar antes de ela ser concluída. `requer` lista as missões que precisam estar concluídas para esta desbloquear; uma lista dentro da lista, como `[[28,29]]`, significa que basta uma delas. `durante` lista as que só precisam ter sido iniciadas. `sinopse` é o resumo sem spoilers. `inicia` lista as missões que, ao serem concluídas, fazem esta começar sozinha. `comecar` diz como iniciá-la. `notas` traz só o que não cabe nos outros campos, com um parágrafo por `\n`; dicas de troféu da própria missão ficam em `como`, em `trofeus.json`.
- `dados/trofeus.json`: um troféu por linha. `missao` é o número da missão ligada a ele. `auto` lista as missões que, concluídas, marcam o troféu sozinhas.
- `dados/habilidades.json`: uma habilidade (perk) por linha, da mais para a menos recomendada. `guias` é em quantos dos 9 guias consultados ela é indicada e define o grupo em que aparece. `requer` é a habilidade que precisa vir antes; `exclui`, a que fica bloqueada. `≈` antes do nome marca tradução própria.

Não mude o campo `n` de um item que já existe: o progresso salvo usa esse número.

## Publicar

Em Settings > Pages, escolha "Deploy from a branch", a branch `main` e a pasta `/ (root)`.

Se criar ou renomear arquivos, atualize a lista `ARQUIVOS` em `sw.js`.

Projeto de fã, sem vínculo com a Warhorse Studios.