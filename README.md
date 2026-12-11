# Solaris

Um caderno local para macOS. Abra uma pasta do Finder e trabalhe diretamente nos seus arquivos Markdown e desenhos Excalidraw. O app funciona offline, inclusive para renderizar diagramas e carregar as fontes de desenho.

## Primeira abertura

O Solaris abre um caderno de exemplo. Clique no nome **Meu caderno** ou pressione **⌘ O** para selecionar outra pasta. Você pode escolher um cofre existente do Obsidian. O Solaris ignora arquivos ocultos, incluindo a pasta de configuração `.obsidian`. O botão de pasta ao lado de **Aparência** abre o cofre no Finder.

- **Notas.** Use **⌘ N** para abrir uma nota em branco chamada **Sem título**. Para criar diretamente em uma pasta, clique nela com o botão direito e escolha o tipo de arquivo. Clique no título no topo para renomear. **Enter** ou um clique fora confirma, e **Esc** cancela. Arraste o arquivo na barra lateral para movê-lo. Use **Editar** para escrever e **Ler** para visualizar títulos, tabelas, listas de tarefas, imagens locais e blocos de código. Links Markdown e referências como `[[Nota|apelido]]` navegam entre arquivos.
- **Diagramas.** Use um bloco de código com a linguagem `mermaid` ou clique na caneta ao lado de **Arquivos** para criar um desenho Excalidraw. O editor abre cenas JSON com extensão `.excalidraw`. Para migrar desenhos do plugin Obsidian encapsulados em `.excalidraw.md`, exporte a cena em formato Excalidraw no plugin.
- **Biblioteca.** Crie pastas, procure arquivos pelo nome com **⌘ K** e importe anexos. A importação copia para a pasta do arquivo selecionado ou para a raiz quando nenhum arquivo está selecionado. Nomes existentes são preservados. Arraste um arquivo para outra pasta ou use o menu de contexto para mover, renomear ou excluir. A lista pode ser atualizada na barra lateral.
- **Aparência.** Use **⌘ ,** para escolher tema, cor de destaque, fonte, tamanho e largura de leitura. O campo de CSS permite alterar a interface inteira. Por exemplo, `.prose h2 { color: var(--accent); }`. As preferências ficam no perfil local do aplicativo.
- **Gravação.** A edição é salva após uma breve pausa e antes de trocar de arquivo, de cofre ou fechar a janela. **⌘ S** antecipa a gravação. Se o conteúdo em disco divergir da revisão aberta, o Solaris guarda o rascunho em um arquivo irmão com “conflito” no nome.
- **YouTube no quadro.** Cole um link de vídeo no fundo do quadro ou escolha **Inserir box → YouTube**. Dê play na própria box. O link fica salvo no arquivo do quadro e a reprodução usa internet.
- **Anotações de PDF.** Traços, marcações e notas de texto são salvos automaticamente no PDF original. O arquivo marcado pode ser aberto em outros leitores, e as marcações continuam editáveis no Solaris.

## Executar ou gerar o aplicativo

Use **⌘ + rolagem para cima** para ampliar e **⌘ + rolagem para baixo** para reduzir o zoom em Markdown, PDF, HTML e na prévia de arquivos Word (`.doc` e `.docx`). A prévia do Word é somente para leitura.

Em um Mac com Node.js 22.12 ou superior e npm, rode:

```sh
npm ci
npm start
```

Para gerar o aplicativo da arquitetura do Mac atual:

```sh
npm run package:mac
open release/Solaris-darwin-*/Solaris.app
```

O pacote usa assinatura ad hoc para uso local. O repositório contém o código, o lockfile, o ícone e a receita de empacotamento. O primeiro build precisa de internet para baixar as dependências.

## Verificar

```sh
npm test
npm run test:app
```

A segunda suíte abre o aplicativo em um perfil temporário. Ela testa o percurso entre a interface e os arquivos, incluindo desenho, Mermaid, importação e fechamento com edições pendentes. Para validar um pacote pronto, defina `SOLARIS_BINARY` como o caminho absoluto do executável dentro de `Solaris.app/Contents/MacOS` e rode `node tests/desktop.mjs`.

## Sincronização e backup

Para uso pessoal, é possível selecionar um cofre no iCloud Drive e deixar o macOS sincronizar os arquivos. Mantenha a pasta baixada no Mac para uso offline. Uma cópia versionada independente permite restaurar uma nota após uma exclusão propagada pelo sincronizador. O Time Machine atende a esse caso com um disco externo. [iCloud Drive](https://support.apple.com/en-us/108922) · [Time Machine](https://support.apple.com/en-us/104984)

Para uma futura versão com backup integrado, uma opção é enviar conteúdo cifrado para um bucket privado do Cloudflare R2, deduplicar por hash e guardar um manifesto por versão do cofre. A restauração deve poder recriar uma versão em outra pasta. Contas, envio, retenção e restauração na nuvem são propostas de evolução. [Franquia do R2](https://developers.cloudflare.com/r2/pricing/)
