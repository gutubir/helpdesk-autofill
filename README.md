# Helpdesk Autofill

Extensão de navegador (Chrome/Edge) para o helpdesk no Acelerato. A partir de uma frase, cria o ticket e os comentários do atendimento.

- A IA escreve título, descrição, **comentário interno** e **comentário público**.
- Tudo é revisado em uma tela só e gravado pela [API oficial do Acelerato](https://api.acelerato.com) com um clique.
- Lê a hora e a duração da ligação pela API do GoTo Connect (ou na lista de Chamadas aberta) e calcula início e término do apontamento. A API não cria apontamentos, então ele é lançado no ticket.
- No mesmo clique, depois dos comentários, move o ticket para "Em atendimento" (configurável). Só avança, nunca volta etapa.
- Guarda cada atendimento no navegador e copia os casos novos, já formatados, para alimentar a base de conhecimento.
- Nada é gravado sem o seu clique.
- Usa a IA da Groq, com chave do plano gratuito. Sem chave, usa modelos fixos de texto.
- O que você escreve e os dados do ticket são enviados à Groq para gerar os textos.

## Instalar

1. Baixe ou clone este repositório.
2. Abra `chrome://extensions`, ligue o **Modo do desenvolvedor** e clique em **Carregar sem compactação**, escolhendo esta pasta.
3. Fixe o ícone **H** na barra.

## Ligar a IA

1. Crie uma chave em https://console.groq.com/keys.
2. No painel da extensão, clique em **Opções**, cole a chave e clique em **Salvar e testar a IA**.

A chave fica só no navegador. Nunca coloque a chave no código.

## Ligar o Acelerato

Em **Opções**, preencha o e-mail e o token de API do seu usuário e clique em **Salvar e testar o Acelerato**. O token fica só no navegador. Sem ele, a extensão usa o painel antigo, que preenche a página do ticket.

## Usar

Clique no **H** (ou use `Alt+Shift+H`). Detalhes em [LEIA-ME.txt](LEIA-ME.txt).

## Arquivos

| Arquivo | Função |
|---|---|
| `manifest.json` | Configuração da extensão (Manifest V3) |
| `atendimento.html` / `atendimento.js` | Tela de novo atendimento |
| `api.js` | Acesso à API do Acelerato |
| `base.js` | Casos guardados para a base de conhecimento |
| `goto.js` | Lê as ligações de hoje pela API do GoTo Connect |
| `background.js` | Abre a tela ou o painel, chama a IA (instruções ficam aqui) e lê as ligações do GoTo |
| `content.js` | Painel antigo: lê o ticket, monta os textos e preenche os editores do Acelerato |
| `defaults.js` | Modelos padrão dos comentários e frases rápidas |
| `options.html` / `options.js` | Página de opções (token do Acelerato, chave da IA, modelos, frases) |
