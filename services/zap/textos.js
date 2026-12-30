// textos do cliente: portugues pra numero do brasil (+55), espanhol pro resto
const n = (v, d = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: Math.max(d, 2) });
// cliente ve 2 casas, arredondado pro lado dele: bob->brl divide (sobe), brl->bob multiplica (desce)
const taxa = (v, recebe) => ((recebe === 'BOB' ? Math.ceil : Math.floor)(Number(v) * 100 - 1e-9 * (recebe === 'BOB' ? 1 : -1)) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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
  trocar: { botao: 'Cambiar monto', pagou: '¿Ya pagó el código Pix anterior?', nao: 'No, cambiar monto', naoCancelar: 'No, cancelar', sim: 'Sí, ya pagué', naoPague: '⚠️ El código anterior ya no vale: *no lo pague*.' },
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
  revisao: () => 'Recibimos su pedido. Un asesor lo está revisando y le avisamos por aquí.',
  pagarQr: (p) => `Pague *${p.envia}* con este QR desde la app de su banco.\nVálido por ${p.min} minutos. Le aviso apenas llegue.`,
  pagarPix: (p) => `Pague *${p.envia}* por Pix con el código de abajo (copia e cola).\nVálido por ${p.min} minutos. Le aviso apenas llegue.`,
  prazoPix: () => `El plazo de su pedido terminó. Si todavía no pagó, *no pague ese código*. Si ya pagó, estamos verificando y le avisamos por aquí.`,
  recebido: (p) => `✅ Recibí su pago. Ya le estoy enviando *${p.recebe}*.`,
  concluido: (p) => `Listo, ya le envié *${p.recebe}* 👌\nGracias por confiar en Don Juan.`,
  comprovante: 'Aquí está tu comprobante del Pix enviado. ¡Gracias por confiar en Don Juan! 🎉',
  ordem: 'Aquí está el comprobante de tu orden de cambio, con la cotización del mercado. ¡Gracias por confiar en Don Juan! 🎉',
  cambio: 'Listo, ya le envié sus reales 👌 Aquí tiene el comprobante de su cambio. Gracias por confiar en Don Juan.',
  bancoBob: 'Aquí está el comprobante del banco de los bolivianos que le enviamos. 🏦',
  cambioBob: 'Listo, ya le envié sus bolivianos 👌 Aquí tiene el comprobante de su cambio. Gracias por confiar en Don Juan.',
  cancelado: () => 'Su pedido fue cancelado.',
  venceu: 'Su pedido venció. Escríbanos cuando quiera hacer otro cambio.',
  soTexto: 'Por ahora solo leo texto y fotos. Escríbame su mensaje, o toque el botón para hablar con una persona.',
  deNada: '¡A la orden! 🤝 Cuando quiera hacer otro cambio, escriba *menu*.',
  expirado: () => `Su pedido venció sin pago. No pague ese QR. Escríbanos cuando quiera hacer otro cambio.`,
  aberto: (id, s) => `Usted ya tiene un pedido en curso: ${s}.`,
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
  trocar: { botao: 'Mudar valor', pagou: 'Você já pagou o código Pix anterior?', nao: 'Não, mudar valor', naoCancelar: 'Não, cancelar', sim: 'Sim, já paguei', naoPague: '⚠️ O código anterior não vale mais: *não pague ele*.' },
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
  revisao: () => 'Recebemos seu pedido. Um atendente está conferindo e avisamos por aqui.',
  pagarQr: (p) => `Pague *${p.envia}* com este QR no app do seu banco.\nVálido por ${p.min} minutos. Aviso assim que chegar.`,
  pagarPix: (p) => `Pague *${p.envia}* por Pix com o código abaixo (copia e cola).\nVálido por ${p.min} minutos. Aviso assim que chegar.`,
  prazoPix: () => `O prazo do seu pedido acabou. Se ainda não pagou, *não pague esse código*. Se já pagou, estamos conferindo e avisamos por aqui.`,
  recebido: (p) => `✅ Recebi seu pagamento. Já estou enviando *${p.recebe}*.`,
  concluido: (p) => `Pronto, já enviei *${p.recebe}* 👌\nObrigado por confiar na Don Juan.`,
  comprovante: 'Aqui está o comprovante do Pix enviado. Obrigado por confiar na Don Juan! 🎉',
  ordem: 'Aqui está o comprovante da sua ordem de câmbio, com a cotação de mercado. Obrigado por confiar na Don Juan! 🎉',
  cambio: 'Pronto, já enviei seus reais 👌 Aqui está o comprovante do seu câmbio. Obrigado por confiar na Don Juan.',
  bancoBob: 'Aqui está o comprovante do banco dos bolivianos que enviamos. 🏦',
  cambioBob: 'Pronto, já enviei seus bolivianos 👌 Aqui está o comprovante do seu câmbio. Obrigado por confiar na Don Juan.',
  cancelado: () => 'Seu pedido foi cancelado.',
  venceu: 'Seu pedido venceu. Escreva quando quiser fazer outro câmbio.',
  soTexto: 'Por enquanto só leio texto e fotos. Escreva sua mensagem, ou toque no botão para falar com uma pessoa.',
  deNada: 'Por nada! 🤝 Quando quiser fazer outro câmbio, escreva *menu*.',
  expirado: () => `Seu pedido venceu sem pagamento. Não pague esse QR. Escreva quando quiser fazer outro câmbio.`,
  aberto: (id, s) => `Você já tem um pedido em andamento: ${s}.`,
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
  return { id: p.id, envia: dinheiro(v[manda], manda), recebe: dinheiro(v[sai], sai), taxa: taxa(p.taxa, p.recebe) };
}

module.exports = { de, resumo, periodo, dinheiro, taxa, brasil };
