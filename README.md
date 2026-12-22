# Helpdesk Autofill

Extensão de navegador (Chrome/Edge) para o helpdesk no Acelerato. Lê o ticket aberto na tela e preenche os comentários sozinha.

- Abre um **apontamento** com um resumo escrito por IA e o horário da ligação lido na lista de Chamadas do GoTo.
- Em seguida, pelo botão "Abrir público", preenche o **comentário público** no padrão "Bom dia! / Conforme atendimento, ... / Atte.".
- O envio é sempre manual: nada é enviado sem o seu clique.
- Usa a IA da Groq, com chave do plano gratuito. Sem chave, usa modelos fixos de texto.
- Com a IA ligada, o texto do ticket é enviado à Groq quando você clica no H.

## Instalar

1. Baixe ou clone este repositório.
2. Abra `chrome://extensions`, ligue o **Modo do desenvolvedor** e clique em **Carregar sem compactação**, escolhendo esta pasta.
3. Fixe o ícone **H** na barra.

## Ligar a IA

1. Crie uma chave em https://console.groq.com/keys.
2. No painel da extensão, clique em **Opções**, cole a chave e clique em **Salvar e testar a IA**.

A chave fica só no navegador. Nunca coloque a chave no código.

## Usar

Com o ticket aberto, clique no **H** (ou use `Alt+Shift+H`). Detalhes em [LEIA-ME.txt](LEIA-ME.txt).

## Arquivos

| Arquivo | Função |
|---|---|
| `manifest.json` | Configuração da extensão (Manifest V3) |
| `background.js` | Injeta o painel, chama a IA (instruções ficam aqui) e lê as ligações do GoTo |
| `content.js` | Lê o ticket, monta os textos e preenche os editores do Acelerato |
| `defaults.js` | Modelos padrão dos comentários e frases rápidas |
| `options.html` / `options.js` | Página de opções (chave da IA, modelos, frases) |
