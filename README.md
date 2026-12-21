# Solaris

Um caderno local para macOS. Organize seus arquivos Markdown, notebooks Jupyter e desenhos Excalidraw em Books. O app funciona offline, inclusive para renderizar diagramas e carregar as fontes de desenho.

## Primeira abertura

O Solaris reúne os arquivos atuais no Book **Geral**. Você pode renomeá-lo para **Work** e criar um segundo Book chamado **Personal**. O botão de pasta ao lado de **Configurações** abre a pasta de dados no Finder. Se você já usava uma pasta personalizada, o Solaris continua a ler essa pasta.

## Books

- **Criar e organizar.** Clique em **Novo Book** na barra lateral ou pressione **⌥ ⌘ N**. Digite o nome, escolha uma cor e marque as pastas e arquivos que deseja reunir. Pressione **Enter** para criar. Use **Editar Book** para alterar nome e cor ou trazer mais itens.
- **Trocar.** Clique no Book ou use **⌘ 1** a **⌘ 9**, na ordem da barra lateral. A paleta **⌘ P** também aceita o nome do Book. Cada Book mostra suas abas, favoritos e resultados de busca.
- **Mover.** Arraste uma pasta ou arquivo da raiz para outro Book ou use o menu de contexto. Cada pasta leva todo o seu conteúdo. Para separar um item interno, use **Renomear / Mover** e escolha a raiz antes de arrastá-lo para outro Book.
- **Armazenamento.** Todos os Books compartilham a mesma pasta, local ou no iCloud Drive. A associação ao Book fica no perfil local e mantém os caminhos no Finder. Os nomes da raiz precisam ser únicos entre Books. Itens novos na raiz pelo Finder aparecem no primeiro Book. Renomeie pelo Solaris para preservar a associação. Ao remover um Book, seus itens passam para o primeiro Book restante.

## Armazenamento no iCloud Drive

Em **Configurações → Armazenamento**, escolha **Copiar e usar no iCloud Drive**. O Solaris salva as edições pendentes, verifica cada arquivo com SHA-256 e reabre a nova pasta. A primeira cópia usa `iCloud Drive/Solaris`. Se o nome estiver ocupado, o app acrescenta um número e preserva as pastas existentes. Use **Abrir no Finder** para localizar a pasta ativa. **Copiar e usar neste Mac** faz a operação inversa e mantém a cópia anterior no iCloud.

O macOS sincroniza adições, edições e exclusões. Confira o andamento do envio no Finder e selecione **Manter Downloads** na pasta para trabalhar offline. O histórico de versões, as preferências ativas e a organização dos Books continuam no perfil deste Mac. A migração também grava uma cópia dos Books e ajustes daquele momento em `.solaris/settings-*.json`. Essa cópia não é atualizada a cada edição nem aplicada automaticamente em outro Mac.

## Arquivos e edição

