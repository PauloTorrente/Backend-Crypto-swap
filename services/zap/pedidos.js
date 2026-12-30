// vida do pedido: destino, revisao, cobranca, pago e concluido
const zap = require('./api');
const t = require('./textos');
const brcode = require('../pix.brcode');
const baneco = require('../baneco.service');
const cobros = require('../telegram/cobro/store');
const pix = require('../telegram/pix');
const { Contato, Pedido, ensure } = require('./contatos');
const credito = require('./credito');
const faixa = require('./faixa');
const avisos = () => require('../telegram/zap'); // tarde pra nao dar require circular

const MINUTOS = Number(process.env.WHATSAPP_PEDIDO_MINUTOS || 60); // tempo pra pagar, o cambio fica travado
const ABERTOS = ['DESTINO', 'REVISAO', 'PAGAR', 'RECEBIDO', 'PAGANDO', 'DIVERGENTE'];

// so muda se ainda estiver no estado esperado, assim 2 cliques nao passam
async function mover(p, de, para, campos = {}) {
  const [n] = await Pedido.update({ status: para, ...campos }, { where: { id: p.id, status: [].concat(de) } });
  await p.reload();
  return n === 1;
}

const contatoDe = (p) => Contato.findByPk(p.contato_id);
const aberto = async (c) => { await ensure(); return Pedido.findOne({ where: { contato_id: c.id, status: ABERTOS }, order: [['id', 'DESC']] }); };

async function criar(c, { recebe, bob, brl, taxa }) {
  await ensure();
  return Pedido.create({ contato_id: c.id, recebe, bob, brl, taxa });
}

// avisa o cliente (pedido do /pagarbob nao); se o whatsapp recusar a equipe fica sabendo
async function dizer(p, fn) {
  const c = !(p.destino && p.destino.telegram) && (await contatoDe(p));
  try { if (c) await fn(c, t.de(c), t.resumo(p)); } catch (err) {
    console.error(`⚠️ WhatsApp pedido ${p.id}:`, err.message);
    await avisos().falhou(p, c, err.message);
  }
}

// ultimo destino que deu certo, do bot ou dos pix ja feitos pra esse cliente
async function destinoSalvo(c, recebe) {
  const p = await Pedido.findOne({ where: { contato_id: c.id, recebe, status: 'CONCLUIDO' }, order: [['id', 'DESC']] });
  if (p && p.destino && !p.destino.foto) return p.destino; // QR de foto pode ter vencido
  if (recebe !== 'BOB' || !c.kyc_codigo) return null;
  const [k] = await pix.keyHistory({ client_code: c.kyc_codigo });
  return k ? { chave: k.key, tipo: k.type } : null;
}

const oculto = (x) => (String(x).includes('@') ? String(x).replace(/^(.{2}).*@/, '$1•••@') : `•••${String(x).slice(-4)}`);
const mostrarDestino = (d) => (d.chave ? `Pix ${oculto(d.chave)}` : d.texto.replace(/\d[\d-]{4,}/g, oculto));

// cobra direto, sem esperar o kyc; quem ja pagou antes (credito) pula o QR
async function definirDestino(p, escolhido) {
  const destino = { ...escolhido, credito: undefined, pagador: undefined }; // destino salvo de pedido antigo nao traz o credito nem quem pagou
  const cred = await credito.conferir(await contatoDe(p), p);
  if (cred && cred.cabe) {
    if (!(await mover(p, 'DESTINO', 'RECEBIDO', { destino: { ...destino, credito: true }, por: 'crédito pago antes' }))) return false;
    await dizer(p, (c, l) => zap.texto(c, l.cred.pagando(credito.reais(p.brl))));
    if (!(await require('../telegram/zap/auto').tentar(p).catch(() => false))) await avisos().cartao(p); // ate 200 usdt sai sozinho, sem cartao
    return true;
  }
  if (cred) {
    if (!(await mover(p, 'DESTINO', 'REVISAO', { destino, motivo: `passou do crédito pago antes: resta R$ ${cred.resta.toFixed(2)} hoje` }))) return false;
    await dizer(p, (x, l) => zap.texto(x, l.revisao(p.id)));
    await avisos().cartao(p);
    return true;
  }
  if ((await faixa.de(p)) === 'pessoal') { // a partir de 1000 usdt alguem da equipe olha antes de cobrar
    if (!(await mover(p, 'DESTINO', 'REVISAO', { destino, motivo: `acima de ${faixa.PESSOAL()} USDT: atendimento pessoal` }))) return false;
    await dizer(p, (x, l) => zap.texto(x, l.revisao(p.id)));
    return avisos().cartao(p);
  }
  await p.update({ destino });
  return cobrar(p, 'DESTINO');
}

function codigoPix(p) {
  const f = (id, v) => `${id}${String(v.length).padStart(2, '0')}${v}`;
  const ascii = (x, max) => String(x).normalize('NFD').replace(/[^\x20-\x7e]/g, '').slice(0, max);
  const corpo = f('00', '01') + f('26', f('00', 'br.gov.bcb.pix') + f('01', process.env.PIX_RECEBER_CHAVE)) + f('52', '0000') + f('53', '986') +
    f('54', Number(p.brl).toFixed(2)) + f('58', 'BR') + f('59', ascii(process.env.PIX_RECEBER_NOME || 'JOAO SOLUCOES FINANCEIRAS', 25)) +
    f('60', ascii(process.env.PIX_RECEBER_CIDADE || 'CAMPO GRANDE', 15)) + f('62', f('05', `DJZAP${p.id}`)) + '6304';
  return corpo + brcode.crc16(corpo);
}

