// textos do cliente: portugues pra numero do brasil (+55), espanhol pro resto
const n = (v, d = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: Math.max(d, 2) });
const taxa = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const dinheiro = (v, m) => `${m === 'BRL' ? 'R$' : 'Bs'} ${n(v)}`;

const brasil = (c) => String(c.telefone || '').startsWith('55');

// 0 manha, 1 tarde, 2 noite, na hora de sao paulo ou da bolivia
function periodo(c, agora = new Date()) {
  const timeZone = brasil(c) ? 'America/Sao_Paulo' : 'America/La_Paz';
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(agora));
  return h >= 5 && h < 12 ? 0 : h >= 12 && h < 19 ? 1 : 2;
}

const ES = {
  ola: (c, nome) => `${['¡Buenos días', '¡Buenas tardes', '¡Buenas noches'][periodo(c)]}${nome ? `, ${nome}` : ''}! 👋\nSoy el asistente de *Don Juan*.\n\n¿Le gustaría hacer algún cambio?`,
  humano: 'Hablar con asesor',
  quanto: (m) => `¿Cuántos *${m === 'BRL' ? 'reales' : 'bolivianos'}* va a enviar?\nEscriba solo el monto. Ej.: 500`,
  valorRuim: 'No entendí el monto. Escriba solo el número. Ej.: 500',
  limite: (max) => `Para montos desde ${max} le atiende un asesor.`,
  cotacao: (p) => `💱 Usted envía *${p.envia}*\n✅ Usted recibe *${p.recebe}*\nCambio: ${p.taxa}\n\n¿Confirmamos?`,
  confirmar: 'Confirmar', outro: 'Otro monto', cancelar: 'Cancelar', nova: 'Otro destino',
  destinoSalvo: (d) => `¿Enviamos el dinero al mismo destino de la última vez?\n${d}`, mesmo: 'Sí, al mismo',
  destino: { BOB: '¿A qué *clave Pix* enviamos sus reales?\nEscríbala aquí (e-mail, celular con +55, clave aleatoria o CPF) o mande la *foto del QR Pix*.', BRL: '¿Dónde quiere recibir sus bolivianos?\nMande aquí la *foto del QR de cobro* de su banco, o escriba banco, cuenta y titular en un solo mensaje.' },
  cred: {
    ola: (nome, saldo) => `Buenas${nome ? `, ${nome}` : ''} 🤵\nSu saldo actualmente es: *${saldo}*.\n\nMándeme el Pix (foto del QR, copia e cola o la clave) y procedo a hacer el pago.`,
    cuanto: '¿Cuánto le envío, en reales?', noAlcanza: (s) => `Su saldo actual es *${s}* y no alcanza para ese monto. ¿Cuánto le envío?`,
    confirma: (v, d, r) => `Enviaré *${v}* a:\n*${d}*\n\nSu saldo quedará en *${r}*. ¿Procedo?`, si: 'Sí, proceda', no: 'Cancelar', cancelado: 'Listo, no envié nada. Cuando quiera, mándeme el Pix.',
    pagando: (v) => `Perfecto. Procedo con el pago de *${v}* y le aviso apenas salga ✅`, saldo: (s) => `Su saldo actualmente es: *${s}*.`,
    agotado: 'Su saldo se agotó. Ya le aviso a Don Juan para renovarlo.',
  },
  qrRuim: { ilegivel: 'No pude leer el QR. Mande una foto más nítida, de cerca, o escriba la clave Pix.', dinamico: 'Ese QR es de cobro con enlace, no trae la clave. Escríbanos la clave Pix del destinatario.', naopix: 'Ese QR no es un Pix. Mande el QR Pix o escriba la clave.', invalido: 'Ese QR Pix no es válido. Mande otra foto o escriba la clave.' },
  destinoRuim: { BOB: 'No reconocí esa clave Pix. Escríbala de nuevo, sola en el mensaje.', BRL: 'Mande la foto de su QR, o escriba banco, número de cuenta y titular en un solo mensaje.' },
  destinoCerto: (d) => `Vamos a enviar su dinero a:\n*${d}*\n\n¿Está correcto?`, certo: 'Sí, correcto', corrigir: 'Corregir', abrir: 'Indicar destino',
  revisao: (id) => `Recibimos su pedido *#${id}*. Un asesor lo está revisando y le avisamos por aquí.`,
  pagarQr: (p) => `*Pedido #${p.id}*\nPague *${p.envia}* con este QR desde la app de su banco.\nVálido por ${p.min} minutos. Le avisamos cuando llegue.`,
  pagarPix: (p) => `*Pedido #${p.id}*\nPague *${p.envia}* por Pix con el código de abajo (copia e cola).\nVálido por ${p.min} minutos. Le avisamos cuando llegue.`,
  prazoPix: (id) => `El plazo del pedido *#${id}* terminó. Si todavía no pagó, *no pague ese código*. Si ya pagó, estamos verificando y le avisamos por aquí.`,
  recebido: (p) => `✅ Recibimos su pago del pedido *#${p.id}*.\nEstamos enviando *${p.recebe}*.`,
  concluido: (p) => `🎉 ¡Listo! Enviamos *${p.recebe}* (pedido *#${p.id}*).\nGracias por confiar en Don Juan.`,
  comprovante: 'Aquí está tu comprobante del Pix enviado. ¡Gracias por confiar en Don Juan! 🎉',
  ordem: 'Aquí está el comprobante de tu orden de cambio, con la cotización del mercado. ¡Gracias por confiar en Don Juan! 🎉',
  cambio: 'Y aquí el comprobante del cambio, con los valores en BOB y BRL. ¡Gracias por confiar en Don Juan! 🎉',
  bancoBob: 'Aquí está el comprobante del banco de los bolivianos que le enviamos. 🏦',
  cambioBob: 'Aquí está el comprobante de su cambio: los reales que recibimos y los bolivianos que le enviamos. ¡Gracias por confiar en Don Juan! 🎉',
  cancelado: (id) => `El pedido *#${id}* fue cancelado.`,
  expirado: (id) => `El pedido *#${id}* venció sin pago. No pague ese QR. Escríbanos cuando quiera hacer otro cambio.`,
  aberto: (id, s) => `Usted ya tiene el pedido *#${id}*: ${s}.`,
  estados: { DESTINO: 'falta indicar el destino', REVISAO: 'en revisión', PAGAR: 'esperando su pago', RECEBIDO: 'pago recibido, enviando su dinero', PAGANDO: 'enviando su dinero', DIVERGENTE: 'un asesor lo está revisando' },
  chamando: 'Un asesor le escribirá por aquí. Para volver al menú, escriba *menu*.',
  erro: 'Tuvimos un problema. Un asesor ya fue avisado.',
};
const PT = {
  ola: (c, nome) => `${['Bom dia', 'Boa tarde', 'Boa noite'][periodo(c)]}${nome ? `, ${nome}` : ''}! 👋\nSou o assistente da *Don Juan*.\n\nGostaria de fazer algum câmbio?`,
  humano: 'Falar com atendente',
  quanto: (m) => `Quantos *${m === 'BRL' ? 'reais' : 'bolivianos'}* você vai enviar?\nEscreva só o valor. Ex.: 500`,
  valorRuim: 'Não entendi o valor. Escreva só o número. Ex.: 500',
  limite: (max) => `Para valores acima de ${max}, um atendente fala com você.`,
  cotacao: (p) => `💱 Você envia *${p.envia}*\n✅ Você recebe *${p.recebe}*\nCâmbio: ${p.taxa}\n\nConfirmamos?`,
  confirmar: 'Confirmar', outro: 'Outro valor', cancelar: 'Cancelar', nova: 'Outro destino',
  destinoSalvo: (d) => `Enviamos para o mesmo destino da última vez?\n${d}`, mesmo: 'Sim, o mesmo',
  destino: { BOB: 'Para qual *chave Pix* enviamos seus reais?\nEscreva aqui (e-mail, celular com +55, chave aleatória ou CPF) ou mande a *foto do QR Pix*.', BRL: 'Onde quer receber seus bolivianos?\nMande aqui a *foto do QR de cobrança* do seu banco, ou escreva banco, conta e titular em uma só mensagem.' },
  cred: {
    ola: (nome, saldo) => `Olá${nome ? `, ${nome}` : ''} 🤵\nSeu saldo atualmente é: *${saldo}*.\n\nMe mande o Pix (foto do QR, copia e cola ou a chave) que eu faço o pagamento.`,
    cuanto: 'Quanto eu envio, em reais?', noAlcanza: (s) => `Seu saldo atual é *${s}* e não dá para esse valor. Quanto eu envio?`,
    confirma: (v, d, r) => `Vou enviar *${v}* para:\n*${d}*\n\nSeu saldo fica em *${r}*. Posso fazer?`, si: 'Sim, pode fazer', no: 'Cancelar', cancelado: 'Pronto, não enviei nada. Quando quiser, me mande o Pix.',
    pagando: (v) => `Perfeito. Vou fazer o pagamento de *${v}* e aviso assim que sair ✅`, saldo: (s) => `Seu saldo atualmente é: *${s}*.`,
    agotado: 'Seu saldo acabou. Já avisei a Don Juan para renovar.',
  },
  qrRuim: { ilegivel: 'Não consegui ler o QR. Mande uma foto mais nítida, de perto, ou escreva a chave Pix.', dinamico: 'Esse QR é de cobrança com link, não traz a chave. Escreva a chave Pix de quem vai receber.', naopix: 'Esse QR não é de Pix. Mande o QR Pix ou escreva a chave.', invalido: 'Esse QR Pix não é válido. Mande outra foto ou escreva a chave.' },
  destinoRuim: { BOB: 'Não reconheci essa chave Pix. Escreva de novo, sozinha na mensagem.', BRL: 'Mande a foto do seu QR, ou escreva banco, número da conta e titular em uma só mensagem.' },
  destinoCerto: (d) => `Vamos enviar seu dinheiro para:\n*${d}*\n\nEstá certo?`, certo: 'Sim, está certo', corrigir: 'Corrigir', abrir: 'Informar destino',
  revisao: (id) => `Recebemos seu pedido *#${id}*. Um atendente está conferindo e avisamos por aqui.`,
  pagarQr: (p) => `*Pedido #${p.id}*\nPague *${p.envia}* com este QR no app do seu banco.\nVálido por ${p.min} minutos. Avisamos quando chegar.`,
  pagarPix: (p) => `*Pedido #${p.id}*\nPague *${p.envia}* por Pix com o código abaixo (copia e cola).\nVálido por ${p.min} minutos. Avisamos quando chegar.`,
  prazoPix: (id) => `O prazo do pedido *#${id}* acabou. Se ainda não pagou, *não pague esse código*. Se já pagou, estamos conferindo e avisamos por aqui.`,
  recebido: (p) => `✅ Recebemos seu pagamento do pedido *#${p.id}*.\nEstamos enviando *${p.recebe}*.`,
  concluido: (p) => `🎉 Pronto! Enviamos *${p.recebe}* (pedido *#${p.id}*).\nObrigado por confiar na Don Juan.`,
  comprovante: 'Aqui está o comprovante do Pix enviado. Obrigado por confiar na Don Juan! 🎉',
  ordem: 'Aqui está o comprovante da sua ordem de câmbio, com a cotação de mercado. Obrigado por confiar na Don Juan! 🎉',
  cambio: 'E aqui o comprovante do câmbio, com os valores em BOB e BRL. Obrigado por confiar na Don Juan! 🎉',
  bancoBob: 'Aqui está o comprovante do banco dos bolivianos que enviamos. 🏦',
  cambioBob: 'Aqui está o comprovante do seu câmbio: os reais que recebemos e os bolivianos que enviamos. Obrigado por confiar na Don Juan! 🎉',
  cancelado: (id) => `O pedido *#${id}* foi cancelado.`,
  expirado: (id) => `O pedido *#${id}* venceu sem pagamento. Não pague esse QR. Escreva quando quiser fazer outro câmbio.`,
  aberto: (id, s) => `Você já tem o pedido *#${id}*: ${s}.`,
  estados: { DESTINO: 'falta informar o destino', REVISAO: 'em conferência', PAGAR: 'esperando seu pagamento', RECEBIDO: 'pagamento recebido, enviando seu dinheiro', PAGANDO: 'enviando seu dinheiro', DIVERGENTE: 'um atendente está conferindo' },
  chamando: 'Um atendente vai te escrever por aqui. Para voltar ao menu, escreva *menu*.',
  erro: 'Tivemos um problema. Um atendente já foi avisado.',
};

const de = (c) => (brasil(c) ? PT : ES);

// valores do pedido ja escritos
function resumo(p) {
  const manda = p.recebe;
  const sai = manda === 'BOB' ? 'BRL' : 'BOB';
  const v = { BOB: p.bob, BRL: p.brl };
  return { id: p.id, envia: dinheiro(v[manda], manda), recebe: dinheiro(v[sai], sai), taxa: taxa(p.taxa) };
}

module.exports = { de, resumo, periodo, dinheiro, taxa, brasil };
