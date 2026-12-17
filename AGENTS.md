# Instruções do Solaris

## Entrega de cada alteração

Ao finalizar qualquer alteração neste repositório, faça o commit, o push e a atualização do Solaris instalado no Mac. Execute as etapas sem pedir nova confirmação, salvo orientação expressa do usuário em contrário.

1. Revise o diff e inclua apenas os arquivos da tarefa. Preserve o trabalho local alheio à alteração.
2. Atualize a versão em `package.json` e `package-lock.json` com `npm version patch --no-git-tag-version --ignore-scripts`, salvo se a entrega já tiver uma nova versão definida.
3. Execute `npm test`, gere o pacote com `npm run package:mac` e valide os fluxos afetados. Se a instalação atual incluir o Tectonic, use `SOLARIS_TECTONIC="$HOME/Applications/Solaris.app/Contents/Resources/tectonic" npm run package:mac`. Use um perfil temporário nos testes do app. Para testar o pacote, defina `SOLARIS_BINARY` com o caminho absoluto do executável gerado.
4. Faça o commit e o push da branch atual para o remoto correspondente. Confirme que o hash remoto corresponde ao commit local.
5. Execute `npm run install:mac` após validar o pacote e confirmar o push. O instalador fecha o Solaris normalmente, mantém a versão anterior apenas durante a troca e verifica assinatura, versões interna e externa, igualdade dos arquivos `app.asar`, abertura em perfil temporário e caminho do processo reaberto.
6. Mantenha somente `~/Applications/Solaris.app`. O instalador remove a versão anterior e a cópia de `release` após a validação. Não crie backups permanentes do aplicativo. Se a recuperação automática falhar, preserve a cópia temporária até restabelecer uma instalação funcional. Nunca remova dados, preferências ou documentos do usuário.

Informe a versão instalada, os testes executados, o commit e a confirmação do push. Se alguma etapa falhar, investigue e tente corrigir. Declare qualquer pendência e preserve a última instalação funcional.

## Merge requests

Quando a mensagem começar com `/make-mr`, use a skill pessoal `make-mr` e trate o restante da mensagem como as notas do autor para a descrição da merge request.
