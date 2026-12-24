// botoes zp: dos pedidos do whatsapp: ligar ao kyc, aprovar, recebi, enviar
const { Op } = require('sequelize');
const fmt = require('../format');
const { broadcast, broadcastPhoto } = require('../bot');
const { comprovanteCambioValores, serveValores } = require('../../receipt.cambio');
const pix = require('../pix');
const cambios = require('../../../api/cambios/cambios.service');
const { begin, end, ask, cancelRow, esc } = require('../flow/session');
const { checkLimits } = require('../flow/pix.ask');
const { pixConfirm } = require('../flow/pix.confirm');
const { keyCheck, showCode } = require('../flow/pix.check');
const contatos = require('../../zap/contatos');
const pedidos = require('../../zap/pedidos');
const avisos = require('./avisos');
const { codigoCerto } = require('../flow/codigo');

// escreveu o codigo depois de clicar em ligar
async function zapText(ctx, s, text) {
  if (s.step === 'totp') return codigoRobo(ctx, s, text);
  const k = /^\d{1,6}([.,]\d+)?$/.test(text) ? await contatos.porCodigo(text) : null;
  if (!k) return ask(ctx, '❌ Não achei esse código no KYC. Manda só o número, ex.: <code>3</code>', [cancelRow(s)]);
  end(ctx.chatId);
  const sim = { text: '✅ Sim, ligar', callback_data: `zp:lok:${s.data.contato}:${k.id}:${k.codigo}` };
  return ask(ctx, `É este?\n<b>${esc(showCode(k.codigo))} · ${esc(k.nome)}</b>\nKYC: ${esc(k.estado_kyc)}`, [[sim]]);
}

// robo acima de 200 usdt so com o authenticator
async function codigoRobo(ctx, s, text) {
  if (!(await codigoCerto(ctx, s, text))) return null;
  end(ctx.chatId);
  const p = await pedidos.Pedido.findByPk(s.data.pedido);
  if (!p || p.status !== 'RECEBIDO') return ctx.sendTo(ctx.chatId, 'Este pedido já andou.');
  return require('../../zap/robo').liberar(p, ctx.name);
}

async function ligar(ctx, answer, [contatoId, kycId, codigo]) {
  const c = await contatos.Contato.findByPk(Number(contatoId));
  const k = await contatos.porCodigo(codigo);
  if (!c || !k || k.id !== Number(kycId)) return answer('O cadastro mudou. Comece de novo.');
  await contatos.ligar(c, k, ctx.name);
  await answer('Ligado.');
  await broadcast(`🔗 ${avisos.quem(c)}\nLigado ao KYC por ${esc(ctx.name)}.`);
  const p = await pedidos.aberto(c);
  return p && p.status === 'REVISAO' ? avisos.cartao(p) : null; // agora da pra aprovar
}

// abre o cartao de confirmar do /pix ja preenchido (ainda pede o authenticator)
async function enviarPix(ctx, p) {
  const velho = p.pix_order_id && (await pix.PixOrder.findByPk(p.pix_order_id));
  const preso = velho && velho.status === 'SENDING' && Date.now() - new Date(velho.updatedAt) > 10 * 60000; // gowd nao respondeu
  if (velho && !preso && (['SENDING', 'SENT'].includes(velho.status) || (velho.status === 'AWAITING' && !pix.expired(velho)))) {
    return ctx.sendTo(ctx.chatId, `⏳ Já tem um Pix deste pedido aberto por ${esc(velho.requested_by)}.`);
  }
  if (!(await checkLimits(ctx, Number(p.brl)))) return null;
  // trava pra dois adms nao abrirem o mesmo pix juntos
  const livre = { [Op.or]: [null, { [Op.lt]: new Date(Date.now() - 20000) }] };
  const [n] = await pedidos.Pedido.update({ pix_em: new Date() }, { where: { id: p.id, status: 'RECEBIDO', pix_order_id: p.pix_order_id, pix_em: livre } });
  if (!n) return ctx.sendTo(ctx.chatId, '⏳ Este Pix acabou de ser aberto. Espere uns segundos.');
  if (preso || (velho && velho.status === 'FAILED')) {
    await ctx.sendTo(ctx.chatId, '⚠️ O Pix anterior deste pedido <b>falhou ou ficou sem resposta</b>. Confira no extrato se ele não saiu antes de confirmar de novo.');
  }
  const c = await pedidos.contatoDe(p);
  const k = c.kyc_id && (await contatos.noKyc(c).catch(() => null));
  // sem kyc ainda vai como rapido com o nome do contato
  const client = c.kyc_id ? { kind: 'KYC', id: c.kyc_id, codigo: c.kyc_codigo, nome: c.kyc_nome, numero: k && k.numero } : { kind: 'RAPIDO', nome: contatos.rotulo(c) };
  const s = begin(ctx.chatId, 'pix', 'confirmar', {
    client,
    fields: { pix_key: p.destino.chave, key_type: p.destino.tipo, amount: Number(p.brl), description: `WhatsApp #${p.id}` },
    bob: Number(p.bob),
    keys: c.kyc_id ? await pix.keyHistory({ client_code: c.kyc_codigo }) : [],
  });
  s.data.check = keyCheck(s);
  const o = await pixConfirm(ctx, s);
  return pedidos.Pedido.update({ pix_order_id: o.id }, { where: { id: p.id } });
}

