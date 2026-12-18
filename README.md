# Helpdesk Autofill

Extensão de navegador (Chrome/Edge) para o helpdesk no Acelerato. Lê o ticket aberto na tela e preenche os comentários sozinha.

- Abre o **comentário privado** com o resumo do relato do cliente (organização, contato e descrição).
- Depois que o privado é enviado, abre o **comentário público** no padrão "Bom dia! / Conforme atendimento, ... / Atte.".
- O envio é sempre manual: nada é enviado sem o seu clique.
- Grátis: não usa API paga. Se o Chrome tiver a IA local (Gemini Nano), usa ela de forma opcional.

## Instalar

1. Baixe ou clone este repositório.
2. Abra `chrome://extensions`, ligue o **Modo do desenvolvedor** e clique em **Carregar sem compactação**, escolhendo esta pasta.
3. Fixe o ícone **H** na barra.

## Usar

Com o ticket aberto, clique no **H** (ou use `Alt+Shift+H`). Detalhes em [LEIA-ME.txt](LEIA-ME.txt).

## Arquivos

| Arquivo | Função |
|---|---|
| `manifest.json` | Configuração da extensão (Manifest V3) |
| `background.js` | Injeta o painel na aba quando você clica no ícone |
| `content.js` | Lê o ticket, gera os textos e preenche os editores do Acelerato |
| `defaults.js` | Modelos padrão dos comentários e frases rápidas |
| `options.html` / `options.js` | Página de opções (modelos, frases, IA local) |