- **Notas.** Use **⌘ N** para abrir uma nota em branco chamada **Sem título**. Para criar diretamente em uma pasta, clique nela com o botão direito e escolha o tipo de arquivo. Clique no título no topo para renomear. **Enter** ou um clique fora confirma, e **Esc** cancela. Arraste o arquivo na barra lateral para movê-lo. Use **Editar** para escrever e **Ler** para visualizar títulos, tabelas, listas de tarefas, imagens locais e blocos de código. Links Markdown e referências como `[[Nota|apelido]]` navegam entre arquivos.
- **Formatação de notas.** Em **Editar** ou **Dividido**, selecione o texto e use a barra de ferramentas para aplicar títulos, negrito (⌘ B), itálico (⌘ I), tachado, destaque (`==texto==`), código, citações e listas. Use **•••** para blocos de código, callouts e desenhos. O modo **Dividido** mostra o Markdown e o resultado lado a lado. Arraste a divisória para ajustar a proporção ou dê dois cliques para igualar as larguras. A proporção fica salva por nota neste Mac.
- **Imagens.** Cole uma captura com ⌘ V, arraste arquivos para o editor ou clique no ícone de imagem. Escolha a largura antes de inserir ou edite o percentual em `![Foto](<foto.png> "width=50%")`. Arraste imagens da barra lateral para reutilizá-las sem criar cópias. Novos arquivos ficam ao lado da nota, com nomes exclusivos e limite de 24 MB por imagem. Ao compartilhar o Markdown, envie também as imagens ou exporte o documento.
- **Cartões de link.** Cole uma URL HTTP ou HTTPS no editor Markdown ou no fundo de um quadro e clique em **Criar cartão**. Para manter a URL, continue escrevendo ou pressione **Esc**. Você também pode selecionar uma box com uma única URL ou usar **Inserir link** na nota para definir o título. Ao criar o cartão, o Solaris consulta o site e salva a miniatura neste Mac. O título e o destino ficam no Markdown, por exemplo `[Referência](<https://example.com/> "solaris-card")`. Se o site não fornecer imagem, aparece um ícone. Clique no cartão para abrir a página no navegador.
- **Vários cartões na mesma box.** Edite uma box Markdown e cole os endereços, um por linha. Escolha **Criar cartões** para converter os links da coluna em lote. Em leitura, use o ícone ao lado de um link para converter só aquele. Use **Continuar lista** para escrever abaixo dos cartões e títulos como `## Santiago` para separar seções. O lápis de cada cartão permite mudar o título, a URL e escolher ou colar uma foto. O Solaris salva uma cópia da foto junto ao quadro. Para ter um cartão ocupando uma box inteira, cole o endereço no fundo do quadro e escolha **Criar cartão**, ou marque **Ocupar a box inteira** ao editar um cartão isolado.
- **Colunas na box Markdown.** No seletor **1 coluna**, escolha duas ou três colunas. O conteúdo atual fica à esquerda. Clique na coluna em que quer escrever. Ao reduzir a quantidade, o Solaris reúne o conteúdo das colunas excedentes na última coluna mantida. Use **⌘Z** para desfazer.
- **Largura das colunas.** Arraste a linha entre duas colunas para redistribuir o espaço entre elas. Em **Dividido**, faça isso na prévia à direita. O quadro salva as proporções de cada box separadamente para duas e três colunas. Clique duas vezes na divisória para igualar as larguras. Com a divisória em foco, use as setas laterais para ajustes finos. **Esc** cancela o arraste e **⌘Z** desfaz o ajuste.
- **Reorganizar cartões.** Na prévia da box, passe o ponteiro sobre um cartão e arraste a alça de seis pontos à esquerda. Solte na linha colorida para mudar a ordem ou mover para outra coluna da mesma box, inclusive uma coluna vazia. **Esc** cancela o arraste e **⌘Z** desfaz a mudança. Com a alça em foco, use as setas para cima e para baixo para reordenar ou as laterais para trocar de coluna.
- **Markdown lado a lado.** Em um arquivo `.md`, escolha **Dividido** na barra superior. No board, selecione a box Markdown e escolha **Dividido** ao lado do controle de colunas. Edite o código à esquerda e acompanhe a prévia à direita. Se houver mais de uma coluna, escolha a aba da coluna que deseja editar. Arraste a divisória para ajustar as larguras ou dê dois cliques para igualá-las. O Solaris guarda a divisão por box neste Mac. Clique novamente em **Dividido** para voltar à leitura.
- **Links já escritos.** Em **Ler** ou **Dividido**, clique em **Criar cartão** ao lado do endereço ou no ícone de cartão junto ao link no texto. Em **Editar**, clique no link no Markdown e escolha **Criar cartão** na barra. A conversão mantém o nome que você deu ao link e só altera a ocorrência escolhida. Use **Desfazer cartão** na leitura ou **⌘ Z** no editor para voltar ao link original.
- **Links e mídia.** Cole uma URL sobre o texto selecionado para criar um link. Cole um endereço do YouTube ou de um site HTTPS sozinho em um parágrafo para ver o player ou a opção **Carregar site** em **Ler** e **Dividido**. Para personalizar o título, use **Incorporar vídeo ou site**, por exemplo `[Referência](<https://example.com/> "embed")`. Vídeos usam internet. A prévia de sites desativa scripts e pode ser bloqueada pela página. Clique no título para abrir no navegador. A exportação preserva os links.
- **Diagramas.** Use um bloco de código com a linguagem `mermaid` ou use **+ → Novo desenho** ao lado de **Arquivos** para criar um desenho Excalidraw. O editor abre cenas JSON com extensão `.excalidraw`. Para migrar desenhos do plugin Obsidian encapsulados em `.excalidraw.md`, exporte a cena em formato Excalidraw no plugin.
- **Biblioteca.** Crie pastas, procure arquivos pelo nome com **⌘ K** e importe arquivos e pastas em **+ → Importar arquivos** ou em **Configurações → Importação → Importar arquivos**. A importação copia para a pasta do arquivo selecionado ou para a raiz quando nenhum arquivo está selecionado. Nomes existentes são preservados. Arraste um arquivo para outra pasta ou use o menu de contexto para mover, renomear ou excluir. A lista pode ser atualizada na barra lateral.
- **Abas lado a lado.** Com dois arquivos abertos, arraste uma aba para a metade esquerda ou direita da área de trabalho e solte sobre a prévia. Também é possível clicar com o botão direito na aba e escolher o lado. As duas abas ficam fixas no início da barra, na ordem dos painéis. Clique no painel que deseja usar e escolha outra aba na barra ou no menu **Abas abertas**. Arraste a divisória para ajustar a largura e dê dois cliques para centralizá-la. **Unir painéis** mantém o documento em foco e as duas abas abertas. A opção de retomar abas também restaura a divisão ao reiniciar.
- **Ordem das pastas.** Arraste uma pasta até a borda superior ou inferior de outra pasta do mesmo nível. Solte quando aparecer a linha de inserção. A ordem fica salva neste Mac e os caminhos no Finder permanecem iguais. Para mover uma pasta para dentro de outra, solte no centro, sobre o contorno tracejado.
- **Guia lateral.** Clique com o botão direito na pasta e escolha **Cor do ícone da pasta**. Ative **Destacar pasta** e selecione **Apenas guia** para manter a linha à esquerda sem preencher o fundo. Use **Cor própria** para escolher uma guia amarela independentemente da cor do ícone.
- **Aparência.** Use **⌘ ,** para escolher tema, cor de destaque, fonte, tamanho e largura de leitura. O campo de CSS permite alterar a interface inteira. Por exemplo, `.prose h2 { color: var(--accent); }`. As preferências ficam no perfil local do aplicativo.
- **Gravação.** A edição é salva após uma breve pausa e antes de trocar de arquivo ou Book e antes de fechar a janela. **⌘ S** antecipa a gravação. Se o conteúdo em disco divergir da revisão aberta, o Solaris guarda o rascunho em um arquivo irmão com “conflito” no nome.
- **YouTube no quadro.** Cole um link de vídeo no fundo do quadro ou escolha **Inserir box → YouTube**. Dê play na própria box. O link fica salvo no arquivo do quadro e a reprodução usa internet.
- **LaTeX.** Use **+ → Novo LaTeX (.tex)** ou importe um arquivo UTF-8. No board, adicione o box **LaTeX** para criar ou vincular um arquivo. No Canvas Livre, procure em **Mais tipos de box**. O box exibe o PDF compilado. Amplie ou reduza com as lupas, a pinça ou **⌘ + rolagem** sobre o PDF. Cada box guarda seu próprio zoom de 50% a 500%. Ao reabrir o quadro neste Mac, você volta ao ponto do PDF em que parou em cada box. Clique na porcentagem para ajustar à largura. Arraste a página para mover o PDF dentro do box ou role para navegar entre as páginas. Um clique simples abre o arquivo. No editor, escolha **PDF**, **Dividido** ou **Código**. No modo dividido, arraste a divisória para ajustar as larguras ou dê dois cliques para igualá-las. O Solaris guarda o modo e a proporção por arquivo neste Mac. Ao entrar em **PDF**, a página se ajusta à largura disponível, independentemente do zoom no modo dividido. Use **Ajustar à página** ao lado de **Compilar** para ver também a altura inteira e **Ajustar à largura** para voltar. O código é salvo automaticamente e recompilado após uma pausa ou com **⌘ Enter**. Se houver erro, clique na linha indicada para corrigi-lo. Use a seta de download para exportar o PDF.
- **PDF.** Amplie até 500% com os botões de zoom ou com **⌘ + rolagem**. Clique no percentual para voltar a 100%. Na leitura dividida, use **Ajustar à largura** para acompanhar a largura do painel. Traços, marcações e notas de texto são salvos automaticamente no PDF original. O arquivo marcado pode ser aberto em outros leitores, e as marcações continuam editáveis no Solaris.

