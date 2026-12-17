# Plano de desempenho do Solaris

**16 de dezembro de 2026 · Solaris 0.4.44 · Comparação com 0.4.43 (`6cebc5f`)**

O objetivo é poder sair de um notebook pesado, criar uma nota e começar a escrever sem esperar pelo processamento do arquivo anterior. O Solaris deve continuar responsivo ao alternar entre notas, PDFs, quadros, desenhos e notebooks, mesmo com muitas abas abertas.

A prioridade é corrigir a troca de documentos e reduzir o trabalho necessário para exibir um notebook. No teste com notas pequenas, passar de duas para vinte abas manteve a troca em cerca de 20 ms. Já a saída de um notebook para uma nota curta chegou a bloquear a interface. O tipo de documento e o trabalho feito durante a transição merecem atenção antes de qualquer limite de abas.

O [balanço da implementação](#resultados) registra as decisões, as medições dos pacotes assinados e as limitações dos ensaios. O diagnóstico original da versão 0.4.42 (`86472b1`) e seus protótipos permanecem como contexto. Os números da primeira investigação e os da validação de entrega pertencem a séries diferentes.

## Índice

1. [Diagnóstico e resultados dos experimentos](#diagnostico)
2. [Ordem de prioridade](#prioridades)
3. [Como medir e decidir se houve melhora](#medicao)
4. [Fase 1 · Eliminar travamentos](#fase-1)
5. [Fase 2 · Agilizar a navegação e a edição](#fase-2)
6. [Fase 3 · Acelerar a abertura e sustentar o crescimento](#fase-3)
7. [Validação, publicação e recuperação](#entrega)
8. [Implementação e resultados da versão 0.4.44](#resultados)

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

### Preparação e medição das três fases

As caixas assinaladas identificam o trabalho implementado e os ensaios registrados. Atingir cada limite numérico é uma verificação separada na seção 8. Os cenários medem uma janela principal com várias abas e, quando indicado, um quadro lateral.

- [x] Adaptar o [roteiro de desempenho](../design-plans/validacao/desempenho.mjs) à interface atual. Substituir a consulta antiga a `.new-note`. Usar o controle de criação habilitado e confirmar que o documento esperado já aceita interação, como em [app-fixture.mjs](../tests/app-fixture.mjs).
- [x] Gravar cada ensaio em uma pasta exclusiva por versão e execução. Guardar tempos brutos, erros e resumo sem incluir conteúdo, títulos ou caminhos pessoais.
- [x] Criar conjuntos sintéticos reproduzíveis com 50, 1.000 e 5.000 notas, um Markdown de 40 KB, um PDF de 90 páginas, um quadro com 100 blocos e notebooks de 45 e 97 células com saídas de tamanhos comparáveis aos do diagnóstico.
- [x] Preparar dois cenários de navegação. No primeiro, alternar notas com 2 e 20 abas. No segundo, abrir 30 abas com 12 notas, 6 PDFs, 5 notebooks, 4 quadros e 3 desenhos. Repetir com quadro lateral e após a perda e o retorno de foco da janela nativa.
- [x] Medir separadamente um perfil novo, uma reabertura com a sessão restaurada e uma visita com cache aquecido. Registrar versão, commit, pacote, hardware, macOS, taxa de atualização, carga concorrente e tamanhos dos documentos.
- [x] Executar 3 aquecimentos fora do cálculo e pelo menos 30 repetições por cenário frequente. Para inicialização, usar 10 lançamentos independentes por condição e informar mediana e máximo. Alternar a ordem de referência e candidato para reduzir o efeito de aquecimento.
- [x] Registrar mediana, p95, máximo, quantidade de tentativas e falhas nas interações. P95 é o tempo dentro do qual terminam 95% das tentativas. Uma operação interrompida entra como falha, nunca como uma medição descartada em silêncio.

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

- [x] Associar o texto adiado ao cofre e à instância atual do documento, usando a identidade criada em `load`. Aceitar texto adiado apenas enquanto a mesma sessão continua ativa.
- [x] Na troca de arquivo, apresentar o conteúdo de destino imediatamente ou um estado de carregamento identificado. Impedir que prévia, sumário, contagem de palavras, busca e etiquetas recebam o corpo anterior.
- [x] Distinguir pedidos de leitura por identidade única. Ignorar respostas atrasadas de outro cofre, revisão ou pedido de navegação. Uma gravação já iniciada continua vinculada à origem.
- [x] Cobrir cliques rápidos em A → B → C, voltar pelo histórico, fechar a aba atual, renomear, retornar do Finder e trocar de cofre enquanto uma leitura termina.

**Como aceitar.** Observar o conteúdo durante toda a transição. A nota de destino nunca deve receber o JSON do notebook, nem por um quadro. Repetir a saída dos notebooks de 45 e 97 células para uma nota curta, inclusive com edição pendente. A última navegação válida deve prevalecer e os arquivos devem reabrir intactos.

### 1.2. Criar o CodeMirror sob demanda

**Onde trabalhar.** [Notebook](../src/Notebook.jsx), [editor Python](../src/PythonEditor.jsx) e [saídas](../src/NotebookOutput.jsx).

- [x] Exibir código inativo com texto leve, preservando fonte, quebras, recuo, altura e destaque de sintaxe. Evitar criar um editor completo dentro de um elemento oculto.
- [x] Ativar o editor no primeiro clique ou foco por teclado. Restaurar a posição exata do ponteiro, a seleção e o deslocamento sem exigir um segundo clique.
- [x] Guardar o estado de edição por ID de célula, incluindo desfazer e refazer. Preservar a composição de texto, a célula ativa e a navegação com Tab, Shift+Enter e Cmd+Enter.
- [x] Liberar instâncias inativas após transferir o estado necessário. Desativar a edição em modo de leitura e durante operações que já exigem bloqueio. Manter o destaque de código independente da execução Python.

**Como aceitar.** Contar instâncias de editor no notebook de 97 células. Em leitura com todo o código recolhido, esperar zero editores ativos. Em edição, o total deve acompanhar as células em uso. Digitar logo após o clique, mudar de célula, reordenar, retornar e desfazer. Conferir que a primeira tecla, o texto e a seleção permanecem corretos.

### 1.3. Montar células e blocos conforme a rolagem

**Onde trabalhar.** [Notebook](../src/Notebook.jsx), [grifos](../src/NotebookHighlights.jsx), [passagens](../src/notebookPassages.mjs), [apresentação](../src/NotebookStage.jsx) e [Markdown](../src/Preview.jsx). Usar [árvore de arquivos](../src/FileTree.jsx) e [quadros](../src/Board.jsx) como referências de renderização parcial.

- [x] Manter o modelo completo em memória. Montar a região visível com margem de aproximadamente uma tela acima e abaixo, ajustada após medir o custo de rolagem.
- [x] Estimar alturas, medir o tamanho real e corrigir as posições mantendo a primeira célula visível como âncora. Recalcular após zoom, mudança de largura, expansão de código e carregamento de imagens.
- [x] Manter montadas as células com foco, seleção em andamento ou interação ativa. Nas saídas grandes, adiar imagens e tabelas distantes. Preservar a sanitização de HTML e a cópia de conteúdo.
- [x] Fazer a busca localizar a célula no modelo, montar o destino e depois mover o foco. Aplicar a mesma regra ao índice, aos roteiros e à restauração da sessão.
- [x] Adaptar os grifos para tolerar células sem elemento na tela. Recriar os intervalos ao remontar, liberar referências antigas e preservar as marcações portáteis no arquivo `.ipynb`.
- [x] Avaliar Markdown longo antes de virtualizar. A prévia de 40 KB ficou dentro da meta com cache da árvore sintática. Preservar o documento inteiro mantém tabelas, listas, código, links e linhas de origem.

**Como aceitar.** Abrir o começo, saltar diretamente para a última célula, rolar de volta e repetir após mudar zoom e largura. Verificar ausência de espaços vazios persistentes, saltos, texto duplicado ou grifos deslocados. Conferir que a pesquisa alcança conteúdo fora da tela e que a exportação inclui o documento inteiro.

### 1.4. Reduzir atualizações repetidas e investigar CPU em repouso

**Onde trabalhar.** [Componente principal](../src/main.jsx), [prévia](../src/Preview.jsx), [notebook](../src/Notebook.jsx) e [camada do laser](../src/LaserOverlay.jsx).

- [x] Registrar perfis de abertura, rolagem, digitação e repouso. Separar eventos de JavaScript, atualização de layout, pintura e coleta de memória. Verificar atualizações da célula vizinha durante a digitação.
- [x] Isolar o estado local de cada célula e estabilizar propriedades de componentes com custo comprovado. Evitar recriar a lista de abas, os gráficos e as prévias de células intactas.
- [x] Reaproveitar o resultado de processamento Markdown por revisão. Atualizar sumário e etiquetas quando forem necessários. Evitar varrer todos os arquivos para identificar o tipo de cada aba em toda edição.
- [x] Conferir observadores, eventos, temporizadores, animações e tarefas canceladas ao ocultar ou desmontar componentes. Registrar CPU em repouso e investigar uma nova ocorrência sustentada, caso apareça.

**Como aceitar.** Digitar 100 caracteres com a barra lateral aberta e fechada e comparar as renderizações das células vizinhas. Repetir com grifos, gráficos, modo dividido e um quadro lateral. Após fechar os documentos pesados, medir 60 segundos de repouso e registrar qualquer consumo persistente.

### Condições para encerrar a fase 1

- [x] As trocas entre notebook e nota terminam sem bloqueio e sem conteúdo cruzado, com ou sem alterações pendentes.
- [x] O notebook grande permite leitura inicial e edição, rolagem até o fim e navegação por teclado. O ensaio cobre todas as células.
- [x] Grifos, saídas e gráficos portáteis acompanham o arquivo. Seleções, desfazer e roteiros respeitam seu escopo local de sessão ou perfil. Testar a cópia dos grifos em outro perfil.
- [x] O relatório compara as metas de abertura, troca, digitação e repouso com o pacote anterior. Toda meta ainda fora do limite tem diagnóstico e ação registrados.

<a id="fase-2"></a>

## 5. Fase 2 · Agilizar a navegação e a edição

**Resultado para quem usa o Solaris.** Retornar a uma aba deve recuperar o ponto de leitura. Criar um arquivo e começar a trabalhar deve ser possível enquanto tarefas independentes terminam. Salvar deve permanecer confiável mesmo ao trocar de aba rapidamente.

**Dependência.** Usar a identidade de sessão definida na fase 1 para a memória, as tarefas em segundo plano e a fila de escrita. Implementar a política de descarte junto com os novos caches.

### 2.1. Preservar o estado das abas recentes

**Onde trabalhar.** [Navegação](../src/main.jsx), [cache de leitura](../src/renderCache.js), [estado visual](../src/viewState.js) e [cache de PDF](../src/pdfCache.js).

Na versão de referência, o cache guardava até 40 documentos e permitia reutilização direta por oito segundos. Uma leitura em memória ainda pode exigir a reconstrução do editor e da prévia.

| Estado | Recursos mantidos | Quando mudar de estado |
|---|---|---|
| Ativo | Modelo atual, interação, foco e região visível | Ao trocar de documento, guardar posição e proteger edições pendentes |
| Recente | Estrutura processada, revisão, seleção, posição e recursos úteis | Reutilizar se a revisão for válida. Descartar itens caros por pressão de memória |
| Suspenso | Referência ao arquivo e estado mínimo para retomar | Reler e restaurar ao retornar. Proteger qualquer conteúdo ainda sem gravação |

- [x] Usar cofre canônico, caminho relativo validado e revisão para identificar o conteúdo. Considerar tema, largura e escala nos itens cujo resultado visual dependa deles.
- [x] Restaurar a célula, o bloco ou a página antes de ajustar a posição fina. Evitar manter um editor completo oculto por aba.
- [x] Invalidar apenas os recursos afetados por edição, renomeação, mudança externa ou exclusão. Em caso de evento ambíguo, conferir o estado no disco antes de confiar no cache.
- [x] Ao retornar do Finder, verificar alterações sem apagar indiscriminadamente todos os documentos recentes. Preservar a atualização manual completa como recuperação.

**Como aceitar.** Alternar entre 30 abas mistas, repetir após mais de oito segundos e modificar um arquivo externamente. A revisão correta e a posição anterior devem reaparecer sem sobrescrever edições locais. Testar nomes iguais em cofres distintos.

### 2.2. Mover trabalho pesado para tarefas independentes

**Onde trabalhar.** [Índice](../desktop/search-index.cjs), [processo principal](../desktop/main.cjs), [parser Markdown](../desktop/markdown.mjs) e [exportação](../src/exporter.js).

- [x] Localizar tarefas que ocupam a interface por mais de 50 ms. Começar pela mais frequente que possa operar apenas sobre dados, como análise de texto, indexação ou preparação de JSON.
- [x] Manter o worker de PDF.js para PDF e usar `worker_threads` para análise intensiva do índice no processo principal. Manter acesso a arquivos e autorização no processo responsável pelo cofre.
- [x] Limitar a concorrência. Priorizar o documento ativo, depois o próximo trecho visível e por último indexação, pré-carregamento e exportações adiáveis.
- [x] Associar cada tarefa à revisão e ao pedido de origem. Cancelar trabalho obsoleto e ignorar respostas atrasadas. Proteger gravações confirmadas e operações iniciadas explicitamente pelo usuário.
- [x] Medir o custo de transferir dados. Evitar copiar repetidamente megabytes de saídas, imagens e JSON entre processos.

**Como aceitar.** Iniciar uma indexação grande, abrir um notebook, digitar e mudar de arquivo rapidamente. Nenhum resultado antigo deve alterar o documento atual. Comparar duração das tarefas longas, latência de entrada, tempo total e memória com a execução anterior.

### 2.3. Salvar sem serializar o documento inteiro a cada tecla

**Onde trabalhar.** [Sessão do documento](../src/document.js), [notebook](../src/Notebook.jsx), [quadro](../src/Board.jsx), [cofre](../desktop/vault.cjs), [histórico](../desktop/history.cjs) e [anotações de PDF](../src/pdfAutosave.js).

- [x] Manter o modelo editável e um contador de revisão em memória. Adiar a transformação em JSON até a gravação ou até uma operação que precise de uma cópia completa, como exportar ou comparar versões.
- [x] Agrupar mudanças próximas da mesma sessão. Gerar uma cópia consistente para gravação. Se ocorrer nova edição durante a escrita, manter a revisão mais nova pendente até sua própria confirmação.
- [x] Testar as janelas abaixo. Adicionar um limite máximo de espera durante digitação contínua. Medir primeiro se uma espera menor melhora a experiência sem gerar histórico excessivo.
- [x] Manter o estado de salvamento fiel ao disco. Uma gravação antiga concluída não pode marcar uma revisão mais recente como salva.
- [x] Preservar gravação temporária e substituição atômica, conferência da revisão externa, histórico, cópia de conflito e avisos de falta de espaço. Serializar alterações no mesmo destino e proteger operações de mover ou renomear.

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

Os limites anteriores eram 40 documentos, 80 diagramas Mermaid, 60 prévias de desenhos, 6 PDFs e 48 MiB de imagens de páginas. Um limite por quantidade sozinho não distingue uma nota curta de um notebook com várias imagens.

- [x] Estimar o consumo por classe de recurso. Contabilizar ocupação, reaproveitamento e descarte nos caches e medir o tempo para reabrir os documentos. Medir separadamente memória do processo principal, interface e GPU. Se houver kernel ativo, medir o Python à parte.
- [x] Definir limites em bytes com base nas medições. Remover primeiro recursos grandes, antigos e baratos de reconstruir. Liberar telas de desenho, imagens, URLs temporárias e documentos PDF ao descartá-los.
- [x] Proteger rascunhos, histórico de edição necessário, anotações autorais e o documento ativo. Não encerrar silenciosamente um kernel com variáveis em memória ao suspender a visualização.
- [x] Repetir 10 ciclos de abrir, percorrer e fechar as mesmas 30 abas. Após estabilizar, comparar memória residente, editores e elementos montados. Revisar o encerramento dos observadores e das tarefas.

**Como aceitar.** O consumo deve se estabilizar após o aquecimento. Se continuar crescendo, comparar perfis de memória e localizar objetos retidos antes de concluir que há vazamento. Voltar a cada tipo de documento após uma expulsão de cache e confirmar que o conteúdo está íntegro.

### 2.5. Criar arquivos e atualizar a árvore incrementalmente

**Onde trabalhar.** [Criação na interface](../src/main.jsx), [comunicação com o cofre](../desktop/main.cjs), [criação no disco](../desktop/vault.cjs), [ordenação](../src/folderOrder.mjs) e [índice](../desktop/search-index.cjs).

- [x] Fazer a criação devolver nome efetivo, tipo, conteúdo inicial e revisão na mesma resposta, mantendo criação exclusiva e nomes únicos.
- [x] Inserir a entrada na pasta correta e abrir o editor diretamente. Evitar listar todo o cofre e reler o novo arquivo antes de permitir a primeira tecla.
- [x] Atualizar o índice só para os itens alterados. Conciliar o evento do observador de arquivos com a criação local para não duplicar entradas.
- [x] Reconstruir a lista completa se houver eventos perdidos, mudanças ambíguas ou atualização manual. Em erro de criação, manter o documento anterior e apresentar a causa.

**Como aceitar.** Criar várias notas com o mesmo nome sugerido em pastas diferentes. Testar menu, atalho, pasta recolhida, filtro ativo, arquivo recém-criado no Finder e falta de permissão. Conferir o foco, o conteúdo da primeira tecla, a ordenação, a busca e a ausência de duplicatas nos três tamanhos de cofre.

### Condições para encerrar a fase 2

- [x] As 30 abas mistas retomam a posição e respeitam as alterações externas, inclusive após descarte do cache.
- [x] Nenhuma edição é perdida nas trocas rápidas, nos conflitos ou nos testes de falha de escrita.
- [x] A criação dispensa uma varredura completa no caminho normal e o editor recebe foco dentro da meta.
- [x] O consumo de memória, as tarefas longas e a latência de digitação foram medidos com e sem trabalho em segundo plano.

<a id="fase-3"></a>

## 6. Fase 3 · Acelerar a abertura e sustentar o crescimento

**Resultado para quem usa o Solaris.** Ao iniciar, a pessoa volta ao documento em que estava e pode trabalhar enquanto os demais recursos se preparam. Pesquisar, rolar e manipular arquivos grandes deve continuar fluido em um cofre com milhares de itens.

**Dependências.** Reutilizar os controles de revisão, cancelamento e memória da fase 2. Medir o ganho da abertura progressiva antes de adicionar armazenamento persistente para a pesquisa.

### 3.1. Priorizar o documento ativo ao iniciar

**Onde trabalhar.** [Abertura da janela](../desktop/main.cjs), [restauração do cofre](../src/main.jsx) e [sessão](../src/viewState.js).

- [x] Medir separadamente abertura do processo, janela visível, primeiro conteúdo, primeira interação aceita e conclusão do índice. Comparar sessão vazia, nota curta e notebook grande com 30 abas restauradas.
- [x] Ler a sessão e validar o caminho ativo dentro do cofre antes de abrir o arquivo. Restaurar as demais abas como referências leves e conciliar a árvore completa em segundo plano.
- [x] Se o documento tiver sido removido ou movido, escolher um destino válido e comunicar o ocorrido. Respeitar a preferência de não restaurar sessões.
- [x] Carregar módulos de PDF, desenho, LaTeX e notebook quando o documento exigir. Comparar o pré-carregamento atual de PDF em período ocioso com uma política baseada nas abas recentes.
- [x] Adiar tarefas secundárias quando houver interação. Restaurar abas nunca deve executar células Python, reativar conteúdo remoto ou instalar dependências automaticamente.

**Como aceitar.** O arquivo correto aceita a primeira tecla ou gesto antes de terminar a indexação de um cofre grande. Como meta inicial, reduzir a mediana até a primeira interação em 20% no cenário de 5.000 notas sem piorar a sessão pequena. Se o tempo principal estiver no lançamento do processo, registrar esse custo separadamente e revisar a meta.

### 3.2. Reaproveitar o índice de pesquisa

**Onde trabalhar.** [Pesquisa e backlinks](../desktop/search-index.cjs), [cofre](../desktop/vault.cjs) e [referências Markdown](../desktop/markdown.mjs).

- [x] Medir se reconstruir o índice ainda atrasa a busca ou a abertura após as fases anteriores. Implementar persistência apenas se o benefício justificar manter uma cópia local dos dados pesquisáveis.
- [x] Armazenar o índice fora do cofre, no perfil local, separado por cofre canônico e versão do formato. Limitar acesso ao usuário local e permitir reconstrução ou exclusão.
- [x] Reutilizar entradas válidas e processar mudanças, exclusões e renomeações. Usar tamanho e data como sinais iniciais e conferir revisão quando houver dúvida. Recuperar eventos perdidos sem confiar indefinidamente no cache.
- [x] Para notebooks, manter a busca nas fontes das células. Excluir imagens em Base64 e saídas do índice. Preservar links, backlinks e linhas de destino.
- [x] Cancelar pesquisas superadas por outra consulta. Se houver resultados parciais, indicar o estado e atualizá-los quando a indexação terminar. Reconstruir um índice inválido sem alterar os documentos.

**Como aceitar.** Comparar o resultado persistido com uma reconstrução integral antes e depois de editar, mover e excluir arquivos com o Solaris fechado. Testar índice corrompido, troca de cofre e busca enquanto a indexação acontece. Registrar a economia de tempo e o espaço adicional.

### 3.3. Otimizar PDFs, desenhos e quadros com arquivos pesados

**Onde trabalhar.** [Visualizador PDF](../src/PdfAnnotator.jsx), [busca em PDF](../src/PdfFind.jsx), [cache](../src/pdfCache.js), [quadros](../src/Board.jsx) e [desenhos](../src/Drawing.jsx).

- [x] **PDF.** Priorizar a página visível e vizinhas, cancelar renderizações de zoom superadas e reutilizar imagens somente na revisão, escala e densidade corretas. Preservar as anotações ao liberar imagens.
- [x] **Busca em PDF.** No [teste de documentos longos](../tests/long-files.mjs), sair da página 5 sem texto, pesquisar “Estudo”, avançar da ocorrência na página 2 para a 87 girada e voltar. Conferir a página visível, o realce e o indicador. Na validação da documentação, o indicador ficou em 5 uma vez. A falha não se repetiu em duas tentativas no pacote novo nem em uma na versão anterior. A correção na versão 0.4.44 preserva a página escolhida até que a posição de rolagem mude.
- [x] **Quadros.** Reutilizar a suspensão de blocos distantes já existente. Manter blocos em edição, seleção e conexões relevantes. Evitar recalcular todas as conexões e serializar o quadro inteiro durante cada movimento do ponteiro.
- [x] **Desenhos.** Separar prévias leves do editor completo. Reaproveitar o resultado quando a cena não mudou. Preservar imagens, fontes, conectores, geometria, cores, desfazer e exportação.
- [x] **Uso combinado.** Alternar entre PDF anotado, quadro lateral, nota e notebook. Verificar que os destinos de gravação continuam corretos durante troca rápida e fechamento.

**Como aceitar.** Percorrer o PDF de 90 páginas, saltar para a 87, anotar, fechar, reabrir e exportar. No quadro de 100 blocos, arrastar, redimensionar, conectar, colar, desfazer e mover a câmera com gestos reais. Conferir que a posição final coincide com o ponteiro e que não desaparecem anotações ou blocos.

### 3.4. Melhorar a resposta visual e automatizar a detecção de regressões

- [x] Registrar o tempo de resposta de menus, atalhos, arraste, redimensionamento e zoom em tela normal e compacta. Medir a rolagem nos dois tamanhos de notebook. Corrigir leituras e escritas de layout intercaladas quando o perfil mostrar custo relevante.
- [x] Agrupar atualizações visuais de gestos por quadro e aplicar a posição final no encerramento. Manter navegação por teclado e a preferência de movimento reduzido.
- [x] Incorporar os cenários das três fases ao roteiro de desempenho. Separar uma rodada curta para cada alteração e uma rodada completa para o pacote candidato.
- [x] Salvar comparação com a última versão estável no mesmo equipamento. Investigar piora de p95 superior a 20% que se repita em duas rodadas, além de qualquer novo travamento ou erro de integridade.
- [x] Acompanhar os indicadores por formato. Um ganho em notas pequenas não compensa uma regressão de edição, busca ou abertura de notebooks.

**Como aceitar.** Entregar uma comparação reproduzível por cenário, com os dados brutos, a versão avaliada e as falhas. A interface deve acompanhar o ponteiro sem perder o último movimento. A rolagem deve atingir a meta no dispositivo de referência com os conteúdos visíveis corretos.

### Condições para encerrar a fase 3

- [x] A sessão restaura o arquivo ativo de forma previsível nos três tamanhos de cofre.
- [x] Busca e backlinks são consistentes mesmo após mudanças externas, ou a persistência foi descartada com justificativa baseada em medições.
- [x] Há evidência de navegação, edição e exportação em PDFs, quadros, desenhos e documentos mistos.
- [x] O roteiro e o balanço comparam o pacote candidato com a referência por meta, inclusive falhas e testes não executados.

### Decisão posterior sobre Electron e React

Manter a plataforma atual durante as três fases. Se ainda houver gargalos, separar o custo fixo do Electron do custo do código da aplicação. Antes de considerar migração, comparar um protótipo mínimo da operação problemática com a versão otimizada, usando os mesmos documentos e hardware. Avaliar também acessibilidade, compatibilidade de formatos, tempo de manutenção e risco de perda de recursos. Sem um limite mensurável da plataforma, encerrar essa investigação.

<a id="entrega"></a>

## 7. Validação, publicação e recuperação

### Sequência de referência para entregas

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

Executar os testes aplicáveis à mudança e acrescentar os novos cenários descritos acima. Combinar os testes funcionais com o roteiro de desempenho.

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
5. Confirmar commit e hash remoto e executar `npm run install:mac`. O instalador preserva a versão anterior até conferir assinatura, versões interna e externa, igualdade do `app.asar`, abertura em perfil temporário e caminho do processo reaberto. Ao concluir, mantém somente a instalação atual.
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

<a id="resultados"></a>

## 8. Implementação e resultados da versão 0.4.44

### O que mudou

**Fase 1 · Abertura e navegação.** Cada carregamento cria uma identidade. Ao trocar de arquivo, o texto adiado só é usado se corresponder à sessão atual. Um novo clique pode substituir uma leitura pendente. Uma gravação iniciada continua vinculada ao documento de origem. Fechar a janela durante uma transição aguarda a conclusão da operação.

O notebook mantém o modelo completo. Acima de 16 células, a interface usa alturas estimadas e medidas, com margem de aproximadamente uma tela. A célula selecionada, a edição ativa e o intervalo selecionado ficam disponíveis durante a rolagem. O leitor de código usa destaque de sintaxe leve. O editor CodeMirror entra na primeira interação e guarda o histórico por célula durante a sessão. O sumário e as etiquetas só são recalculados com o painel aberto. O Markdown recente reutiliza a árvore sintática anterior às transformações. Cada prévia aplica seus próprios links, tarefas e realces de busca.

**Fase 2 · Persistência e recursos.** A criação exclusiva devolve o caminho efetivo, tipo, conteúdo e revisão. A árvore recebe a entrada na ordem da pasta e o editor ganha foco. O cofre valida a revisão por SHA-256 ao retornar ao arquivo, inclusive nos primeiros oito segundos. Se a revisão coincide, a resposta dispensa reenviar o conteúdo. A leitura do disco e o cálculo do hash ainda têm custo. Alterações externas, renomeações e exclusões invalidam o recurso correspondente.

| Edição | Espera após a última alteração |
|---|---:|
| Texto com menos de 32.768 unidades UTF-16 | 200 ms |
| Texto maior | 350 ms |
| Notebook, quadro ou desenho | 600 ms |
| Digitação contínua | Até 2 s para iniciar a gravação, sujeito à disponibilidade da interface e do disco |
| Cmd+S, troca de arquivo ou fechamento | Sem a espera automática |

Notebook e quadro geram o JSON na gravação ou quando uma operação exige a versão completa. O desenho compara versões dos elementos e ignora movimentos sem alteração da cena. O salvamento manual mantém a edição disponível. O contador de revisões impede que uma confirmação antiga indique que uma edição posterior já foi salva. Permanecem a escrita temporária, a substituição atômica, o histórico e a cópia em caso de conflito.

| Cache reconstruível | Máximo de itens | Orçamento estimado |
|---|---:|---:|
| Documentos | 40 | 32 MiB |
| Notebooks processados | 3 | 12 MiB |
| Sintaxe Markdown | 8 | 16 MiB |
| Mermaid | 80 | 12 MiB |
| Prévias de desenhos | 60 | 16 MiB |
| Fontes de PDF | 6 | 96 MiB |
| Imagens de páginas PDF | Conforme o tamanho | 48 MiB |

Os orçamentos são estimativas de dados reutilizáveis. A memória total também inclui o Chromium, a GPU, o documento em uso e os objetos transitórios. Um PDF ativo pode ultrapassar o orçamento de fontes e é liberado ao sair. Nenhum descarte de cache encerra um kernel Python. Fechar explicitamente a aba continua encerrando o kernel associado.

**Fase 3 · Inicialização, índice e visores.** A sessão inicia a leitura do arquivo ativo em paralelo com a listagem e a leitura de estilos. As abas restantes são referências. A disponibilidade geral depende da conciliação da árvore. O índice aguarda 150 ms ou uma demanda explícita de pesquisa, backlinks ou movimentação. PDF, quadro, desenho, notebook, LaTeX, visores de documentos e exportação carregam sob demanda. O pré-carregamento de PDF em repouso depende das abas restauradas.

O índice limita a concorrência a dez leituras e um worker por cofre para interpretar documentos complexos. O cofre continua responsável pelos caminhos e pela leitura. Cada nova consulta invalida a anterior. Os resultados chegam depois da conciliação. O observador trata alterações de arquivos individualmente e recorre à listagem completa para mudanças ambíguas, pastas e lotes grandes.

**Dados locais da pesquisa.** A partir de mil entradas, o Solaris pode guardar texto pesquisável e referências em `search-v1/<hash-do-cofre>.idx` no perfil local, até 16 MiB por cofre. O conteúdo pesquisável fica em texto legível pelo usuário local, com arquivo criado em modo `0600` e diretório em `0700`. O hash verifica integridade e identifica o cofre. O índice não inclui saídas ou imagens de notebooks. A persistência é desativada quando o próprio perfil fica dentro do cofre.

Na reabertura, o Solaris compara dispositivo, inode, tamanho e datas de modificação e alteração em nanossegundos. Uma divergência exige releitura. **Atualizar cofre** força a reconstrução. Para excluir o cache local, encerrar o Solaris e remover apenas o arquivo correspondente em `search-v1`. Um cofre elegível pode gerar nova cópia após 1,5 s de estabilização. Remover esse cache preserva o cofre, o histórico e as preferências.

No PDF, as páginas compartilham um observador. O cache considera o documento validado, a página, o zoom e a densidade. Uma busca mantém o indicador na página do resultado até haver rolagem. Em quadros, o movimento do ponteiro é agrupado por quadro de animação e a posição final é aplicada no encerramento. As conexões preservam a geometria dos elementos inalterados.

### Como reproduzir

Executar no Mac com o pacote assinado, em perfis temporários, sem outros ensaios de interface concorrentes. O roteiro cria uma pasta exclusiva e imprime seu caminho. Os relatórios JSON guardam as amostras, falhas e métricas do sistema. Os perfis sintéticos são removidos ao terminar.

```sh
export SOLARIS_BINARY="$PWD/release/Solaris-darwin-$(uname -m)/Solaris.app/Contents/MacOS/Solaris"
export SOLARIS_PERF_DIR="$HOME/Documents/Codex/Solaris"
npm test
node --test design-plans/validacao/bench-summary.test.mjs
node tests/navigation-performance.mjs
node tests/notebook-viewport.mjs
node tests/long-files.mjs
node design-plans/validacao/desempenho.mjs --only notes,heavy,small
node design-plans/validacao/desempenho.mjs --full
node design-plans/validacao/bench-index.mjs --full
```

Antes de comparar versões, definir `SOLARIS_REFERENCE` com o executável do pacote anterior e `SOLARIS_REFERENCE_COMMIT` com o hash correspondente. O roteiro alterna a ordem nos lançamentos e entre grupos de interação. Para duas execuções independentes, usar `node design-plans/validacao/bench-summary.mjs antigo/report.json novo/report.json`. Um terceiro argumento opcional aponta para o `comparison.json` anterior e sinaliza pioras de p95 superiores a 20% nas duas rodadas. Comparar apenas equipamentos e condições compatíveis.

| Grupo de `--only` | O que mede |
|---|---|
| `startup` | Janela, conteúdo, menu disponível, primeira pesquisa, listagem e backlinks em sessões novas e restauradas |
| `notes` | Trocas com 2 e 20 abas, Markdown de 40 KB, digitação, criação, gravação automática e comando de salvar |
| `small`, `heavy` | Notebooks de 45 e 97 células, rolagem, volta à nota e primeira tecla de uma nota criada a partir do notebook |
| `mixed` | Mesma sequência com 7 e 30 abas, quadro lateral e retorno do foco nativo |
| `cold` | Dez primeiras aberturas de PDF em perfis novos, assinaturas dos observadores e rolagem em janela compacta |
| `gestures` | PDF, menu, busca, arraste, tamanho e zoom em 1.280 × 840 e 800 × 600 |
| `idle` | Dez ciclos de 30 abas, recursos por processo, editores e 60 segundos em repouso |
| `scale` | Criação em três tamanhos de cofre, entrada durante a reindexação, edição de código, integridade e perfil agregado de layout, pintura, eventos e coleta de memória |

A medição de criar termina com o editor correto focado e disponível. Em seguida, o roteiro digita e verifica a primeira tecla. A gravação manual usa a ação de menu de Cmd+S e termina com a leitura do conteúdo correto no disco. O foco usa a janela nativa do Electron, sem controlar o Finder. O monitor de conteúdo obsoleto observa alterações do DOM, inclusive as que podem desaparecer antes da pintura. Uma ocorrência indica que o conteúdo incorreto chegou à interface, sem estabelecer por quanto tempo foi visível.

O cenário de 97 células inclui 56 células de código, 93 saídas, 12 gráficos e 37 tabelas. O cronômetro de abertura exige conteúdo inicial e região de leitura com tamanho válido. O teste funcional percorre todas as células e verifica ativação, histórico e busca fora da tela. As transições entre abas têm três aquecimentos separados e 30 amostras. O grupo de gestos tem uma abertura fria de PDF e o grupo misto tem um retorno do foco por rodada. O grupo adicional `cold` mede a abertura do PDF em dez lançamentos independentes por versão. O p95 só é calculado com pelo menos 20 sucessos. O processo de teste retorna erro quando detecta falha funcional. Metas de tempo excedidas são registradas para revisão.

### Comparação dos pacotes assinados

Mac Apple M4 Pro, 48 GiB, macOS 27.2.1, tela de 120 Hz. Relatórios identificados pelo SHA-256 de cada `app.asar`. A referência é a 0.4.43 e a candidata é a 0.4.44. A segunda rodada alternou as versões por lançamento na inicialização e no PDF frio, e por grupo nas notas e nos gestos. Os demais grupos usam ensaios independentes no mesmo Mac. A carga concorrente variou. As diferenças pequenas em milissegundos merecem nova conferência em outras máquinas.

#### Interações em milissegundos

| Operação | Mediana anterior | Nova mediana | Novo p95 | Novo máximo | Sucessos / tentativas |
|---|---:|---:|---:|---:|---:|
| Criar nota pelo menu | 30,0 | 22,0 | 29,4 | 29,7 | 30/30 |
| Última tecla até salvar no disco | 458,9 | 208,1 | 210,8 | 211,1 | 30/30 |
| Salvar pelo comando de Cmd+S | 4,4 | 3,5 | 7,7 | 10,2 | 30/30 |
| Alternar notas com 2 abas | 14,1 | 22,0 | 22,6 | 22,9 | 30/30 |
| Alternar notas com 20 abas | 13,6 | 21,4 | 22,6 | 22,9 | 30/30 |
| Markdown de 40 KB, retorno | 47,1 | 25,3 | 45,8 | 52,9 | 30/30 |
| Voltar do Markdown longo | 105,9 | 20,9 | 43,2 | 69,9 | 30/30 |
| Notebook de 45 células | 528,9 | 23,4 | 36,7 | 37,5 | 30/30 |
| Voltar do notebook de 45 células | 808,5 | 22,1 | 30,5 | 72,4 | 30/30 |
| Notebook de 97 células | — | 47,2 | 64,0 | 87,4 | 30/30 |
| Voltar do notebook de 97 células | — | 22,1 | 28,6 | 30,4 | 30/30 |
| Primeiro PDF de 90 páginas | 178,8 | 176,8 | — | 273,9 | 10/10 |
| Reabrir o PDF | 29,6 | 23,6 | 25,3 | 29,9 | 30/30 |
| Digitar com barra lateral | 10,8 | 10,4 | 14,1 | 16,7 | 30/30 |
| Digitar sem barra lateral | 10,0 | 3,6 | 11,0 | 11,0 | 30/30 |
| Digitar sequência de 100 caracteres | 10,6 | 10,0 | 11,8 | 13,6 | 100/100 |
| Abrir quadro lateral | 46,3 | 46,5 | 58,3 | 65,3 | 30/30 |
| Sair do quadro lateral | 39,8 | 47,3 | 51,1 | 51,2 | 30/30 |
| Voltar ao app e abrir nota | 22,2 | 21,5 | — | 21,5 | 1/1 |

Na versão anterior, o notebook de 97 células abriu em cerca de 5,2 s no primeiro aquecimento. A tentativa de saída ultrapassou o limite do ensaio e interrompeu o grupo. Faltam séries anteriores válidas para calcular medianas ou percentuais nesse caso. Os resultados de 30 tentativas de abertura representam retornos após aquecimento.

#### Sete e trinta abas na mesma sequência

| Formato | Mediana anterior com 30 | Mediana nova com 30 | p95 novo com 7 | p95 novo com 30 | Diferença entre os p95 |
|---|---:|---:|---:|---:|---:|
| Nota | 19,0 | 21,9 | 22,7 | 22,6 | -0,4% |
| Notebook | 579,4 | 25,6 | 31,0 | 43,6 | 40,6% |
| PDF | 32,2 | 24,4 | 25,1 | 25,4 | 1,2% |
| Quadro | 46,8 | 31,8 | 35,7 | 47,1 | 31,9% |
| Desenho | 47,3 | 41,5 | 46,6 | 45,8 | -1,7% |

#### Inicialização em milissegundos

Cada condição usa dez lançamentos por versão. A coluna pós-janela é a mediana dos intervalos medidos em cada lançamento entre a obtenção da janela pelo Playwright e o menu aberto com conteúdo correto. Ela ajuda a distinguir a espera pelo processo do tempo que o Solaris gasta na interface. A primeira busca é cronometrada desde o início do processo. Os perfis de restauração são reabertos logo após o primeiro uso e podem fechar antes da persistência do índice.

| Perfil | Total anterior | Total novo | Máximo novo | Janela nova | Pós-janela anterior → novo | Busca pronta na nova versão |
|---|---:|---:|---:|---:|---:|---:|
| Vazio · novo | 1275 | 1437 | 1729 | 1139 | 201 → 247 | — |
| 50 notas · novo | 1280 | 1449 | 2244 | 1219 | 246 → 215 | 1490 |
| 50 notas · restaurado | 1411 | 1484 | 2427 | 1277 | 221 → 230 | 1527 |
| 1.000 notas · novo | 1326 | 1518 | 2231 | 1246 | 220 → 208 | 1655 |
| 1.000 notas · restaurado | 1315 | 1457 | 3404 | 1242 | 272 → 200 | 1592 |
| 5.000 notas · novo | 1592 | 1448 | 2868 | 1196 | 227 → 247 | 1855 |
| 5.000 notas · restaurado | 1407 | 1623 | 2509 | 1293 | 237 → 266 | 2345 |
| Misto · novo | 1087 | 1195 | 1901 | 986 | 242 → 251 | 1234 |
| Misto · 30 abas e notebook | 6558 | 1168 | 2858 | 867 | 5732 → 322 | 1179 |

#### Criação e digitação durante o ensaio de carga

| Notas | Criar por Cmd+N, mediana / p95 | Código com lateral, mediana / p95 | Código sem lateral, mediana / p95 | Conteúdo inicial antes da busca | Mutações na prévia vizinha |
|---|---:|---:|---:|---|---:|
| 50 | 18,1 / 21,9 | 6,6 / 8,3 | 6,7 / 7,7 | Não | 0 |
| 1000 | 13,5 / 15,8 | 6,6 / 7,5 | 6,7 / 7,4 | Não | 0 |
| 5000 | 18,5 / 42,5 | 6,7 / 12,2 | 6,6 / 7,7 | Sim | 0 |

O ensaio de carga força a reconstrução do índice, abre o notebook de 97 células, digita 100 caracteres com a barra lateral visível e mais 100 sem ela, navega e confere os arquivos no disco. A coluna de mutações mede alterações do DOM na prévia Markdown vizinha. Uma renderização de React que produz DOM idêntico pode não aparecer nessa contagem. Os tempos dos eventos do perfil podem se sobrepor.

#### Memória, repouso e rolagem

| Indicador | 0.4.43 | 0.4.44 |
|---|---:|---:|
| Após o 1º ciclo · interface em MiB | 848 | 428 |
| Após o 10º ciclo · interface em MiB | 1151 | 532 |
| Após o repouso · interface em MiB | 772 | 297 |
| CPU média da interface por 60 s | 0,3% | 0,3% |
| Rolagem, 45 células · quadros/s | 121,4 | 120,3 |
| Rolagem, 97 células · quadros/s | — | 120,0 |

Os valores são amostras do conjunto residente do processo da interface. Na última amostra da candidata, o processo principal ocupava 164 MiB e a GPU 83 MiB. O processo de interface usava em média 0,268% de um núcleo em repouso. Durante os ciclos de uso e a medição de repouso, o grupo registrou três tarefas longas de 50 a 75 ms. As amostras oscilaram entre ciclos e caíram após a estabilização. Esse comportamento não permite garantir ausência de vazamentos em sessões mais longas. Não havia kernel de execução em atividade neste ensaio.

A taxa de quadros usa os horários dos callbacks de animação em percursos curtos. Valores ligeiramente acima de 120 refletem o intervalo amostrado. A medição não verifica a apresentação física de cada quadro. No teste funcional de leitura, as 97 células apareceram ao longo do percurso e a seleção, o grifo no fim e o deslocamento interno da tabela foram recuperados.

#### Custo do índice, transferência e perfil de edição

- Em dez rodadas isoladas com 5 mil notas, o [ensaio do índice](../design-plans/validacao/bench-index.mjs) registrou 327 ms de mediana sem persistência, 312 ms na construção com validação e 88 ms na reutilização. Escrever o arquivo de 5,5 MiB levou mais 11 ms de mediana. A variação na construção não demonstra vantagem na primeira execução. A economia apareceu na reutilização. A listagem e a inicialização do Electron ficam fora desse cronômetro.
- No perfil temporário do pacote, os cofres de mil e 5 mil notas geraram o arquivo de índice e passaram na busca após reiniciar. Em uma reabertura de 5 mil notas com a cópia já gravada, a primeira busca ficou pronta em 1.133 ms desde o início do processo. A comparação alternada de dez lançamentos inclui fechamentos rápidos que podem impedir a criação da cópia.
- No notebook de 2.260.002 bytes, a resposta completa ao processo da interface levou 3,85 ms de mediana e a verificação de revisão sem retransmissão levou 2,10 ms. Foram 30 tentativas de cada tipo, em ordem alternada. O envio do modelo inteiro a outro worker do navegador adicionaria cópias. A versão mantém a análise do índice no worker do processo principal.
- Na edição durante a reconstrução com 5 mil notas, os maiores eventos medidos no perfil foram 32,6 ms em chamadas de funções, 23,2 ms no despacho de eventos, 11,9 ms no layout, 0,94 ms na pintura e 1,75 ms na coleta de memória. O perfil inclui abertura e rolagem e não armazena conteúdo dos documentos.
- O monitor de transições detectou 201 ocorrências de prévia obsoleta no grupo de notas da referência e 33 no grupo do notebook menor. Na candidata não houve ocorrência nem interrupção dos fluxos desses grupos. Os testes reproduziram leitura atrasada, fechamento e troca de cofre durante a leitura, gravação lenta, falha de escrita, acesso negado, arquivo removido, nome concorrente e alteração externa.

#### Metas e decisões

- **Dentro das metas.** Criação, troca de notas, Markdown de 40 KB, notebook grande após aquecimento, retorno aos formatos pesados, digitação, rolagem e CPU de repouso. A troca entre notas curtas custou cerca de 8 ms a mais na mediana. O p95 permaneceu abaixo de 23 ms nos dois cenários. A versão mantém a verificação do arquivo no disco para impedir o retorno a uma revisão desatualizada.
- **Primeiro PDF acima da meta.** A mediana de dez perfis novos foi 177 ms, com meta de 150 ms e referência de 179 ms. As reaberturas ficaram em 24 ms. A próxima medição deve separar inicialização de PDF.js, leitura dos dados, preparação de dimensões, renderização e primeira pintura antes de ampliar o pré-carregamento.
- **Inicialização abaixo do ganho pretendido.** Com 5 mil notas, o perfil novo melhorou cerca de 9% e a sessão restaurada com nota piorou cerca de 15%. A meta era reduzir 20% sem piorar a sessão pequena. A mediana da primeira interação no perfil novo com 50 notas aumentou de 1.280 para 1.449 ms. O maior intervalo ocorre antes de o teste obter a janela. A carga concorrente oscilou. A próxima comparação deve controlar esse custo, medir o lançamento sem instrumentação e separar validação de arquivos, listagem e inicialização do worker. Na sessão de 30 abas com notebook ativo, a redução total foi de aproximadamente 82%.
- **Variação com 30 abas ainda inconclusiva.** No primeiro ensaio do pacote final, o p95 de notebook e quadro cresceu 40,6% e 31,9% em relação a sete abas. Em outra série de 30 tentativas por formato com o mesmo pacote, essas variações foram de −9,8% e −0,4%. Nessa repetição, as notas passaram de 32,5 para 40,2 ms no p95, um aumento de 23,7%. Nenhum formato ultrapassou o limite relativo nas duas séries. As medianas ficaram dentro das metas absolutas. A próxima verificação deve intercalar grupos com sete e 30 abas para reduzir o efeito da carga concorrente.
- **Integridade e plataforma.** Os testes não indicaram perda de dados ou travamento persistente na candidata. A arquitetura atual usa uma janela principal. Não foram medidas várias janelas nativas independentes. A solução continua em Electron e React. Para reavaliar a plataforma, primeiro isolar o custo de lançamento num protótipo mínimo e repetir a medição de abertura fria.

#### Conferência final

O pacote foi gerado a partir de `360160a` com o Tectonic da instalação anterior. As alterações posteriores ao pacote abrangem testes, medições e este registro. O SHA-256 do `app.asar` avaliado é `3c5596b525125dbed66712bf28962c4cde82290cd83a93961a4e3d9ba2dd0f32`.

Passaram 71 testes unitários, quatro testes do comparador e 44 roteiros do aplicativo em perfis temporários. A primeira rodada identificou duas expectativas antigas. O teste de PDF verificava a largura inicial de um canvas distante. Agora valida a ausência desse canvas, a anotação da página distante e a exportação íntegra. O teste de layout previa oito ações e passou a incluir o LaTeX já presente na interface. As duas repetições passaram, assim como a extensão de navegação concorrente e tratamento de falhas.

A análise estática do React Doctor sinalizou a necessidade de conferir a limpeza do observador de PDF. O efeito de cada página retorna a função de desinscrição e o observador compartilhado é desconectado ao desmontar. Nas dez aberturas frias, as 90 assinaturas de interseção voltaram a zero após sair do PDF. Esse teste contabiliza as assinaturas criadas pelos visualizadores durante o percurso. Não é um inventário completo de todos os recursos do Chromium.
