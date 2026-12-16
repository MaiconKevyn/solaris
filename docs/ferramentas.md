# Solaris 0.4.46 · Ferramentas de visualização

Avaliação de engenharia em 16 de dezembro de 2026. Referência 0.4.45, revisão `4d803db`. Mac M4 Pro com 48 GiB, macOS 27.2.1, arm64. Os testes usam arquivos sintéticos e perfis temporários.

## O que mudou por fase

|Fase|Entrega|Verificação|
|---|---|---|
|0 · Referência|Inventário de 16 arquivos e um anexo desconhecido adicional, dados de desempenho e reprodução do laser|20 execuções do laser na referência. Nenhuma repetiu o timeout da auditoria|
|1 · Contratos|Descritores em documentTools.mjs, comandos da paleta, resolução de largura, estado por acervo e caminho. O formato v1 permanece legível|Teste de dois módulos com cache independente, alterações intercaladas, renomeação, exclusão e falha de quota|
|2 · Barra e zoom|DocumentShell, UniversalToolbar, ToolSlot e DocumentZoom. Cada visualizador fornece seus limites e funções de escala. O gesto comum usa o alvo ativo. As câmeras internas mantêm contexto próprio|17 amostras × 5 janelas. Mesma âncora dos cinco comandos, tolerância de 2 px, botões de pelo menos 32 × 32 px e teste do elemento atingido no centro. PDF em leitura e edição|
|3 · Laser|DocumentLaser e LaserOverlay compartilhados por leitores, cartões, desenhos e palco. Indicador transitório, holofote, teclado, preferência de movimento reduzido e descarte da camada|Traços e atalhos nas 17 amostras. Testes de pixels, gestos, expiração e cancelamento no notebook|
|4 · Largura e imersão|Três larguras e controle de tela cheia independente. O documento e o palco têm proprietários distintos para a janela|17 × 3 larguras com entrada e saída de imersão, preservação da escolha e precedência de Esc. O teste longo rodou no build de desenvolvimento|
|5 · Estilo|Campo de cor comum, grupos de opções, popover nativo, entrelinha no Markdown e menus compactos na edição de PDF|Em 780 × 540, o leitor de PDF editável teve pelo menos 360 px livres. Testes de restauração da entrelinha, edição de cores e persistência de anotações|
|6 · Anexos|Prévia tardia e limitada de CSV, JSON e TXT. Apenas leitura. Uma ação do Finder|CSV com aspas, linha interna, delimitador, fórmulas inertes e limite de linhas. JSON inválido, números grandes e profundidade. Erro de notebook e desenho preserva controles|
|7 · Estabilidade|Componentes memorizados, descarte dos controles redundantes, testes de regressão, comparação dos pacotes e carga concorrente|100 ciclos com 10 documentos. Ensaios com 1, 2 e 4 processos em perfis distintos. Resultados e limites abaixo|

## Estrutura e decisões de implementação

- O desktop determina o tipo real. Descritores distinguem quadro editável de Canvas legado. A paleta usa os mesmos identificadores de comandos da barra. A exportação do PDF anotado continua exigindo o documento ativo. Compilar LaTeX continua uma ação específica.
- Os controles são montados em posições fixas por portais React. A escala de cada motor permanece próxima ao estado que ela modifica. O PDF preserva âncora da página, Excalidraw conserva a câmera, HTML e Word tratam a moldura. A ferramenta de desenho não deve ser ativada quando o usuário só quer apontar.
- O formato do arquivo permanece intocado ao mudar apresentação. Zoom de texto, largura, estilo da nota e câmera são preferências locais. O grifo portátil de notebook continua pertencendo ao arquivo. A página não é um recurso gravável no leitor Word.
- O perfil ainda usa localStorage. Ao gravar um lote, o renderer reaplica apenas os campos pendentes sobre o estado mais recente. Isso protege o caso de gravações intercaladas do teste. Não há transação distribuída entre processos que gravem no mesmo instante. O aplicativo mantém uma janela principal por instância.
- O CSV usa detecção simples entre vírgula, tabulação e ponto e vírgula na primeira linha. A leitura se limita a 256 KiB, 200 linhas, 32 colunas e 2.048 caracteres por célula. Não há inferência confiável para todo dialeto CSV. JSON preserva o texto original, inclusive chaves repetidas e números extensos. Prévia truncada não permite concluir validade do documento completo.
- A implementação mantém os três botões de largura visíveis e o reset em um clique. No PDF em estudo, ajustar à largura tem uma ação distinta. O controle de câmera do quadro lateral é local. Não há uma segunda barra de zoom do quadro principal.
- Para incluir um leitor, registrar a classificação, a rota de carregamento tardio e as capacidades. Aproveitar DocumentSurface e fornecer DocumentZoom se o motor tiver escala própria. Leitores simples entram no registro de viewers.jsx sem alterar main.jsx. A composição dos editores complexos ainda passa por main.jsx. O catálogo não é um sistema de plugins.