## Estilizar e conectar caixas no Excalidraw

Abra um desenho ou use o lápis de uma cena incorporada no quadro. Ao selecionar uma caixa, o painel **Estilo da caixa** oferece seis combinações prontas, cores independentes para fundo, borda e texto, espessura, cantos, traçado, opacidade e fonte. Em janelas estreitas, abra o painel pelo botão à direita. O ícone de ajustes exibe também os controles originais.

- **Padrão.** Novos retângulos começam com cantos arredondados, traço Arquiteto e fonte Arial. Use **Salvar como padrão** para reutilizar o estilo ao abrir outros desenhos neste Mac. As caixas existentes mantêm a formatação.
- **Fundo** oferece 12 colunas em tons do claro ao escuro. O tema da interface preserva as cores do desenho. Com preenchimento sólido e opacidade de 100%, o fundo da caixa corresponde à amostra.
- **Fundo do canvas** fica no menu ☰ do desenho. Escolha entre 48 cores, use o seletor personalizado ou digite um código HEX e pressione Enter. **Sem fundo** deixa o desenho transparente.
- **Alinhar texto** permite combinar esquerda, centro ou direita com topo, meio ou base dentro da caixa.
- **Alinhar caixas** aparece ao selecionar duas ou mais caixas com **Shift + clique**. Escolha uma borda ou um eixo central. Com três ou mais caixas, **Distribuir** iguala os espaços na horizontal ou na vertical.
- **Guias de alinhamento** vêm ativadas. Ao arrastar, linhas temporárias indicam o encaixe entre bordas ou centros. Segure **⌘** durante o arraste para suspender o encaixe ou desmarque a opção no painel. A grade e as guias funcionam separadamente.
- **Camadas** permite recuar ou avançar uma posição e enviar a seleção diretamente ao fundo ou à frente. Arraste **Opacidade** para ajustar a caixa e o texto de 0% a 100%.
- **Pincel.** Selecione a origem, clique em **Pincel de formatação** e clique no destino. Segure **Shift** ao clicar para continuar aplicando em outras caixas. **Esc** cancela. O pincel mantém o texto, a posição e os vínculos da caixa de destino.
- **Criar setas** — Arraste uma bolinha azul preenchida até outra forma. As pontas acompanham as caixas ao mover, redimensionar e alinhar. Para criar outra seta a partir de uma ponta ocupada, segure **Shift** ao iniciar o arraste.
- **Cor das setas** — Selecione uma ou mais setas, ou o diagrama inteiro. No painel esquerdo, escolha uma cor em **Setas** ou use o conta-gotas. Textos, bordas, fundos e linhas simples mantêm suas cores.
- **Ajustar setas** — Selecione uma seta automática ou passe o mouse sobre a caixa. Arraste a bolinha vazada de uma ponta para outra caixa ou para uma nova posição na mesma borda retangular. Solte perto do meio da borda para voltar ao centro. **Esc** ou soltar no vazio cancela. **⌘ Z** desfaz. Para fazer uma curva, selecione a seta e arraste o ponto central.

