# Plano de desempenho do Solaris

**16 de dezembro de 2026 · Referência 0.4.42 · Commit `86472b1` · Estado proposto**

O objetivo é poder sair de um notebook pesado, criar uma nota e começar a escrever sem esperar pelo processamento do arquivo anterior. O Solaris deve continuar responsivo ao alternar entre notas, PDFs, quadros, desenhos e notebooks, mesmo com muitas abas abertas.

A prioridade é corrigir a troca de documentos e reduzir o trabalho necessário para exibir um notebook. No teste com notas pequenas, passar de duas para vinte abas manteve a troca em cerca de 20 ms. Já a saída de um notebook para uma nota curta chegou a bloquear a interface. O tipo de documento e o trabalho feito durante a transição merecem atenção antes de qualquer limite de abas.

Este documento reúne o diagnóstico, a sequência de implementação e os critérios de entrega. As otimizações continuam pendentes. Os protótipos foram temporários.

## Índice

1. [Diagnóstico e resultados dos experimentos](#diagnostico)
2. [Ordem de prioridade](#prioridades)
3. [Como medir e decidir se houve melhora](#medicao)
4. [Fase 1 · Eliminar travamentos](#fase-1)
5. [Fase 2 · Agilizar a navegação e a edição](#fase-2)
6. [Fase 3 · Acelerar a abertura e sustentar o crescimento](#fase-3)
7. [Validação, publicação e recuperação](#entrega)

<a id="diagnostico"></a>

## 1. Diagnóstico e resultados dos experimentos

### O que foi observado

A investigação usou um Mac com Apple M4 Pro e 48 GB de memória, o aplicativo instalado, perfis temporários, documentos sintéticos e cópias locais de notebooks sem executar o código das células. A versão avaliada usa uma janela principal com abas e pode exibir um quadro lateral. Abertura simultânea de várias janelas nativas independentes ficou fora da medição.

| Operação | Referência observada | Interpretação |
|---|---:|---|
| Criar nota Markdown até o editor receber foco | 28 ms | Mediana de 5 criações a partir do comando do menu |
| Alternar entre notas curtas com 2 e 20 abas | 20 e 18 ms | 8 trocas em cada cenário. A diferença de 2 ms é pequena demais para concluir que mais abas aceleram a troca |
| Abrir uma nota de aproximadamente 40 KB | 53 ms | Mediana de 3 aberturas |
| Voltar da nota longa para uma curta | 119 ms | O conteúdo antigo chegou a aparecer na nova visualização |
| Abrir PDF sintético de 90 páginas | 114 ms | Primeira página desenhada na primeira abertura |
| Reabrir o mesmo PDF | 31–32 ms | Duas reaberturas com cache |
| Abrir notebook com 45 células | 537 ms | Uma abertura no pacote instalado |
| Voltar desse notebook para nota curta | 1.008 ms | A visualização Markdown recebeu conteúdo do notebook |
| Abrir notebook com 97 células | 5.265 ms | Uma abertura no pacote instalado |
| Voltar do notebook de 97 células para nota curta | Sem conclusão | O limite global do ensaio encerrou a execução. Não há duração final para essa troca |
| Última entrada de texto até arquivo atualizado no disco | 462 ms | Mediana arredondada de 4 edições. Inclui a espera programada de 450 ms |
| Gravar uma nota curta já em edição | 0,92 ms | Mediana de 15 chamadas diretas à camada de arquivos após inicializar o histórico |
| Ler e gravar notebook de cerca de 2,2 MB | 2,62 e 18,87 ms | Medianas de chamadas diretas. Excluem interface e montagem dos editores |
| Listar cerca de 5 mil arquivos | 9,8 ms | Cofre sintético em disco local |
| Criar o índice e depois atualizar um arquivo | 438 e 11,85 ms | Uma indexação inicial e mediana de 10 atualizações com um arquivo marcado como alterado |

Durante a investigação, o processo da interface chegou a ocupar aproximadamente um núcleo inteiro. Uma amostra do macOS indicou 1,1 GB de memória física atribuída ao processo e pico de 1,6 GB. A amostra isolada não permite diagnosticar vazamento nem identificar com certeza a operação que estava em andamento.

### O que os protótipos indicam

| Experimento local | Referência | Variante | O que falta comprovar |
|---|---:|---:|---|
| Vincular o texto adiado à sessão do arquivo na saída do notebook menor | 1.017 ms | 137 ms | Repetir com outros tipos de arquivo, trocas rápidas e edições pendentes |
| Mostrar código inativo como texto, mantendo as 97 células e as tabelas | 14.805 ms | 620 ms | Validar ativação, seleção, histórico, acessibilidade e custo do primeiro clique |
| Montar inicialmente só as seis primeiras células do mesmo notebook | 14.805 ms | 91 ms | Implementar o restante da rolagem, saltos e restauração. O ensaio deixou as outras células de fora |

Na primeira comparação, houve quatro trocas por variante. Na segunda e na terceira, a referência teve três aberturas e cada variante teve quatro. O notebook maior continha 56 células de código, 93 saídas, 12 gráficos e 10.401 células de tabelas HTML. O perfil de CPU concentrou grande parte das amostras na criação e atualização dos editores CodeMirror, inclusive na leitura da seleção.

**Como interpretar os números.** Os 5,3 segundos do pacote instalado e os 14,8 segundos da referência local vieram de ensaios diferentes. Comparar variantes apenas no mesmo ambiente. Os ganhos das duas últimas linhas se sobrepõem e não podem ser somados. As amostras servem para priorizar o trabalho. Cada entrega precisa de uma nova medição no pacote assinado.

<a id="prioridades"></a>

## 2. Ordem de prioridade

P0 identifica bloqueios de uso, P1 cobre as ações frequentes, P2 melhora a escala e a consistência e P3 fica reservado para uma decisão futura. Impacto e esforço são estimativas relativas, sujeitas ao resultado de cada etapa.

| Ordem | Iniciativa | Fase | Prioridade | Impacto esperado | Esforço |
|---:|---|---|---|---|---|
| 1 | Impedir que a nova aba processe o conteúdo anterior | 1 | P0 | Muito alto | Baixo |
| 2 | Ativar o editor de código sob demanda | 1 | P0 | Muito alto | Médio |
| 3 | Montar porções visíveis de notebooks e documentos longos | 1 | P0 | Muito alto | Alto |
| 4 | Reduzir renderizações repetidas durante a edição | 1 | P1 | Alto | Médio |
| 5 | Restaurar abas recentes sem reconstruir tudo | 2 | P1 | Alto | Médio |
| 6 | Executar processamento pesado fora da interface | 2 | P1 | Alto | Alto |
| 7 | Reduzir o custo da digitação e do salvamento | 2 | P1 | Alto | Médio |
| 8 | Controlar memória e recursos inativos | 2 | P1 | Alto | Médio |
| 9 | Permitir interação mais cedo na inicialização | 3 | P2 | Alto | Médio |
| 10 | Criar arquivos e atualizar a árvore por alteração | 2 | P2 | Médio | Baixo |
| 11 | Reaproveitar o índice de pesquisa entre sessões | 3 | P2 | Médio | Médio |
| 12 | Suavizar PDFs, desenhos e quadros pesados | 3 | P2 | Médio | Médio |
| 13 | Ajustar gestos, rolagem e animações | 3 | P2 | Médio | Baixo |
| 14 | Reavaliar a plataforma apenas se persistir um limite comprovado | Após 3 | P3 | Incerto | Muito alto |

A ordem representa o retorno esperado. A criação incremental entra na fase 2 porque compartilha a atualização de estado usada pelo salvamento. A medição começa antes da primeira mudança e acompanha as três fases.

<a id="medicao"></a>

## 3. Como medir e decidir se houve melhora

### Preparação antes da fase 1

- [ ] Adaptar o [roteiro de desempenho](../design-plans/validacao/desempenho.mjs) à interface atual. Ele consulta `.new-note`. Usar o controle de criação habilitado e confirmar que o documento esperado já aceita interação, como em [app-fixture.mjs](../tests/app-fixture.mjs).
- [ ] Gravar cada ensaio em uma pasta exclusiva por versão e execução. O roteiro atual usa um caminho fixo. Guardar tempos brutos, erros e resumo sem incluir conteúdo, títulos ou caminhos pessoais.
- [ ] Criar conjuntos sintéticos reproduzíveis com 50, 1.000 e 5.000 notas, um Markdown de 40 KB, um PDF de 90 páginas, um quadro com 100 blocos e notebooks de 45 e 97 células com saídas de tamanhos comparáveis aos do diagnóstico.
- [ ] Preparar dois cenários de navegação. No primeiro, alternar notas com 2 e 20 abas. No segundo, abrir 30 abas com 12 notas, 6 PDFs, 5 notebooks, 4 quadros e 3 desenhos. Repetir com quadro lateral e após retornar do Finder.
- [ ] Medir separadamente um perfil novo, uma reabertura com a sessão restaurada e uma visita com cache aquecido. Registrar versão, commit, pacote, hardware, macOS, taxa de atualização, carga concorrente e tamanhos dos documentos.
- [ ] Executar 3 aquecimentos fora do cálculo e pelo menos 30 repetições por cenário frequente. Para inicialização, usar 10 lançamentos independentes por condição e informar mediana e máximo. Alternar a ordem de referência e candidato para reduzir o efeito de aquecimento.
- [ ] Registrar mediana, p95, máximo, quantidade de tentativas e falhas nas interações. P95 é o tempo dentro do qual terminam 95% das tentativas. Uma operação interrompida entra como falha, nunca como uma medição descartada em silêncio.

### Metas de produto propostas

Os limites abaixo orientam os testes no Mac de referência. Até obter uma série comparável, tratá-los como metas de engenharia. Para as interações, perseguir a mediana indicada e um p95 de até duas vezes a meta. Não aceitar conteúdo incorreto, entrada perdida ou bloqueio persistente, mesmo que a média melhore.

| Ação | Meta | Quando parar o cronômetro |
|---|---:|---|
| Criar nota | < 50 ms | O cursor está no editor correto e a primeira tecla é aceita |
| Trocar notas curtas | < 30 ms | O título e o conteúdo corretos aparecem juntos |
| Voltar a documento pesado recente | < 100 ms | A posição anterior aparece e o documento responde ao primeiro gesto |
| Abrir Markdown de 40 KB | < 100 ms | O trecho inicial está formatado e legível |
| Abrir notebook grande | < 200 ms | As células da tela inicial estão legíveis e aceitam interação |
| Abrir PDF de 90 páginas | < 150 ms | A primeira página visível tem pixels renderizados na escala correta |
| Digitar | Até 1 quadro, cerca de 16,7 ms a 60 Hz | A alteração aparece na tela. Medir também atraso de entrada e trabalho da interface |
| Rolar | 60 quadros/s em tela de 60 Hz | Percurso contínuo com registro de quadros longos e saltos de posição |
| Permanecer ocioso | < 2% de um núcleo em média | Janela de 60 s após estabilização, sem execução, animação ou indexação pendente |
| Alternar com 30 abas mistas | Até 20% de aumento do p95 | Comparar a mesma troca com poucas abas e com as 30, isolando cada formato |

Para cada ação, iniciar a medição no comando do usuário. Registrar separadamente o primeiro conteúdo útil e o fim do trabalho em segundo plano. Confirmar o estado no quadro seguinte e executar um gesto real de validação. Não contar uma tela em branco, um título sozinho ou um indicador de carregamento como documento pronto. Para digitação, não usar a duração de duas chamadas de `requestAnimationFrame` como se fosse a duração de um único quadro.

<a id="fase-1"></a>

## 4. Fase 1 · Eliminar travamentos

**Resultado para quem usa o Solaris.** Sair de um notebook pesado deve abrir a nota escolhida sem exibir JSON, congelar a interface ou perder a primeira tecla. O leitor já deve poder interagir com as primeiras células enquanto o restante é preparado.

**Sequência.** Medir o cenário original, corrigir a identidade do documento, ativar editores sob demanda e só então introduzir a montagem por região visível. Medir o ganho de cada mudança separadamente para evitar complexidade desnecessária.

### 1.1. Isolar o conteúdo de cada aba

**Onde trabalhar.** [App e navegação](../src/main.jsx), [sessão de escrita](../src/document.js) e [prévia Markdown](../src/Preview.jsx).

- [ ] Associar o texto adiado ao cofre e à instância atual do documento, usando a identidade criada em `load`. Aceitar texto adiado apenas enquanto a mesma sessão continua ativa.
- [ ] Na troca de arquivo, apresentar o conteúdo de destino imediatamente ou um estado de carregamento identificado. Impedir que prévia, sumário, contagem de palavras, busca e etiquetas recebam o corpo anterior.
- [ ] Numerar pedidos de leitura. Ignorar respostas atrasadas de outro cofre, revisão ou pedido de navegação. Uma gravação já iniciada continua vinculada à origem.
- [ ] Cobrir cliques rápidos em A → B → C, voltar pelo histórico, fechar a aba atual, renomear, retornar do Finder e trocar de cofre enquanto uma leitura termina.

**Como aceitar.** Observar o conteúdo durante toda a transição. A nota de destino nunca deve receber o JSON do notebook, nem por um quadro. Repetir a saída dos notebooks de 45 e 97 células para uma nota curta, inclusive com edição pendente. A última navegação válida deve prevalecer e os arquivos devem reabrir intactos.

### 1.2. Criar o CodeMirror sob demanda

**Onde trabalhar.** [Notebook](../src/Notebook.jsx), [editor Python](../src/PythonEditor.jsx) e [saídas](../src/NotebookOutput.jsx).

- [ ] Exibir código inativo com texto leve, preservando fonte, quebras, recuo, altura e destaque de sintaxe. Evitar criar um editor completo dentro de um elemento oculto.
- [ ] Ativar o editor no primeiro clique ou foco por teclado. Restaurar a posição exata do ponteiro, a seleção e o deslocamento sem exigir um segundo clique.
- [ ] Guardar o estado de edição por ID de célula, incluindo desfazer e refazer. Preservar a composição de texto, a célula ativa e a navegação com Tab, Shift+Enter e Cmd+Enter.
- [ ] Liberar instâncias inativas após transferir o estado necessário. Desativar a edição em modo de leitura e durante operações que já exigem bloqueio. Manter o destaque de código independente da execução Python.

**Como aceitar.** Contar instâncias de editor no notebook de 97 células. Em leitura com todo o código recolhido, esperar zero editores ativos. Em edição, o total deve acompanhar as células em uso. Digitar logo após o clique, mudar de célula, reordenar, retornar e desfazer. Conferir que a primeira tecla, o texto e a seleção permanecem corretos.

### 1.3. Montar células e blocos conforme a rolagem

**Onde trabalhar.** [Notebook](../src/Notebook.jsx), [grifos](../src/NotebookHighlights.jsx), [passagens](../src/notebookPassages.mjs), [apresentação](../src/NotebookStage.jsx) e [Markdown](../src/Preview.jsx). Usar [árvore de arquivos](../src/FileTree.jsx) e [quadros](../src/Board.jsx) como referências de renderização parcial.

- [ ] Manter o modelo completo em memória. Montar a região visível com margem de aproximadamente uma tela acima e abaixo, ajustada após medir o custo de rolagem.
- [ ] Estimar alturas, medir o tamanho real e corrigir as posições mantendo a primeira célula visível como âncora. Recalcular após zoom, mudança de largura, expansão de código e carregamento de imagens.
- [ ] Manter montadas as células com foco, seleção em andamento ou interação ativa. Nas saídas grandes, adiar imagens e tabelas distantes. Preservar a sanitização de HTML e a cópia de conteúdo.
- [ ] Fazer a busca localizar a célula no modelo, montar o destino e depois mover o foco. Aplicar a mesma regra ao índice, aos roteiros e à restauração da sessão.
- [ ] Adaptar os grifos para tolerar células sem elemento na tela. Recriar os intervalos ao remontar, liberar referências antigas e preservar as marcações portáteis no arquivo `.ipynb`.
- [ ] Estender a técnica a Markdown longo somente se o perfil mostrar necessidade. Separar blocos pela estrutura do documento, respeitando tabelas, listas, código, links e numeração de linhas.

**Como aceitar.** Abrir o começo, saltar diretamente para a última célula, rolar de volta e repetir após mudar zoom e largura. Verificar ausência de espaços vazios persistentes, saltos, texto duplicado ou grifos deslocados. Conferir que a pesquisa alcança conteúdo fora da tela e que a exportação inclui o documento inteiro.

### 1.4. Reduzir atualizações repetidas e investigar CPU em repouso

**Onde trabalhar.** [Componente principal](../src/main.jsx), [prévia](../src/Preview.jsx), [notebook](../src/Notebook.jsx) e [camada do laser](../src/LaserOverlay.jsx).

- [ ] Registrar perfis de abertura, rolagem, digitação e repouso. Separar processamento JavaScript, atualização de layout, pintura e coleta de memória. Identificar os componentes que renderizam a cada tecla.
- [ ] Isolar o estado local de cada célula e estabilizar propriedades de componentes com custo comprovado. Evitar recriar a lista de abas, os gráficos e as prévias de células intactas.
- [ ] Reaproveitar o resultado de processamento Markdown por revisão. Atualizar sumário e etiquetas quando forem necessários. Evitar varrer todos os arquivos para identificar o tipo de cada aba em toda edição.
- [ ] Conferir observadores, eventos, temporizadores, animações e tarefas canceladas ao ocultar ou desmontar componentes. Capturar o perfil durante uma nova ocorrência de CPU elevada, sem atribuir a causa ao CodeMirror por associação.

**Como aceitar.** Digitar 100 caracteres com a barra lateral aberta e fechada e comparar as renderizações das células vizinhas. Repetir com grifos, gráficos, modo dividido e um quadro lateral. Após fechar os documentos pesados, medir 60 segundos de repouso e registrar qualquer consumo persistente.

### Condições para encerrar a fase 1

- [ ] As trocas entre notebook e nota terminam sem bloqueio e sem conteúdo cruzado, com ou sem alterações pendentes.
- [ ] O notebook grande permite leitura inicial e edição, rolagem até o fim e navegação por teclado. O ensaio cobre todas as células.
- [ ] Grifos, seleções, desfazer, saídas, gráficos e roteiros permanecem íntegros após reabrir o arquivo em outro perfil.
- [ ] O relatório compara as metas de abertura, troca, digitação e repouso com o pacote anterior. Toda meta ainda fora do limite tem diagnóstico e ação registrados.

<a id="fase-2"></a>

## 5. Fase 2 · Agilizar a navegação e a edição

**Resultado para quem usa o Solaris.** Retornar a uma aba deve recuperar o ponto de leitura. Criar um arquivo e começar a trabalhar deve ser possível enquanto tarefas independentes terminam. Salvar deve permanecer confiável mesmo ao trocar de aba rapidamente.

**Dependência.** Usar a identidade de sessão definida na fase 1 para a memória, as tarefas em segundo plano e a fila de escrita. Implementar a política de descarte junto com os novos caches.

### 2.1. Preservar o estado das abas recentes

**Onde trabalhar.** [Navegação](../src/main.jsx), [cache de leitura](../src/renderCache.js), [estado visual](../src/viewState.js) e [cache de PDF](../src/pdfCache.js).

O cache atual guarda até 40 documentos e permite reutilização direta por oito segundos. Uma leitura em memória ainda pode exigir a reconstrução do editor e da prévia.

| Estado | Recursos mantidos | Quando mudar de estado |
|---|---|---|
| Ativo | Modelo atual, interação, foco e região visível | Ao trocar de documento, guardar posição e proteger edições pendentes |
| Recente | Estrutura processada, revisão, seleção, posição e recursos úteis | Reutilizar se a revisão for válida. Descartar itens caros por pressão de memória |
| Suspenso | Referência ao arquivo e estado mínimo para retomar | Reler e restaurar ao retornar. Proteger qualquer conteúdo ainda sem gravação |

- [ ] Usar cofre, caminho canônico e revisão para identificar o conteúdo. Considerar tema, largura e escala nos itens cujo resultado visual dependa deles.
- [ ] Restaurar a célula, o bloco ou a página antes de ajustar a posição fina. Evitar manter um editor completo oculto por aba.
- [ ] Invalidar apenas os recursos afetados por edição, renomeação, mudança externa ou exclusão. Em caso de evento ambíguo, conferir o estado no disco antes de confiar no cache.
- [ ] Ao retornar do Finder, verificar alterações sem apagar indiscriminadamente todos os documentos recentes. Preservar a atualização manual completa como recuperação.

**Como aceitar.** Alternar entre 30 abas mistas, repetir após mais de oito segundos e modificar um arquivo externamente. A revisão correta e a posição anterior devem reaparecer sem sobrescrever edições locais. Testar nomes iguais em cofres distintos.

### 2.2. Mover trabalho pesado para tarefas independentes

**Onde trabalhar.** [Índice](../desktop/search-index.cjs), [processo principal](../desktop/main.cjs), [parser Markdown](../desktop/markdown.mjs) e [exportação](../src/exporter.js).

- [ ] Localizar tarefas que ocupam a interface por mais de 50 ms. Começar pela mais frequente que possa operar apenas sobre dados, como análise de texto, indexação ou preparação de JSON.
- [ ] Usar Web Workers para cálculos do navegador e avaliar `worker_threads` para trabalho intensivo no processo principal. Manter acesso a arquivos e autorização no processo responsável pelo cofre.
- [ ] Limitar a concorrência. Priorizar o documento ativo, depois o próximo trecho visível e por último indexação, pré-carregamento e exportações adiáveis.
- [ ] Associar cada tarefa à revisão e ao pedido de origem. Cancelar trabalho obsoleto e ignorar respostas atrasadas. Proteger gravações confirmadas e operações iniciadas explicitamente pelo usuário.
- [ ] Medir o custo de transferir dados. Evitar copiar repetidamente megabytes de saídas, imagens e JSON entre processos.

**Como aceitar.** Iniciar uma indexação grande, abrir um notebook, digitar e mudar de arquivo rapidamente. Nenhum resultado antigo deve alterar o documento atual. Comparar duração das tarefas longas, latência de entrada, tempo total e memória com a execução anterior.

### 2.3. Salvar sem serializar o documento inteiro a cada tecla

**Onde trabalhar.** [Sessão do documento](../src/document.js), [notebook](../src/Notebook.jsx), [quadro](../src/Board.jsx), [cofre](../desktop/vault.cjs), [histórico](../desktop/history.cjs) e [anotações de PDF](../src/pdfAutosave.js).

- [ ] Manter o modelo editável e um contador de revisão em memória. Adiar a transformação em JSON até a gravação ou até uma operação que precise de uma cópia completa, como exportar ou comparar versões.
- [ ] Agrupar mudanças próximas da mesma sessão. Gerar uma cópia consistente para gravação. Se ocorrer nova edição durante a escrita, manter a revisão mais nova pendente até sua própria confirmação.
- [ ] Testar as janelas abaixo. Adicionar um limite máximo de espera durante digitação contínua. Medir primeiro se uma espera menor melhora a experiência sem gerar histórico excessivo.
- [ ] Manter o estado de salvamento fiel ao disco. Uma gravação antiga concluída não pode marcar uma revisão mais recente como salva.
- [ ] Preservar gravação temporária e substituição atômica, conferência da revisão externa, histórico, cópia de conflito e avisos de falta de espaço. Serializar alterações no mesmo destino e proteger operações de mover ou renomear.

| Situação | Comportamento a experimentar |
|---|---|
| Nota curta | 150–250 ms depois da última edição |
| Documento médio | 250–400 ms |
| Notebook ou quadro pesado | 500–800 ms, com preparação fora da interação |
| Digitação contínua | Avaliar gravação intermediária a cada 2 s, sem acumular filas |
| Cmd+S | Iniciar imediatamente e confirmar a revisão atual |
| Troca de aba ou cofre | Priorizar a persistência da origem, incluindo o quadro lateral e anotações |
| Fechamento | Aguardar confirmação. Se houver erro, preservar o documento editável e informar a falha |

**Como aceitar.** Simular gravação lenta, edição durante a gravação, alteração pelo Finder, falha de escrita e encerramento logo após a última tecla. Reabrir o arquivo e comparar o conteúdo integral. Validar histórico, conflitos, metadados, anexos, grifos, saídas e revisões. Medir o tempo de Cmd+S separadamente da espera automática.

### 2.4. Controlar o consumo de memória

**Onde trabalhar.** [Recursos renderizados](../src/renderCache.js), [PDFs](../src/pdfCache.js), [sessões Python](../desktop/jupyter.cjs) e [preferências](../src/viewState.js).

Os limites iniciais são 40 documentos, 80 diagramas Mermaid, 60 prévias de desenhos, 6 PDFs e 48 MiB de imagens de páginas. Um limite por quantidade sozinho não distingue uma nota curta de um notebook com várias imagens.

- [ ] Estimar o consumo por classe de recurso. Registrar ocupação, reaproveitamento, descarte e tempo de reconstrução. Medir separadamente memória do processo principal, interface, GPU e kernels.
- [ ] Definir limites em bytes com base nas medições. Remover primeiro recursos grandes, antigos e baratos de reconstruir. Liberar telas de desenho, imagens, URLs temporárias e documentos PDF ao descartá-los.
- [ ] Proteger rascunhos, histórico de edição necessário, anotações autorais e o documento ativo. Não encerrar silenciosamente um kernel com variáveis em memória ao suspender a visualização.
- [ ] Repetir 10 ciclos de abrir, percorrer e fechar as mesmas 30 abas. Após estabilizar, comparar memória retida e quantidade de editores, observadores e tarefas vivas.

**Como aceitar.** O consumo deve se estabilizar após o aquecimento. Se continuar crescendo, comparar perfis de memória e localizar objetos retidos antes de concluir que há vazamento. Voltar a cada tipo de documento após uma expulsão de cache e confirmar que o conteúdo está íntegro.

### 2.5. Criar arquivos e atualizar a árvore incrementalmente

**Onde trabalhar.** [Criação na interface](../src/main.jsx), [comunicação com o cofre](../desktop/main.cjs), [criação no disco](../desktop/vault.cjs), [ordenação](../src/folderOrder.mjs) e [índice](../desktop/search-index.cjs).

- [ ] Fazer a criação devolver nome efetivo, tipo, conteúdo inicial e revisão na mesma resposta, mantendo criação exclusiva e nomes únicos.
- [ ] Inserir a entrada na pasta correta e abrir o editor diretamente. Evitar listar todo o cofre e reler o novo arquivo antes de permitir a primeira tecla.
- [ ] Atualizar o índice só para os itens alterados. Conciliar o evento do observador de arquivos com a criação local para não duplicar entradas.
- [ ] Reconstruir a lista completa se houver eventos perdidos, mudanças ambíguas ou atualização manual. Em erro de criação, manter o documento anterior e apresentar a causa.

**Como aceitar.** Criar várias notas com o mesmo nome sugerido em pastas diferentes. Testar menu, atalho, pasta recolhida, filtro ativo, arquivo recém-criado no Finder e falta de permissão. Conferir o foco, o conteúdo da primeira tecla, a ordenação, a busca e a ausência de duplicatas nos três tamanhos de cofre.

### Condições para encerrar a fase 2

- [ ] As 30 abas mistas retomam a posição e respeitam as alterações externas, inclusive após descarte do cache.
- [ ] Nenhuma edição é perdida nas trocas rápidas, nos conflitos ou nos testes de falha de escrita.
- [ ] A criação dispensa uma varredura completa no caminho normal e o editor recebe foco dentro da meta.
- [ ] O consumo de memória, as tarefas longas e a latência de digitação foram medidos com e sem trabalho em segundo plano.

<a id="fase-3"></a>

## 6. Fase 3 · Acelerar a abertura e sustentar o crescimento

**Resultado para quem usa o Solaris.** Ao iniciar, a pessoa volta ao documento em que estava e pode trabalhar enquanto os demais recursos se preparam. Pesquisar, rolar e manipular arquivos grandes deve continuar fluido em um cofre com milhares de itens.

**Dependências.** Reutilizar os controles de revisão, cancelamento e memória da fase 2. Medir o ganho da abertura progressiva antes de adicionar armazenamento persistente para a pesquisa.

### 3.1. Priorizar o documento ativo ao iniciar

**Onde trabalhar.** [Abertura da janela](../desktop/main.cjs), [restauração do cofre](../src/main.jsx) e [sessão](../src/viewState.js).

- [ ] Medir separadamente abertura do processo, janela visível, primeiro conteúdo, primeira interação aceita e conclusão do índice. Comparar sessão vazia, nota curta e notebook grande com 30 abas restauradas.
- [ ] Ler a sessão e validar o caminho ativo dentro do cofre antes de abrir o arquivo. Restaurar as demais abas como referências leves e conciliar a árvore completa em segundo plano.
- [ ] Se o documento tiver sido removido ou movido, escolher um destino válido e comunicar o ocorrido. Respeitar a preferência de não restaurar sessões.
- [ ] Carregar módulos de PDF, desenho, LaTeX e notebook quando o documento exigir. Comparar o pré-carregamento atual de PDF em período ocioso com uma política baseada nas abas recentes.
- [ ] Adiar tarefas secundárias quando houver interação. Restaurar abas nunca deve executar células Python, reativar conteúdo remoto ou instalar dependências automaticamente.

**Como aceitar.** O arquivo correto aceita a primeira tecla ou gesto antes de terminar a indexação de um cofre grande. Como meta inicial, reduzir a mediana até a primeira interação em 20% no cenário de 5.000 notas sem piorar a sessão pequena. Se o tempo principal estiver no lançamento do processo, registrar esse custo separadamente e revisar a meta.

### 3.2. Reaproveitar o índice de pesquisa

**Onde trabalhar.** [Pesquisa e backlinks](../desktop/search-index.cjs), [cofre](../desktop/vault.cjs) e [referências Markdown](../desktop/markdown.mjs).

- [ ] Medir se reconstruir o índice ainda atrasa a busca ou a abertura após as fases anteriores. Implementar persistência apenas se o benefício justificar manter uma cópia local dos dados pesquisáveis.
- [ ] Armazenar o índice fora do cofre, no perfil local, separado por cofre canônico e versão do formato. Limitar acesso ao usuário local e permitir reconstrução ou exclusão.
- [ ] Reutilizar entradas válidas e processar mudanças, exclusões e renomeações. Usar tamanho e data como sinais iniciais e conferir revisão quando houver dúvida. Recuperar eventos perdidos sem confiar indefinidamente no cache.
- [ ] Para notebooks, manter a busca nas fontes das células. Excluir imagens em Base64 e saídas do índice. Preservar links, backlinks e linhas de destino.
- [ ] Cancelar pesquisas superadas por outra consulta. Se houver resultados parciais, indicar o estado e atualizá-los quando a indexação terminar. Reconstruir um índice inválido sem alterar os documentos.

**Como aceitar.** Comparar o resultado persistido com uma reconstrução integral antes e depois de editar, mover e excluir arquivos com o Solaris fechado. Testar índice corrompido, troca de cofre e busca enquanto a indexação acontece. Registrar a economia de tempo e o espaço adicional.

### 3.3. Otimizar PDFs, desenhos e quadros com arquivos pesados

**Onde trabalhar.** [Visualizador PDF](../src/PdfAnnotator.jsx), [busca em PDF](../src/PdfFind.jsx), [cache](../src/pdfCache.js), [quadros](../src/Board.jsx) e [desenhos](../src/Drawing.jsx).

- [ ] **PDF.** Priorizar a página visível e vizinhas, cancelar renderizações de zoom superadas e reutilizar imagens somente na revisão, escala e densidade corretas. Preservar as anotações ao liberar imagens.
- [ ] **Busca em PDF.** No [teste de documentos longos](../tests/long-files.mjs), sair da página 5 sem texto, pesquisar “Estudo”, avançar da ocorrência na página 2 para a 87 girada e voltar. Conferir a página visível, o realce e o indicador. Na validação da documentação, o indicador ficou em 5 uma vez. A falha não se repetiu em duas tentativas no pacote novo nem em uma na versão anterior. A causa permanece aberta.
- [ ] **Quadros.** Reutilizar a suspensão de blocos distantes já existente. Manter blocos em edição, seleção e conexões relevantes. Evitar recalcular todas as conexões e serializar o quadro inteiro durante cada movimento do ponteiro.
- [ ] **Desenhos.** Separar prévias leves do editor completo. Reaproveitar o resultado quando a cena não mudou. Preservar imagens, fontes, conectores, geometria, cores, desfazer e exportação.
- [ ] **Uso combinado.** Alternar entre PDF anotado, quadro lateral, nota e notebook. Verificar que os destinos de gravação continuam corretos durante troca rápida e fechamento.

**Como aceitar.** Percorrer o PDF de 90 páginas, saltar para a 87, anotar, fechar, reabrir e exportar. No quadro de 100 blocos, arrastar, redimensionar, conectar, colar, desfazer e mover a câmera com gestos reais. Conferir que a posição final coincide com o ponteiro e que não desaparecem anotações ou blocos.

### 3.4. Melhorar a resposta visual e automatizar a detecção de regressões

- [ ] Registrar o tempo de resposta de menus, atalhos, arraste, redimensionamento, zoom e rolagem em tela normal e compacta. Corrigir leituras e escritas de layout intercaladas quando o perfil mostrar custo relevante.
- [ ] Agrupar atualizações visuais de gestos por quadro e aplicar a posição final no encerramento. Manter navegação por teclado e a preferência de movimento reduzido.
- [ ] Incorporar os cenários das três fases ao roteiro de desempenho. Separar uma rodada curta para cada alteração e uma rodada completa para o pacote candidato.
- [ ] Salvar comparação com a última versão estável no mesmo equipamento. Investigar piora de p95 superior a 20% que se repita em duas rodadas, além de qualquer novo travamento ou erro de integridade.
- [ ] Acompanhar os indicadores por formato. Um ganho em notas pequenas não compensa uma regressão de edição, busca ou abertura de notebooks.

**Como aceitar.** Entregar uma comparação reproduzível por cenário, com os dados brutos, a versão avaliada e as falhas. A interface deve acompanhar o ponteiro sem perder o último movimento. A rolagem deve atingir a meta no dispositivo de referência com os conteúdos visíveis corretos.

### Condições para encerrar a fase 3

- [ ] A sessão restaura o arquivo ativo de forma previsível nos três tamanhos de cofre.
- [ ] Busca e backlinks são consistentes mesmo após mudanças externas, ou a persistência foi descartada com justificativa baseada em medições.
- [ ] Há evidência de navegação, edição e exportação em PDFs, quadros, desenhos e documentos mistos.
- [ ] O roteiro compara o pacote candidato com a referência e mostra o estado de cada meta, inclusive falhas e testes não executados.

### Decisão posterior sobre Electron e React

Manter a plataforma atual durante as três fases. Se ainda houver gargalos, separar o custo fixo do Electron do custo do código da aplicação. Antes de considerar migração, comparar um protótipo mínimo da operação problemática com a versão otimizada, usando os mesmos documentos e hardware. Avaliar também acessibilidade, compatibilidade de formatos, tempo de manutenção e risco de perda de recursos. Sem um limite mensurável da plataforma, encerrar essa investigação.

<a id="entrega"></a>

## 7. Validação, publicação e recuperação

### Sequência sugerida de entregas

Cada linha delimita uma alteração que pode ser avaliada e revertida de forma independente. Não misturar uma mudança de persistência com uma reescrita da interface na mesma comparação.

| Entrega | Conteúdo | Evidência principal |
|---|---|---|
| 1A | Corrigir o roteiro de medição e o conteúdo cruzado entre abas | Gravação das transições, tempos e verificação do conteúdo correto |
| 1B | Editor sob demanda | Tempo de abertura, quantidade de editores e histórico por célula |
| 1C | Região visível, renderizações e CPU | Percurso completo, grifos, primeira tecla e repouso |
| 2A | Estado de abas e orçamento de memória | 30 abas, descarte, retorno e 10 ciclos de uso |
| 2B | Tarefas em segundo plano | Perfil das tarefas longas e cancelamento |
| 2C | Salvamento incremental e criação direta | Arquivos reabertos, falhas simuladas, conflitos e primeira tecla |
| 3A | Inicialização progressiva e decisão sobre o índice | Tempos de abertura e paridade da pesquisa |
| 3B | PDFs, quadros, desenhos e gestos | Interações reais, navegação, anotações e exportações |
| 3C | Automatizar as comparações | Relatório de referência e resultado individual de cada meta |

### Matriz de testes

Executar os testes aplicáveis à mudança e acrescentar os novos cenários descritos acima. A suíte atual não cobre sozinha todos os critérios de desempenho.

| Área | Testes existentes para começar | Casos adicionais necessários |
|---|---|---|
| Criação, abas e sessão | `tests/create-menu.mjs`, `tests/desktop.mjs`, `tests/continuity.mjs` | Última navegação, primeira tecla, 30 abas e mudança externa |
| Notebooks | `tests/notebook.mjs`, `tests/notebook-highlights.mjs`, `tests/notebook-width.mjs`, `tests/notebook-studio.mjs`, `tests/notebook-laser.mjs` | Ativação do editor, salto para célula não montada, seleção e desfazer após suspensão |
| Escrita e histórico | `tests/integrity.mjs`, `tests/history.mjs`, `tests/vault.test.cjs` | Atraso artificial de escrita, falha de disco, gravação concorrente e fechamento |
| Pesquisa e links | `tests/search.mjs`, `tests/links.mjs` | Eventos perdidos, índice inválido e comparação integral |
| PDF e quadros | `tests/long-files.mjs`, `tests/pdf-original.mjs`, `tests/board-gestures.mjs`, `tests/box-gestures.mjs` | Pesquisa repetida, zoom interrompido, quadro lateral e cache sob pressão |
| Desenhos | `tests/drawing-viewport.mjs`, `tests/drawing-connectors.mjs`, `tests/drawing-curve.mjs` | Retomar a cena após descarte e validar o último movimento |

### Conferência de cada versão

1. Registrar o pacote de referência, a hipótese e o critério de sucesso. Isolar a mudança e revisar o diff. Seguir as [instruções de entrega do Solaris](../AGENTS.md).
2. Executar `npm test`, gerar o pacote com `npm run package:mac` e preservar o compilador Tectonic da instalação funcional quando presente. Usar perfis temporários e apontar `SOLARIS_BINARY` para o executável absoluto do pacote.
3. Repetir os cenários afetados no pacote assinado. Conferir o conteúdo após reabrir e pelo menos uma sequência de interação real. Para testes de execução Python, usar apenas exemplos controlados.
4. Comparar cada meta com a referência. Registrar falhas intermitentes, tentativas e resultados inconclusivos. Bloquear uma entrega que perca dados, sobrescreva alterações externas, troque conteúdo entre abas ou introduza travamentos persistentes.
5. Confirmar commit e hash remoto. Preservar a instalação anterior, fechar o aplicativo normalmente, atualizar e reabrir. Conferir assinatura, versões interna e externa, igualdade do `app.asar` e caminho do processo.
6. Se houver regressão grave, interromper a publicação ou restaurar o pacote funcional. Preservar os documentos, versões, preferências e rascunhos. Invalidar apenas caches reconstruíveis e verificar a recuperação em perfil temporário antes de prosseguir.

### Modelo de registro por cenário

| Campo | Preencher em cada rodada |
|---|---|
| Identificação | Versão, commit, máquina, macOS, cenário, perfil e condição do cache |
| Hipótese | Trabalho que se pretende reduzir e comportamento a preservar |
| Amostra | Tentativas, sucessos, falhas, interrupções e aquecimentos |
| Referência e candidato | Mediana, p95 quando aplicável, máximo, CPU, memória e tarefas longas |
| Integridade | Texto, gráficos, anotações, seleção, histórico e revisão no disco |
| Decisão | Aprovado, reprovado ou inconclusivo, com evidência e próxima ação |

**Primeira entrega recomendada.** Automatizar a troca notebook → nota curta → nova nota, verificar que nenhum trecho do arquivo anterior aparece e corrigir a associação do texto adiado à sessão. Essa sequência cobre o travamento mais grave com uma alteração pequena e fornece a referência para medir as fases seguintes.
