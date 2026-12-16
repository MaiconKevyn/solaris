# Plano de integração do Jupyter ao Solaris

## Fluxo e critérios de entrega

1. Criar ou importar um notebook v4 no cofre. Integrar menus, paleta, extensão, ícone, abas, favoritos, renomeação, salvamento com revisão, histórico e recuperação em cópia. Indexar texto das células, sem indexar imagens nem resultados. Tratar links Markdown e wikilinks nas células de texto ao mover arquivos.
2. Usar a página do Solaris como editor, com células de código Python e Markdown, visualização, inserção, duplicação, reordenação e exclusão. Preservar células raw, anexos, metadados, IDs e saídas desconhecidas. Abrir formatos incompatíveis com diagnóstico, impedindo sobrescrita acidental.
3. Separar o processo principal, a interface isolada e um auxiliar Python por sessão. Restringir solicitações à janela e ao cofre ativos. Resolver a pasta pelo cofre e pela origem local da importação, preparar o interpretador automaticamente e pedir confiança antes de instalar ou executar. Preservar a escolha manual como opção. Nunca executar ao abrir um arquivo, restaurar abas ou renderizar saídas. Usar o kernel Python local e ignorar comandos em metadados. O código autorizado tem as permissões do usuário do Mac.
4. Implementar execução individual, Shift+Enter, execução sequencial até o primeiro erro, interrupção, reinício e limpeza de saídas. Manter variáveis entre células. Encerrar processos ao fechar a sessão. Proteger contra respostas atrasadas de outro documento. Mostrar stdout, erros, tabelas sanitizadas e imagens, com limite por célula. Permitir reutilizar figuras nas notas e nos quadros.
5. Entregar uma exploração reproduzível de energia solar com dados fictícios, verificações, tabela, série temporal e barras. Incluir uma cópia executada no pacote e uma ação para abrir uma cópia editável no cofre.
6. Validar o formato com nbformat, executar em kernel limpo e conferir os números. Cobrir o cofre e o processo com testes, exercitar o Electron com perfis temporários e conferir telas clara, escura e compacta. Repetir no pacote assinado, revisar diff, publicar e conferir o app instalado e o backup.

## Interface

A página usa as variáveis de tema existentes. No tema claro, fundo #fdfcf9, texto #292b26, texto secundário #62645c, divisórias #deded4 e editor #fffefa. A cor de seleção vem da preferência de destaque. A interface usa a fonte do sistema, a narrativa usa as fontes e largura da leitura, o código usa monoespaçada. O zoom atua no conteúdo.

    [ícone] Notebook Jupyter   Título   [favorito] [índice]   [laser] [zoom] [largura] [tela cheia]
    + Código  + Markdown   ▷ Executar tudo   □  ↻       Python
            Título da exploração
            Pergunta e método
      [1]   código                                      [ações da célula]
            tabela
      [2]   código
            gráfico                                       [copiar]

A revisão do desenho priorizou a continuidade da leitura. A margem esquerda reúne ordem de execução e botão de rodar. Ações locais aparecem no foco ou ao passar o mouse. Texto e resultados ficam alinhados ao código. Em larguras menores as ferramentas se compactam, com rótulos acessíveis.

## Escopo técnico

A primeira integração prioriza Python local, sem serviço web nem dependência de nuvem. Kernels remotos, widgets com JavaScript arbitrário e execução dentro de notas Markdown exigem decisões de confiança e ciclo de vida próprias. Um arquivo importado mantém dados de saída não interpretados para poder voltar ao Jupyter. O kernel é transitório e o arquivo guarda o código e os resultados.