// manda o QR do banco ou o pix copia e cola pro cliente
async function cobrar(p, de, por) {
  if (!(await mover(p, de, 'PAGAR', { por: por || null, motivo: null, pix_em: new Date() }))) return false; // pix_em: quando comecou a contar o prazo
  const c = await contatoDe(p);
  try {
    if (p.recebe === 'BOB') {
      if (zap.aberto() && baneco.ENV !== 'prd') throw new Error('o Banco Económico ainda está em teste');
      const { cobro, png } = await cobros.criar({ chatId: 'whatsapp', name: `WhatsApp #${p.id}`, amount: Number(p.bob), client: c.kyc_nome || c.perfil });
      await p.update({ cobro_id: cobro.id });
      await zap.imagem(c, png, t.de(c).pagarQr({ ...t.resumo(p), min: MINUTOS }));
    } else {
      if (!process.env.PIX_RECEBER_CHAVE) throw new Error('falta PIX_RECEBER_CHAVE no servidor');
      await zap.texto(c, t.de(c).pagarPix({ ...t.resumo(p), min: MINUTOS }));
      await zap.texto(c, codigoPix(p));
    }
  } catch (err) {
    console.error(`⚠️ Cobrança do pedido ${p.id}:`, err.message);
    if (p.cobro_id) await cobros.cancelar(await cobros.Cobro.findByPk(p.cobro_id)).catch(() => {});
    await mover(p, 'PAGAR', 'REVISAO', { motivo: `não consegui cobrar: ${err.message}`.slice(0, 250), cobro_id: null });
    await dizer(p, (x, l) => zap.texto(x, l.revisao(p.id)));
  }
  await avisos().cartao(p);
  return true;
}

async function recebido(p, por, pagador) {
  if (!(await mover(p, 'PAGAR', 'RECEBIDO', { por: por || 'Banco Económico', pix_em: null, motivo: null, ...(pagador && p.destino && { destino: { ...p.destino, pagador } }) }))) return false;
  dizer(p, (c, l, r) => zap.texto(c, l.recebido(r))).catch((err) => console.error(`⚠️ Aviso do pedido ${p.id}:`, err.message)); // sem esperar, o dinheiro sai antes
  const auto = (await faixa.de(p).catch(() => 'totp')) === 'auto'; // ate 200 usdt o robo ou o pix sai sozinho
  if (auto && p.recebe === 'BRL' && p.destino && p.destino.foto) await p.update({ destino: { ...p.destino, robo_ok: 'auto' } });
  // ate 200 usdt o pix sai sozinho e nao manda cartao com botao; so mostra o botao se precisar de alguem
  if (auto && p.recebe === 'BOB' && (await require('../telegram/zap/auto').tentar(p).catch((err) => console.error(`⚠️ Pix automático #${p.id}:`, err.message)))) return true;
  await avisos().cartao(p);
  return true;
}

async function concluir(p, por) {
  if (!(await mover(p, ['RECEBIDO', 'PAGANDO'], 'CONCLUIDO', { por }))) return false;
  const saldo = p.destino && p.destino.credito && (await credito.saldoDe(await contatoDe(p)));
  if (saldo) await dizer(p, (c, l) => zap.texto(c, l.cred.saldo(credito.reais(saldo.resta)))); // o "listo" vai na legenda do comprovante
  await avisos().cartao(p);
  return true;
}

// PAGAR em BOB precisa anular o QR no banco; se ja pagou, nao cancela
async function encerrar(p, para, por) {
  if (p.status === 'PAGAR' && p.cobro_id) {
    const cobro = await cobros.Cobro.findByPk(p.cobro_id);
    if ((await cobros.cancelar(cobro)) === 'PAID') { await conferirCobro(p); return false; }
  }
  if (!(await mover(p, ['DESTINO', 'REVISAO', 'PAGAR'], para, { por }))) return false;
  await dizer(p, (c, l) => zap.texto(c, para === 'EXPIRADO' ? (p.cobro_id || p.pix_em ? l.expirado(p.id) : l.venceu) : l.cancelado(p.id)));
  await avisos().cartao(p);
  return true;
}

async function conferirCobro(p) {
  const cobro = await cobros.Cobro.findByPk(p.cobro_id);
  if (!cobro || cobro.status !== 'PAID') return false;
  if (Number(cobro.paid_amount) === Number(p.bob)) return recebido(p);
  if (await mover(p, 'PAGAR', 'DIVERGENTE', { motivo: `pagou Bs ${cobro.paid_amount}` })) await avisos().cartao(p);
  return true;
}

module.exports = { MINUTOS, Pedido, mover, dizer, contatoDe, aberto, criar, destinoSalvo, mostrarDestino, definirDestino, cobrar, recebido, concluir, encerrar, conferirCobro, codigoPix };