## Estudar com o PDF e o quadro

- Clique em **+** ao lado de **Arquivos** ou com o botão direito em uma pasta. Escolha **Novo Canvas** para o Canvas Livre, **Novo Board** para a Grade Bento ou **Novo Scroll (Páginas)** para páginas em sequência vertical. Os três usam o formato `.sboard`. Você pode alternar entre Canvas Livre, Grade Bento e Páginas no mesmo arquivo.
- No **Canvas Livre** e em **Páginas**, arraste pelo conteúdo para mover imagens, post-its, textos, notas Markdown, cartões de link, códigos, formas, diagramas Mermaid e prévias de desenhos. Em um texto ou diagrama editável, o primeiro clique seleciona o box e o segundo abre o editor. Também é possível pressionar **Enter** com o box selecionado. Durante a edição, arraste para selecionar texto. **Esc** sai da edição ou cancela um arraste em andamento. Para mover a tela, segure **Espaço** e arraste.
- Nos cartões do Canvas Livre e de Páginas, clique na capa ou no endereço para abrir o link. Pelo título, clique uma vez para selecionar e outra para editar o Markdown.
- Em **Selecionar**, passe o mouse sobre um box e arraste um dos quatro pontos até outro box. Solte em uma área vazia para criar um box já conectado. Também é possível clicar em **Conectar boxes** e escolher a origem e o destino.
- Clique na linha ou no texto da conexão para editar o rótulo, o traçado, as setas, a cor e a espessura ou para excluir a conexão.
- A barra à esquerda do **Canvas Livre** permite selecionar, mover a tela, conectar boxes, anotar e apagar traços. Para ampliar o espaço, recolha a barra de arquivos. A seta ao lado do título abre as opções de visualização e as abas.
- Em **Formas**, escolha quadrado, retângulo, elipse ou losango. Clique no quadro ou arraste para definir o tamanho. Segure **Shift** para igualar largura e altura. Na Grade Bento, a forma ocupa a próxima célula. Use **Enter**, **Shift+Enter** ou **⌘+Enter** para inserir outra linha no título. Pressione **Esc** ou clique fora para concluir. Selecione a forma para mudar cores, espessura da borda, fonte, tamanho e alinhamento. Dê dois cliques para editar e selecione um trecho para mudar só a sua fonte, tamanho, cor, negrito, itálico, sublinhado ou tachado. Sem seleção, o estilo se aplica a todo o texto. O alinhamento vale para a forma inteira. Use **⌘ B**, **⌘ I** ou **⌘ U** para alternar negrito, itálico ou sublinhado. Em **Fundo**, **Borda** e **Texto**, escolha uma cor da paleta, use o seletor ou digite um código hexadecimal e pressione **Enter**. Escolha **Transparente** em **Fundo** e em **Borda** para deixar só o texto visível. Para restaurar o preenchimento ou o contorno, selecione uma cor na paleta correspondente. Use os pontos laterais para conectar a forma a outros elementos.
- No Canvas Livre e em Páginas, selecione uma forma ou um post-it e clique em **Ajustar ao texto** para remover o espaço livre ao redor do texto mantendo o centro da caixa. Post-its com título visível ou referência de PDF mantêm a largura. Ao arrastar as bordas, a fonte só diminui quando o texto deixa de caber e volta ao tamanho escolhido quando há espaço.
- Para escrever direto no quadro, pressione **T** ou escolha **Texto** e clique onde quiser escrever. **Enter** insere uma linha. **Esc** ou um clique fora conclui a edição. Arraste o texto para mover, clique para formatar e clique de novo para editar. No Canvas Livre e em Páginas, arraste um dos quatro cantos do texto selecionado para aumentar ou diminuir a fonte. Na Grade Bento, o texto entra na próxima célula.
- Escolha **Código** na barra inferior e cole o trecho diretamente, sem cercá-lo com crases. Você pode selecionar a linguagem no cabeçalho. Clique fora para ver a sintaxe destacada, em **Copiar** para copiar o código ou no código já selecionado para voltar à edição.
- No cabeçalho da caixa de código, **Auto** ajusta a fonte entre 80% e 150% conforme as dimensões da caixa. Para fixar a fonte, escolha de 60% a 200% ou use **A↓** e **A↑**. O código mantém as quebras de linha originais e ganha rolagem horizontal e vertical quando necessário.
- Em notas Markdown, clique fora do box ou pressione **Esc** para voltar à leitura formatada. Links e caixas de tarefa funcionam com um clique na prévia. Na **Grade Bento**, um clique no texto da nota continua abrindo o editor.
- Para ajustar só o texto de uma caixa Markdown, use **A↓** e **A↑** ou escolha de **60% a 200%** na barra de formatação. Escolha **100%** para voltar ao padrão. Arraste as bordas no Canvas Livre ou em Páginas para mudar o tamanho da caixa mantendo o percentual.
- Apague o título para reduzir o cabeçalho. Passe o mouse pela faixa superior e escolha **Formatar título do box** para adicionar um novo título.
- Para excluir um box, selecione-o e clique na lixeira no canto superior direito ou pressione **⌫** ou **Delete**. Durante a edição de texto, pressione **Esc** para voltar à seleção antes de excluir. Use **Shift + clique** para selecionar vários boxes e **⌘ Z** para restaurar os boxes excluídos e suas conexões.
- No **Canvas Livre** de um arquivo `.sboard`, clique em **Navegar** para abrir o mapa escuro e buscar blocos. Selecione blocos com **Shift + clique** e use **Área** para agrupá-los. Clique no nome da área para enquadrá-la ou arraste no minimapa para mudar a região visível. Fechar a navegação restaura o tema do caderno.
- Use **Post-it** na barra inferior e digite. Na barra flutuante, **Fundo** muda o papel e **Texto** muda a cor das letras. Selecione um trecho para mudar a fonte, o tamanho, o destaque ou o estilo (⌘B, ⌘I, ⌘U). Sem seleção, a mudança vale para toda a nota. Também é possível alinhar o texto e criar listas. No painel **Lado a lado**, o post-it do cabeçalho também guarda a página atual do PDF.
- No modo de anotação de PDFs, HTML e quadros, arraste uma anotação de texto para movê-la. Clique novamente para editar e pressione **Esc** para sair da edição. O movimento pode ser desfeito pela barra de anotação.
- No PDF, clique em **Anotações** e em **Nota na página** para escrever ao lado do documento. As notas e os grifos são gravados no PDF original. Arraste o divisor para ajustar a largura.
- Em **Ler**, selecione texto de uma página e clique em **Fixar trecho**. O cartão no quadro guarda a citação, a página e espaço para um comentário. Clique na referência para voltar ao trecho. PDFs digitalizados sem texto selecionável permitem criar post-its por página.
- **Lado a lado** abre o quadro escolhido. O botão **+** cria um quadro na pasta do PDF. Os cartões são salvos no arquivo `.sboard`. **Fixar no Quadro** continua disponível para vincular o PDF inteiro.