## Validação de uso

A matriz inclui Markdown, notebook, PDF, HTML, LaTeX, Excalidraw, Canvas legado, três layouts de quadro, DOC, DOCX, SVG, TXT, CSV, JSON e extensão desconhecida. Resoluções de 780 × 540, 1024 × 768, 1280 × 840, 1440 × 900 e 1920 × 1080. Na verificação prolongada, cada troca conferiu uma única escala principal, ausência de laser ativo e largura esperada.

O ensaio de pressão abriu 2, 20 e 30 notas por perfil. Para cada condição, mediu 30 trocas entre duas notas até observar o título e o conteúdo no próximo frame. O p95 variou de 9,2 a 12,3 ms. Com quatro processos e 30 abas cada, ficou em 9,4 ms. O ensaio usa cliques programáticos e mede um percurso mais curto que o benchmark completo. Os outros processos estavam abertos, sem execução simultânea de notebooks. Esses resultados não demonstram ausência de travamentos em todo cenário.

Acessibilidade foi testada por teclado, foco visível, rótulos dos controles, teclas de escala, início e saída do laser e movimento por setas em inglês, tema escuro e movimento reduzido. O teste revelou que um notebook inválido tentava calcular a posição de uma folha inexistente. A correção separou o contêiner de erro do leitor virtualizado.

## Como repetir

A partir da raiz do projeto, com o pacote já gerado e o compilador incluído, execute os testes separadamente para evitar disputa de foco. O ensaio completo alterna a janela do perfil de teste para tela cheia.

```sh
export SOLARIS_BINARY="$PWD/release/Solaris-darwin-arm64/Solaris.app/Contents/MacOS/Solaris"
npm test
node tests/document-tools.mjs
SOLARIS_FULL_QA=1 node tests/document-tools.mjs
node tests/tool-accessibility.mjs
node tests/concurrent-profiles.mjs
node tests/notebook-laser.mjs
node tests/notebook-width.mjs
node tests/sidebar-pdf.mjs
node tests/desktop.mjs
node tests/annotation-tools.mjs
node tests/latex-zoom.mjs
node tests/study.mjs
node tests/free-canvas.mjs
node tests/board-gestures.mjs
node design-plans/validacao/desempenho.mjs --full --only notes,heavy,mixed
```

Para uma comparação pareada, definir SOLARIS_REFERENCE com o caminho absoluto do executável anterior e SOLARIS_REFERENCE_COMMIT com o hash da referência. Manter a instalação anterior em cópia separada. Se houver perda de conteúdo, comando duplicado ou regressão confirmada, fechar normalmente, preservar os dados recentes e restaurar apenas o pacote anterior. A versão anterior ignora preferências novas. Não sobrescrever o acervo com cópias de documentos antigos.

## Resultado de desempenho

Comparação de pacotes, grupo completo de 30 medidas após aquecimento por operação, 100 na rajada de digitação. A tabela registra a terceira rodada de notes e heavy, também com mixed. Ela mede o candidato anterior à extração final do classificador e dos carregadores. P95 é o valor abaixo do qual ficam aproximadamente 95% dos tempos.

|Operação|Mediana anterior → nova (ms)|P95 anterior → novo (ms)|
|---|---:|---:|
|Criar uma nota|22,45 → 22,75|23,0 → 26,3|
|Salvar manualmente até leitura no disco|3,39 → 3,46|4,23 → 5,20|
|Salvar automaticamente, incluindo a espera|208,6 → 208,4|210,8 → 213,3|
|Trocar entre 20 abas|22,70 → 22,45|23,0 → 22,9|
|Notebook pesado aquecido|43,10 → 41,45|45,1 → 45,7|
|PDF na sequência mista|24,25 → 23,80|25,4 → 25,4|
|Quadro na sequência mista|28,95 → 30,45|31,8 → 33,6|
|Desenho na sequência mista|37,30 → 39,05|39,1 → 42,6|
|Digitação rápida|4,55 → 9,15|11,8 → 11,6|

O arquivo JS de entrada passou de 569.207 para 583.714 bytes (+2,55%). Isso mede o principal arquivo empacotado, não toda a memória ou o JS executado. O p95 do desenho aumentou 3,5 ms nesta rodada. Os tempos de criação e de digitação também variaram entre execuções. A mediana do notebook melhorou, mas a mediana de algumas operações aumentou. Não há base para prometer ganho geral de velocidade.

