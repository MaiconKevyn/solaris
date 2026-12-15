# Instruções do Solaris

## Entrega de cada alteração

Ao finalizar qualquer alteração neste repositório, faça o commit, o push e a atualização do Solaris instalado no Mac. Execute as etapas sem pedir nova confirmação, salvo orientação expressa do usuário em contrário.

1. Revise o diff e inclua apenas os arquivos da tarefa. Preserve o trabalho local alheio à alteração.
2. Atualize a versão em `package.json` e `package-lock.json` com `npm version patch --no-git-tag-version --ignore-scripts`, salvo se a entrega já tiver uma nova versão definida.
3. Execute `npm test`, gere o pacote com `npm run package:mac` e valide os fluxos afetados. Use um perfil temporário nos testes do app. Para testar o pacote, defina `SOLARIS_BINARY` com o caminho absoluto do executável gerado.
4. Faça o commit e o push da branch atual para o remoto correspondente. Confirme que o hash remoto corresponde ao commit local.
5. Atualize `~/Applications/Solaris.app` com o pacote validado em `release/Solaris-darwin-<arquitetura>/Solaris.app`. Feche o app normalmente para permitir o salvamento, preserve uma cópia recuperável da instalação anterior e mantenha os dados e preferências do usuário.
6. Reabra o app instalado. Verifique a assinatura com `codesign`, a versão em `Info.plist` e no `package.json` interno, a igualdade dos arquivos `app.asar` gerado e instalado e o caminho do processo em execução.

Informe a versão instalada, os testes executados, o commit e a confirmação do push. Se alguma etapa falhar, investigue e tente corrigir. Declare qualquer pendência e preserve a última instalação funcional.

## Merge requests

Quando a mensagem começar com `/make-mr`, use a skill pessoal `make-mr` e trate o restante da mensagem como as notas do autor para a descrição da merge request.
