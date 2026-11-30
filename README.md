# HanBridge — Chinês → Inglês para Firefox

Extensão própria com tradução da página e da seleção pelo menu do botão direito. Idiomas fixos, restauração do original e diagnóstico de conexão. Interface em português; traduções em inglês.

## Versão 0.2.0

- Trechos curtos são agrupados em consultas de até 12 itens, com limite de tamanho e até 3 consultas simultâneas. Marcadores únicos são validados antes de atribuir os resultados; se o serviço alterar os separadores, a extensão repete individualmente sem adivinhar a associação entre os textos.
- Nomes e termos devolvidos sem alteração são preservados e não interrompem o restante da tradução. São lembrados para evitar consultas repetidas na observação dinâmica.
- O botão × oculta realmente o painel e atualizações não o reabrem. Os comandos **Mostrar painel** e **Parar tradução** ficam no menu do botão direito.
- O acompanhamento de novos textos ignora alterações sem caracteres chineses e usa um intervalo que não é continuamente adiado em páginas movimentadas.
- Após atualizar a extensão, **recarregue as abas abertas** para descartar o código da versão anterior. Veja `INSTALAR.md`.

## Instalar para testar

1. Abra o Firefox 140 ou posterior.
2. Digite `about:debugging#/runtime/this-firefox` na barra de endereço.
3. Clique em **Carregar extensão temporária…** / **Load Temporary Add-on…**.
4. Selecione `extension/manifest.json` desta pasta, ou o ZIP fornecido em `dist`.
5. Abra uma página com texto chinês, clique com o botão direito e escolha **Traduzir página: chinês → inglês**. Para uma palavra, selecione-a antes e escolha **Traduzir seleção para inglês**. Os comandos podem estar agrupados no submenu HanBridge.

Essa instalação é removida quando o Firefox é reiniciado. Para uso permanente em Firefox comum, é necessária assinatura pela Mozilla. O pacote ainda não foi assinado ou publicado. Não é preciso desativar a verificação de assinaturas. [Documentação oficial](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/).

## Serviço e limitações

Usa a interface pública `translate.googleapis.com/translate_a/single`, com `sl=zh-CN` e `tl=en`, sem chave nem cobrança configurada. Esta interface não é a API comercial documentada do Google Cloud e pode mudar, limitar consultas ou ficar indisponível. A extensão é própria, mas o motor de tradução é externo. Ela não promete corrigir bloqueios de rede ou do provedor que também afetem outros tradutores.

Tradução da página: percorre o texto elegível do documento principal preservando os elementos HTML, os links, os eventos e o texto original em memória. Não inclui imagens/OCR, PDFs, iframes, Shadow DOM, conteúdo oculto, campos editáveis e blocos de código. Textos carregados posteriormente podem ser traduzidos com a opção do painel. Frases divididas entre elementos HTML são traduzidas por fragmento e podem perder contexto. Caracteres Han em textos japoneses também seriam tratados como chinês; use em páginas chinesas.

Traduções em andamento podem terminar após Parar, mas não são aplicadas. Restaurar não sobrescreve alterações posteriores feitas pelo site. Recarregar a página restaura o estado fornecido pelo site.

## Privacidade

Somente depois de uma ação do usuário, os trechos correspondentes são enviados ao Google por HTTPS. A tradução de página inclui conteúdo elegível já carregado, inclusive fora da área visível da tela. Não envia cookies, campos de formulário, URL da página nem histórico. O serviço recebe os textos e o IP. Há cache limitado em memória, sem armazenamento persistente e sem telemetria. Permissões: `activeTab`, `scripting`, `contextMenus` e somente o host do tradutor. A transmissão de conteúdo é declarada no manifest do Firefox.

## Arquivos

- `extension/`: código completo carregável pelo Firefox, sem compilação nem dependências.
- `extension/help.html`: guia de uso e privacidade.
- `tests/translator.test.cjs`: testes do cliente de tradução, respostas inválidas, limites, timeout, concorrência e Unicode.
- `tests/firefox_smoke.py`: integração em Firefox real, em perfil temporário, com frases sintéticas e serviço online.
- `tests/fixture.html`: página local de teste.
- `tests/batching-benchmark.cjs`: comparação de consultas com latência simulada.
- `tests/live-batch.cjs`: teste opcional de agrupamento com frases sintéticas e serviço real.
- `dist/`: pacote ZIP para carregar temporariamente ou enviar futuramente para assinatura.

## Verificação

Na pasta deste projeto: `node --test tests/translator.test.cjs`.

O teste de integração requer Python, Selenium, geckodriver e Firefox. Na estrutura deste workspace, Selenium foi instalado separadamente em `../.deps/hanbridge-test`. Execute `python tests/firefox_smoke.py`. Ele cria seu próprio perfil, não abre nem altera o perfil pessoal do Firefox e envia somente frases sintéticas. Resultados ficam em `test-results/`.

## Referências de implementação

- [Mozilla: execução de scripts e permissão activeTab](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/scripting/executeScript)
- [Mozilla: declaração de transmissão de dados](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/browser_specific_settings)
- [Mozilla: scripts de background](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background)