Nas duas repetições isoladas da digitação rápida, a mediana passou de 5,30 para 4,40 ms e de 4,30 para 6,65 ms. O p95 passou de 11,7 para 5,0 ms e de 5,7 para 11,6 ms, respectivamente. Os resultados não sustentam uma melhoria repetível. A mediana de criação permaneceu próxima de 22–23 ms.

Após compartilhar a classificação de extensões entre desktop e interface e registrar os leitores de anexo em viewers.jsx, gerei o pacote novamente. A checagem final de três amostras por operação encontrou medianas de 22,8 ms na criação, 3,43 ms na gravação manual, 208,9 ms na automática, 22,8 ms na troca com 20 abas e 47,9 ms no notebook pesado. O roteiro não identificou falha funcional. O SHA-256 do app.asar é `cb5d97341518d5049d2203e7dfb1f6fd073b9590d959180745eaaf70b4f61f5e`. Passaram 78 testes unitários. Os testes de interface no pacote final incluíram document-tools, tool-accessibility, desktop, notebook-laser, free-canvas e sidebar-pdf. O restante da bateria foi distribuído pelas etapas de desenvolvimento e pelos candidatos anteriores.

## Qualidade e limites das notas

O plano da auditoria atribui cinco verificações de 0, 1 ou 2 pontos por categoria. A tabela aplica a mesma escala à amostra e identifica o que falta para uma avaliação integral. **2** significa que a verificação passou no recorte, **1** indica cobertura parcial ou comportamento ainda heterogêneo e **0** indica ausência. Um resultado de 10 na amostra não certifica o produto inteiro. As verificações novas explicitam o escopo dos controles avaliados. A comparação com o diagnóstico anterior é indicativa.

|Categoria|Antes|Amostra 0.4.46|Verificações na ordem dos pontos|
|---|---:|---|---|
|Consistência visual|5|10 · 22222|Paleta da barra, ícones, grupo de escala, posição e nome da largura|
|Organização das ferramentas|5|9 · 21222|Ações de arquivo, tratamento contextual ainda particular do canvas, laser, grupo por alvo e barra|
|Organização dos menus|6|9 · 22122|Preferências agrupadas, prévia do estúdio, restauração parcial por escopo, identificação da nota e largura comum|
|Usabilidade|6|9 · 22212|Abrir, recuperar zoom, ampliar, indicação de edição parcial nos motores e apontar|
|Previsibilidade|5|10 · 22222|Retomar zoom MD, retomar largura NB, posição ao editar PDF, reset global e largura distinta de tela cheia|
|Eficiência das interações|6|10 · 22222|Laser, largura NB, largura MD, Finder sem repetição e reset em uma ação na barra padrão|
|Reutilização de código|7|9 · 22212|Zoom, laser, anotação, gesto especializado por motor e atalho de laser único|
|Arquitetura de componentes|6|9 · 22221|Visualizadores separados, carregamento tardio, estado local, comandos comuns e capacidades parciais|
|Manutenibilidade|5|10 · 22222|Testes, controle de escala, estado de visão, atalhos globais e classificador único de extensões|
|Escalabilidade|5|9 · 22221|Fallback, prévia tardia, composição, inclusão de leitor de anexo sem alterar main.jsx e registro parcial de ações específicas|
|Performance|8|9 · 22221|Medianas de troca, notebook e salvamento dentro das metas, descarte do laser e custo variável em trocas mistas|
|Responsividade|6|9 · 22212|Word e notebook em 780 px, compactação do cabeçalho, cobertura parcial de boxes e área útil do PDF|
|Acessibilidade|6|9 · 22122|Nomes, estado pressionado, teclado testado parcialmente nos motores, tamanho de alvo global e reset inequívoco|
|Experiência geral|6|9 · 22221|Reabertura MD e NB, ferramentas, atalhos e contexto especializado dos painéis|

**Para fechar a meta individual acima de 9,5** ainda é preciso avaliar descoberta e tempo de tarefa com usuários habituais e novos, operação real por VoiceOver, contraste em personalizações e uso prolongado com células executando e edições concorrentes. A cobertura automatizada não inclui tudo isso. Na arquitetura, ainda há trabalho para levar comandos específicos e a escolha de visualizador por completo ao catálogo sem prejudicar o carregamento tardio. O teste de perfis separados não cobre gravações simultâneas no mesmo arquivo. O plano de reversão é por pacote. Não há uma chave individual para reativar cada implementação antiga.