## Escrever e retomar

- **Notas.** Em Ler ou Dividido, clique na caixa de uma tarefa para concluí-la. Use **Desfazer tarefa** logo depois ou clique de novo. No editor estreito, **Inserir…** reúne os comandos de formatação. Mermaid continua disponível diretamente. Abra o índice pela barra da nota. Quando a janela é estreita, o painel cobre a prévia e pode ser fechado com Esc.
- **Busca.** Clique em **Conteúdo** e digite o trecho. Use as setas e Enter ou clique no resultado para abrir a nota na linha encontrada. A lista começa com até 60 arquivos. A indexação ocorre no Mac ao abrir o Solaris e acompanha mudanças locais. A primeira busca pode aguardar o índice. A busca de texto dos PDFs fica no leitor.
- **Referências.** Digite `[[` para sugerir destinos. Um link ausente permite criar a nota, inclusive em subpastas. Havendo homônimos, escolha pelo caminho. Para um destino inequívoco use `[[/Projetos/Índice.md|Índice do projeto]]`. Quando houver referências ao mover ou renomear, revise os trechos e escolha se quer atualizar os links. Use **Desfazer mudança** no aviso para reverter a última operação antes de continuar a edição.
- **Quadros.** Arquivos `.canvas` abrem em leitura. Revise as diferenças e use **Criar cópia .sboard** para editar. Grupos e links do Canvas são representados como texto. A cópia de trabalho tem nome próprio. As saídas HTML e PDF guardam o layout e as anotações do quadro. Vídeos aparecem como links.
- **PDF.** Digite o número da página e pressione Enter. Abra **⌘ F** ou a lupa para procurar texto selecionável. Enter avança e ⇧ Enter volta. Esc fecha a busca. Páginas digitalizadas sem camada de texto precisam de OCR externo para permitir a pesquisa.
- **Sessão.** Em **Configurações**, escolha **Retomar abas dos Books ao abrir** para guardar abas, arquivo ativo, modo e pastas recolhidas. A preferência vem ativada. Ao iniciar, o Solaris carrega o conteúdo das abas visíveis. Favoritos e posição de leitura são separados pelo caminho completo da pasta. Para importar preferências antigas guardadas apenas pelo nome, confirme manualmente em qual pasta aplicá-las.

