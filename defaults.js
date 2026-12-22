// Modelos padrão. Podem ser editados em Opções.
// Com a IA ligada, ela escreve o privado inteiro e a {tratativa_frase} do público.
// Campos: {saudacao} {numero} {titulo} {organizacao} {contato} {descricao}
//         {tratativa} (como digitada, com ponto final)
//         {tratativa_frase} (começa em minúscula e sem ponto, para "Conforme atendimento, ...")
// Linhas do tipo "Rótulo:" que ficarem vazias e parênteses vazios "()" são removidos.
self.HD_DEFAULTS = {
  modeloPrivado:
    "Cliente {contato} ({organizacao}) entrou em contato.\n\nRelato: {descricao}\n\nTratativa: {tratativa}",
  modeloPublico: "{saudacao}!\n\nConforme atendimento, {tratativa_frase}.\n\nAtte.",
  tratativas:
    "Orientado o procedimento na tela e o cliente conseguiu concluir.\n" +
    "Feito acesso remoto e ajustado o cadastro.\n" +
    "Tiradas as dúvidas do cliente sobre o processo.",
  modeloIA: "openai/gpt-oss-120b",
  privadoVia: "apontamento", // ou "comentario"
  tipoApontamento: "Suporte",
  aceleratoUrl: "https://deltacon.acelerato.com",
  // Etapas por onde o ticket passa ao finalizar, na ordem, e respostas dos campos da última.
  etapasFinais: "1.1. Em atendimento\nValidação solicitante",
  camposEtapa:
    "O cliente está Ciente sobre o Encerramento do Ticket? = Sim\n" +
    "Motivo conclusão = Deltacon\n" +
    "Lançou apontamento/Atuação = Sim",
  selPrivado: "",
  selPublico: ""
};
