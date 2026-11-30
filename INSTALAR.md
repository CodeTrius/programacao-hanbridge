# Instalar o HanBridge no seu Firefox

**Versão de teste 0.2 — tradução mais rápida e painel que pode ficar fechado.**

## Atualizar a versão que você já instalou

1. Abra `about:debugging#/runtime/this-firefox` no Firefox.
2. Na extensão **HanBridge** antiga, clique em **Remover**.
3. Clique em **Carregar extensão temporária…** e escolha o ZIP **0.2.0** indicado abaixo.
4. **Recarregue a aba do YouTube com F5** antes de traduzir novamente. Isso remove o código e o painel da versão antiga daquela página.

Se você instalou diretamente pelo `extension/manifest.json`, pode usar **Recarregar** no lugar dos passos 2 e 3, seguido de **F5 na página**.

## Instalar pela primeira vez

1. No **Firefox**, copie este endereço para a barra de endereços e pressione Enter:

   `about:debugging#/runtime/this-firefox`

2. Clique em **Carregar extensão temporária…**. Se o Firefox estiver em inglês, será **Load Temporary Add-on…**.

3. Na janela de arquivos, cole este caminho no campo de nome do arquivo e clique em Abrir:

   `C:\Users\Kirlian\Documents\ChatGPT\OUTROS\hanbridge\dist\hanbridge-firefox-0.2.0.zip`

   Não precisa extrair o ZIP. Outra opção é escolher o arquivo `manifest.json` dentro da pasta `hanbridge\extension`.

4. Abra uma página que tenha texto em chinês. Clique com o botão direito e escolha **Traduzir página: chinês → inglês**. Os comandos podem aparecer agrupados no submenu **HanBridge**.

5. Para traduzir só uma palavra ou frase, selecione o texto antes, clique com o botão direito e escolha **Traduzir seleção para inglês**.

## Se não aparecer a tradução

Abra o ícone de extensões (a peça de quebra-cabeça) e clique em **HanBridge**. Use **Testar conexão com o tradutor**. O resultado ou o erro aparecerá ali. Há também um campo para colar palavras em chinês.

Para testar sem interferência de outro tradutor, mantenha somente um tradutor ativo na página e recarregue-a antes de usar o HanBridge.

## O painel pode ficar fechado

Clique no **×**. A janela desaparece e a tradução continua, sem reabrir o painel a cada atualização. Para consultar o andamento ou ativar a tradução de novos comentários, use **botão direito → Mostrar painel · HanBridge**. Para interromper sem abrir a janela, use **Parar tradução · HanBridge**. A restauração do texto também funciona pelo botão direito com o painel fechado.

Nomes e termos que o Google devolver sem alteração agora são mantidos no original, sem interromper o restante da página. Consultas de trechos curtos são agrupadas para reduzir o tempo de espera; a velocidade final depende da conexão e do serviço.

## O que você precisa saber

- A instalação é **temporária**: ao reiniciar o Firefox, repita os passos 1 a 3. Para instalar permanentemente, a extensão precisa ser assinada pela Mozilla; esta versão ainda não foi assinada. Não altere a verificação de assinaturas do Firefox.
- A extensão é própria; a tradução online é feita pelo **Google**. Os textos que você mandar traduzir são enviados ao serviço. Esta versão não pede conta nem chave de API, mas depende de uma interface do Google sem garantia de estabilidade.
- Funciona com texto da página principal. Não traduz palavras dentro de **imagens, PDFs ou quadros incorporados**.
- Use **Restaurar texto original** no botão direito ou no painel para desfazer a tradução.

Testada em uma sessão isolada do Firefox 157.0.1, com traduções reais de chinês simplificado e tradicional para inglês, seleção, restauração e o menu do botão direito. Isso não identifica a causa da falha do TWP no seu perfil.

[Orientações oficiais da Mozilla sobre instalação temporária](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/).