## Notebooks Jupyter

Em **Arquivos → + → Novo notebook Jupyter (.ipynb)**, crie células de Python e Markdown. Para começar com um exemplo pronto, clique em **Exploração de exemplo** no notebook vazio ou abra a paleta com **⌘ P** e procure **Sample exploration** na interface em inglês. Cada abertura do exemplo cria uma cópia independente no Book. O [arquivo de exemplo](desktop/Energia%20solar.ipynb) já contém os resultados de uma simulação de três usinas em 30 dias.

- **Executar.** Use **Shift + Enter** para rodar e avançar ou **⌘ + Enter** para ficar na célula. **Executar tudo** percorre as células na ordem até um erro ou interrupção. Interrompa uma operação longa pelo quadrado. Reinicie o kernel para apagar as variáveis. Para sair durante o processamento, primeiro interrompa a execução.
- **Editar.** Em **Explorar**, clique no texto Markdown e clique novamente para editar. Use **Esc** para voltar à leitura. Arraste pela alça na barra da célula ou pela imagem de uma célula de imagem para mudar a ordem. Arrastar sobre o texto continua selecionando trechos para copiar ou grifar. A barra superior insere células abaixo da selecionada. As ações ao passar o mouse permitem mover, converter, duplicar e remover. Limpe os resultados antes de converter uma célula de código para Markdown. Os resultados salvos continuam disponíveis sem iniciar o Python.
- **Grifar trechos.** Em **Ler** ou **Explorar**, clique em **Grifar** ao lado de **Laser** e arraste sobre o texto de uma célula de Markdown renderizada, saída de texto ou tabela. Pressione **Esc** para sair. Você também pode selecionar o texto primeiro e clicar em **Grifar trecho**. Para apagar, clique no trecho e escolha **Remover grifo**. O Solaris grava os grifos nos metadados da célula no próprio `.ipynb`. Eles acompanham a cópia do arquivo e aparecem ao abri-la no Solaris. Limpar ou executar novamente a célula remove os grifos das saídas anteriores.
- **Cor e opacidade.** Clique na seta de **Grifar** para escolher uma das seis cores, usar o seletor ou digitar um código hexadecimal. Ajuste a opacidade de 5% a 100% e clique em **Aplicar**. O Solaris lembra a escolha neste Mac por notebook. **Restaurar padrão** recupera o amarelo a 85%. Para alterar só um grifo, clique no trecho e depois na bolinha colorida do menu. Cada grifo leva a própria cor e opacidade no arquivo.
- **Laser para apresentar.** Clique em **Laser** ou pressione **L** fora do editor. Mova o ponteiro para apontar e arraste para desenhar um traço vermelho temporário. Você pode rolar a página e ajustar o zoom durante a apresentação. Pressione **L** novamente ou **Esc** para desligar o laser sem sair da apresentação. O traço desaparece em menos de um segundo. Riscos, círculos e quadrados nunca viram anotações nem acionam a lupa.
- **Largura do notebook.** Na barra superior, escolha **Centralizado**, **Amplo** ou **Largura total**. A largura se aplica ao código, ao Markdown e aos resultados, independentemente do zoom. A escolha fica salva no Mac para cada notebook, sem modificar o arquivo.
- **Ambiente automático.** Com Python 3.11 ou superior no Mac, clique em **Executar tudo** (**Run all**). Na primeira execução, confira a pasta e os pacotes sugeridos. O Solaris procura um ambiente compatível, cria um ambiente isolado quando necessário e instala as dependências com pip. A primeira instalação requer internet. O botão **Python** mostra detalhes da sessão e permite selecionar manualmente um executável com `ipykernel` e `jupyter-client`. A escolha manual vale para o app, encerra as sessões e desativa a instalação automática até você clicar em **Usar ambiente automático**.
- **Dependências.** O Solaris lê `requirements.txt` e `[project].dependencies` do `pyproject.toml`, reconhece imports comuns de análise de dados e identifica casos como `yaml` (PyYAML) e `DataFrame.style` (Jinja2). Para outros pacotes, declare os nomes e versões no projeto. O modo automático aceita distribuições binárias, sem URLs, caminhos, opções do pip ou instalações editáveis. Os ambientes gerenciados ficam em `~/Library/Application Support/Solaris/jupyter-envs` e são reutilizados por projeto. Ambientes existentes em `.venv`, `.conda` e no diretório padrão anterior só são usados se já atenderem aos requisitos.
- **Arquivos e dados.** Por padrão, o Python inicia na pasta do notebook. Para um arquivo importado de um projeto local, o Solaris lembra a pasta de origem fora do Solaris e dá prioridade a um projeto dentro da pasta de dados. Para cópias antigas que usam `cwd()`, procura uma correspondência única de nome e código em pastas `notebooks` de projetos em `~/PycharmProjects` e `~/Projects`. Verifique a pasta de execução antes de autorizar. O kernel enxerga os módulos do projeto e de `src`. Os dados externos precisam continuar disponíveis no Mac. Use links como `[[Energia solar.ipynb]]` nas notas, copie figuras ou use **Fixar no quadro**. A exportação PDF/HTML inclui o código e os resultados disponíveis.
- **Confiança.** Abrir o arquivo não executa células nem instala pacotes. O Python roda com as permissões do usuário do Mac. Você pode memorizar a autorização para o mesmo código, ambiente e dependências ao reabrir o notebook. Revise também os módulos e dados locais. Os resultados podem conter dados privados e acompanham o arquivo ao compartilhá-lo.
- **Sessões.** Cada notebook usa um kernel independente. Alternar entre abas preserva o estado. Fechar a aba, renomear ou mover o arquivo no disco e sair do app encerram a sessão correspondente.
- **Compatibilidade.** O editor abre notebooks v4 e executa Python local. Mostra texto, erros, Markdown com tabelas, HTML filtrado e imagens PNG/JPEG. As saídas formatadas aceitam links HTTP/HTTPS e não executam scripts nem carregam recursos externos automaticamente. A execução limita as saídas por célula a 8 MiB ou 2.000 itens. Saídas importadas de tipos desconhecidos permanecem no arquivo até limpar ou executar a célula. Kernels remotos, entrada interativa por `input()` e widgets JavaScript não são suportados.

