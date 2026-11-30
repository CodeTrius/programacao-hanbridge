# Validação — 12 de outubro de 2026

## Versão 0.2.0 — correções de velocidade, interrupção e painel

- **12 testes automatizados do tradutor aprovados**: inclui associação de resultados por lote, resposta sem alteração, cache de nomes, limite de três consultas simultâneas e repetição individual quando os separadores são alterados, reordenados, duplicados ou omitidos.
- **33 verificações em Firefox real aprovadas**: incluem fechamento do painel durante a tradução e após erro, permanência do painel oculto na conclusão, reabertura explícita, tradução e restauração com painel fechado, comentários sintéticos em elementos semelhantes aos do YouTube, nome mantido no original e trecho inválido sem interromper os comentários seguintes.
- O teste com comentários e falhas controladas utiliza respostas sintéticas para reproduzir exatamente as condições relatadas. Os testes de página, seleção e menu também consultam o Google real. Não foi utilizado o perfil pessoal nem um vídeo real do YouTube.
- **Serviço real:** seis frases sintéticas foram traduzidas em **uma consulta**, preservando a correspondência de todas as respostas, sem repetição individual. Resultado: `test-results/live-batch.json`.
- **Latência simulada:** 36 comentários curtos passaram de **36 consultas** na referência sem agrupamento para **3 consultas** com agrupamento. Este teste controlado mede o mecanismo; não é uma promessa de velocidade no YouTube. Resultado: `test-results/batching-benchmark.json`.
- As capturas e `test-results/firefox-results.json` correspondem à versão 0.2.0. O ZIP anterior permanece disponível, e o novo pacote é gerado separadamente com o número 0.2.0.

## Registro anterior — versão 0.1.0

- Node.js 24.19.0: **8 testes automatizados aprovados** para divisão de Unicode, idiomas fixos, deduplicação, cache, limite de concorrência, erros HTTP, falha de rede, timeout, entradas inválidas e resposta como texto.
- Firefox **157.0.1**, Selenium **4.51.0**, geckodriver **0.37.1**, perfil temporário independente: **22 verificações de integração aprovadas**.
- O Firefox carregou o manifest de produção como extensão temporária.
- Consulta real ao serviço: `我想学习中文。` → `I want to learn Chinese.`
- A interface traduziu uma palavra digitada.
- Página local sintética traduzida de chinês simplificado e tradicional para inglês.
- Menu real de botão direito validado em uma aba nova sem concessão prévia de `activeTab` pelo teste; a ação traduziu a página.
- Tradução de seleção em painel, restauração do original e conteúdo novo validada.
- Campos de formulário, texto editável, código, conteúdo oculto e texto em inglês preservados; links e espaços externos preservados.
- Restauração preservou alteração de texto feita posteriormente pelo site.
- Página interna restrita retornou mensagem de erro explícita.

Os resultados detalhados estão em `test-results/firefox-results.json`; as capturas de tela estão na mesma pasta. O perfil pessoal do Firefox e o TWP instalado nele não foram examinados nem alterados. Nenhum conteúdo real de navegação foi usado nos testes. As traduções externas usaram somente frases sintéticas.

Esses testes não comprovam funcionamento em todo site, nem estabilidade futura do serviço público do Google. Não há OCR, tradução de iframes ou assinatura da Mozilla nesta versão.