// BRL -> BOB: os bolivianos saem na mao, o cambio e registrado aqui
async function enviado(ctx, p) {
  if (!(await pedidos.concluir(p, ctx.name))) return null;
  if (p.destino && p.destino.direto) return null; // transferencia direta: sem cambio, sem lucro e sem cliente
  const c = await pedidos.contatoDe(p);
  const r = await cambios.create({
    client: contatos.rotulo(c), currency_received: 'BRL', amount_received: Number(p.brl),
    amount_delivered: Number(p.bob), note: `WhatsApp #${p.id} (${ctx.name})`,
  }).catch((err) => console.error('⚠️ Câmbio do WhatsApp:', err.message));
  if (!r) return broadcast(`⚠️ <b>Câmbio do pedido WhatsApp #${p.id} NÃO registrado</b>: registre pela tela de câmbios.`);
  await broadcast(`📒 Câmbio registrado: <b>#${r.id}</b> · lucro ${esc(fmt.money(r.profit_brl))}`);
  return comprovanteBob(p, r, c);
}

// reais recebidos e bolivianos enviados: comprovante pra equipe e pro cliente
async function comprovanteBob(p, r, c) {
  let png = null;
  try { png = serveValores(r) && comprovanteCambioValores(r, { name: c.kyc_nome || contatos.rotulo(c) }); } catch (err) { console.error('⚠️ Comprovante BRL->BOB:', err.message); }
  if (png) await broadcastPhoto(png, `🧾 <b>Comprovante de câmbio</b> · WhatsApp #${p.id}`, `cambio-zap-${p.id}.png`).catch((err) => console.error('⚠️ Comprovante BRL->BOB:', err.message));
  const foi = png && (await require('../../zap/comprovante').doPedido(p, png, 'cambioBob').catch(() => false));
  if (!foi) await pedidos.dizer(p, (x, l, res) => require('../../zap/api').texto(x, l.concluido(res))); // sem comprovante pelo menos avisa
}

// kyc demorando: cobra com o nome do contato e o cadastro fica pra depois
async function semKyc(ctx, p) {
  const c = await pedidos.contatoDe(p);
  await broadcast(`⚡ ${avisos.quem(c)}\nPedido #${p.id} aprovado sem KYC por ${esc(ctx.name)}. Ligue ao KYC depois.`, avisos.botaoLigar(c));
  return pedidos.cobrar(p, 'REVISAO', ctx.name);
}

const ACOES = {
  ok: { vale: (p) => p.status === 'REVISAO', faz: (ctx, p) => pedidos.cobrar(p, 'REVISAO', ctx.name) },
  okn: { vale: (p) => p.status === 'REVISAO', faz: semKyc },
  no: { vale: (p) => ['REVISAO', 'PAGAR'].includes(p.status), faz: (ctx, p) => pedidos.encerrar(p, 'CANCELADO', ctx.name) },
  rec: { vale: (p) => p.status === 'PAGAR' && p.recebe === 'BRL', faz: (ctx, p) => pedidos.recebido(p, ctx.name) },
  pix: { vale: (p) => p.status === 'RECEBIDO' && p.recebe === 'BOB', faz: enviarPix },
  env: { vale: (p) => ['RECEBIDO', 'PAGANDO'].includes(p.status) && p.recebe === 'BRL', faz: enviado },
  rob: { vale: (p) => p.status === 'RECEBIDO' && p.recebe === 'BRL', faz: async (ctx, p) => ((await require('../../zap/faixa').de(p).catch(() => 'totp')) === 'auto' // ate 200 usdt libera sem codigo
    ? require('../../zap/robo').liberar(p, ctx.name)
    : ask(ctx, `🔐 Código do <b>Authenticator</b> para o robô pagar Bs ${Number(p.bob).toFixed(2)} (#${p.id}):`, [cancelRow(begin(ctx.chatId, 'zap', 'totp', { pedido: p.id }))])) },
};

async function handleCallback(ctx, cb) {
  const [, acao, ...args] = String(cb.data).split(':');
  const answer = (text) => ctx.api('answerCallbackQuery', { callback_query_id: cb.id, text });
  if (!pix.canSend(ctx.chatId)) return answer('Sem permissão.');
  try {
    if (acao === 'lig') {
      await answer();
      const s = begin(ctx.chatId, 'zap', 'codigo', { contato: Number(args[0]) });
      return await ask(ctx, '🔗 Qual é o <b>código</b> dele no KYC? Ex.: <code>3</code>', [cancelRow(s)]);
    }
    if (acao === 'lok') return await ligar(ctx, answer, args);
    const p = await pedidos.Pedido.findByPk(Number(args[0]));
    const a = ACOES[acao];
    if (!p || !a || !a.vale(p)) return await answer('Este pedido já andou. Veja o aviso mais novo.');
    if (acao === 'ok' && !(await pedidos.contatoDe(p)).kyc_id) return await answer('Ligue o cliente ao KYC primeiro.');
    // bloqueado no kyc nao passa, igual no /pix
    if (['ok', 'pix'].includes(acao)) {
      const k = await contatos.noKyc(await pedidos.contatoDe(p)).catch((err) => {
        if (acao === 'ok') throw err; // sem kyc no ar nao aprova
        return null;
      });
      if (k && k.estado_kyc === 'BLOQUEADO') return await answer('⛔ Cliente BLOQUEADO no KYC. Não dá para seguir.');
    }
    await answer('Ok');
    return await a.faz(ctx, p);
  } catch (err) {
    console.error('⚠️ Botão do WhatsApp:', err.message);
    return ctx.sendTo(ctx.chatId, `❌ Não consegui: ${esc(String(err.message).slice(0, 200))}`);
  }
}

module.exports = { ...avisos, zapText, handleCallback, enviado };