Para o teste de desenvolvimento da seleção manual, você pode preparar o ambiente de referência na raiz do repositório com acesso à internet.

```sh
ambiente="$HOME/Library/Application Support/Solaris/jupyter"
python3 -m venv "$ambiente"
"$ambiente/bin/python" -m pip install -r desktop/requirements-jupyter.txt
```

O ambiente fica fora do app e é preservado nas atualizações. O teste `npm run test:notebook` usa perfis temporários. Testa a seleção manual com esse ambiente ou `SOLARIS_PYTHON` e a instalação automática em um perfil vazio. Consulte o [plano de integração](docs/jupyter.md).

## Ferramentas de visualização

- **Laser** fica à esquerda do zoom em todos os documentos. Clique no botão ou pressione **L** para ligar e desligar em qualquer modo. O atalho também funciona depois de clicar no conteúdo de uma página HTML ou de um documento do Word. Nos editores e campos de texto, **L** e **Enter** continuam disponíveis para digitar. Arraste para apontar e use **S** para alternar o holofote. **Esc** desliga a ferramenta. O traço desaparece sem entrar no arquivo.
- **Zoom** mostra a escala do documento. Use as lupas ou **⌘ +** e **⌘ −**. Clique no percentual ou pressione **⌘ 0** para voltar a 100%. Um box pode ter escala própria.
- **Centralizado**, **Amplo** e **Largura total** controlam a coluna de leitura ou a área de visualização. **Tela cheia** oculta a navegação e preserva a largura escolhida ao sair. Use **Esc** para sair depois de fechar menus e laser.
- **HTML** usa a largura disponível em **Largura total** e em **Tela cheia**, reduzindo as margens de páginas centralizadas. Em **Dividido**, arraste a divisória entre o código e a prévia ou dê dois cliques para voltar a 50/50. O Solaris guarda a proporção por arquivo neste Mac. Páginas anotadas mantêm a disposição do conteúdo sob os traços. Para ampliar só o vídeo, use o controle de tela cheia do player. **Esc** volta ao HTML e outro **Esc** sai da tela cheia do documento.
- **Formato** na nota Markdown reúne alinhamento, fonte e entrelinha. Essas escolhas ficam no perfil local.
- **CSV, JSON e TXT** têm prévia somente para leitura em UTF-8. O limite é 256 KiB. A tabela exibe até 200 linhas e 32 colunas, com até 2.048 caracteres por campo. O JSON conserva a representação original. Para acessar o arquivo inteiro, use o botão do Finder.

Veja os [testes, limites e resultados da barra](docs/ferramentas.md).

## Catálogos de vídeos locais

Com o catálogo aberto no Solaris e **Permitir JS local** ativo, adicione uma pasta com um ou mais MP4 dentro de `movies`. A lista se atualiza durante a reprodução. Para incluir legendas, use um arquivo `.srt` com o mesmo nome do MP4. Se houver um vídeo e uma legenda na pasta, os nomes podem ser diferentes.

O HTML do catálogo deve ficar diretamente em `movies` e incluir `<meta name="solaris-video-catalog" content="1">`. A prévia recebe mensagens de `solaris://app` com `type: "solaris:video-catalog"` e `items` em ordem numérica de caminho. Cada item contém `src` relativo e codificado, `title`, `stamp` para detectar substituições e, quando disponível, `cc` em WebVTT (SRT UTF-8 de até 2 MiB). O player combina a lista com seus dados editoriais. O Solaris não regrava o HTML ao atualizar a lista. Fora do Solaris, o navegador só dispõe dos dados salvos no documento.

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

Para atualizar o Mac, teste o pacote em perfil temporário, encerre o teste e execute `npm run install:mac` após confirmar o push. Se o Solaris já inclui o compilador LaTeX, gere o pacote com `SOLARIS_TECTONIC="$HOME/Applications/Solaris.app/Contents/Resources/tectonic" npm run package:mac`.

O instalador fecha o Solaris normalmente e verifica a nova instalação em `~/Applications/Solaris.app`. Depois de testar a abertura em perfil temporário e reabrir o app, apaga o pacote gerado e a versão anterior. Se a nova versão falhar na validação, o instalador tenta restaurar a anterior. Uma troca interrompida pode deixar a cópia em `~/Applications/.solaris-install.noindex/previous`. Nesse caso, recupere a instalação antes de repetir a troca.

## Verificar

```sh
npm test
npm run test:app
npm run test:review
```

A segunda suíte abre o aplicativo em um perfil temporário. Ela testa o percurso entre a interface e os arquivos, incluindo desenho, Mermaid, importação e fechamento com edições pendentes. Para validar um pacote pronto, defina `SOLARIS_BINARY` como o caminho absoluto do executável dentro de `Solaris.app/Contents/MacOS` e rode `node tests/desktop.mjs`.

A suíte `test:review` cobre a revisão 0.3.0 em perfis temporários e usa os comandos `pdftotext` e `pdftoppm` do Poppler. Para repetir as medições no pacote arm64, rode `npm run package:mac` e `bash design-plans/validacao/verificar.sh`. O teste manualmente acionado `node tests/native-trash.mjs` cria uma nota descartável e a envia para a Lixeira real do Mac. As demais verificações da Lixeira usam simulações.

## Sincronização e backup

**Histórico local.** Antes de gravar uma nota Markdown ou um quadro `.sboard`, o Solaris guarda a versão anterior em `versions` dentro da pasta de dados do aplicativo neste Mac. O histórico mantém conteúdo em texto local, inclusive de arquivos que venham a ser apagados. Abra **Histórico local** no rodapé para comparar versões e restaurar como cópia com nome novo, sem substituir o arquivo aberto. A retenção padrão é de 30 dias e 100 MB para todos os Books, ajustável no painel. O aplicativo remove as versões mais antigas ao aplicar os limites. Se uma versão exceder a cota individualmente, o Solaris avisa que salvou sem arquivar aquela versão. Renomear a pasta de dados muda sua identificação. Mantenha um backup independente para falhas do disco, exclusões, alterações externas e arquivos fora do histórico.


Se sua pasta anterior já fica no iCloud Drive, mantenha os arquivos baixados no Mac para uso offline. Uma cópia versionada independente permite restaurar uma nota após uma exclusão propagada pelo sincronizador. O Time Machine atende a esse caso com um disco externo. [iCloud Drive](https://support.apple.com/en-us/108922) · [Time Machine](https://support.apple.com/en-us/104984)

Para uma futura versão com backup integrado, uma opção é enviar conteúdo cifrado para um bucket privado do Cloudflare R2, deduplicar por hash e guardar um manifesto por versão dos arquivos. A restauração deve poder recriar uma versão em outra pasta. Contas, envio, retenção e restauração na nuvem são propostas de evolução. [Franquia do R2](https://developers.cloudflare.com/r2/pricing/)

## Compilação LaTeX no macOS

O Solaris compila o documento com Tectonic em uma pasta temporária isolada. Para usar BibTeX, coloque `references.bib` (até 4 MB) na mesma pasta do `.tex` e use `\bibliography{references}`. A prévia no editor e nos quadros acompanha alterações na bibliografia. Sem esse arquivo, o Solaris compila apenas o código LaTeX, inclusive referências incorporadas. Imagens locais, capítulos separados e outros nomes de bibliografia ainda não são suportados.

O primeiro uso e pacotes novos podem exigir internet. O código e a bibliografia ficam no Mac.

Para desenvolvimento, instale o Tectonic pelo Homebrew ou defina `SOLARIS_TECTONIC` com o caminho absoluto do executável nativo. Execute `npm run test:latex` para validar o fluxo em um perfil temporário. Para incluir o motor no aplicativo, use `SOLARIS_TECTONIC=/caminho/do/binario/tectonic npm run package:mac` com um binário autônomo da arquitetura do Mac. Sem essa variável, o aplicativo procura a instalação do Homebrew.
