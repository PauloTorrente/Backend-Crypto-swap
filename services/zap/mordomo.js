// cliente com credito pre-pago: atende como mordomo, recebe o pix e paga descontando do saldo
const zap = require('./api');
const t = require('./textos');
const pedidos = require('./pedidos');
const credito = require('./credito');
const qr = require('./qr');
const pix = require('../telegram/pix');
const estado = require('../telegram/taxa/estado');
const { guardar, atual, limpar } = require('./sessao');
const avisos = () => require('../telegram/zap'); // tarde pra nao dar require circular

const tratar = (c, s) => s.trato || String(c.kyc_nome || c.perfil || '').trim().split(/\s+/)[0] || '';

async function ola(c, s) {
  const l = t.de(c).cred;
  const jaAvisou = atual(c).passo === 'cred_fim';
  guardar(c, { passo: s.resta > 0 ? 'cred_pix' : 'cred_fim' });
  if (s.resta <= 0) {
    await zap.texto(c, l.agotado);
    return jaAvisou ? null : avisos().chamou(c, 'o crédito pré-pago acabou: renove com /credito');
  }
  return zap.texto(c, l.ola(tratar(c, s), credito.reais(s.resta)));
}

// foto do qr, copia e cola ou chave solta
async function lerPix(m, texto) {
  if (m.foto) {
    const foto = await zap.baixar(m.foto);
    return foto.length > 9 * 1024 * 1024 ? { erro: 'ilegivel' } : qr.daFoto(foto);
  }
  if (/^000201/.test(texto)) return qr.doCodigo(texto);
  const achadas = pix.acharChaves(texto);
  const k = achadas[0];
  return achadas.length === 1 ? { chave: k.key, tipo: k.type, nome: '' } : null;
}

function pedirOk(c, s, d, valor) {
  const l = t.de(c).cred;
  if (valor > s.resta) {
    guardar(c, { passo: 'cred_valor', destino: d });
    return zap.texto(c, l.noAlcanza(credito.reais(s.resta)));
  }
  guardar(c, { passo: 'cred_ok', destino: d, valor });
  const quem = `${d.chave}${d.nome ? ` (${d.nome})` : ''}`;
  return zap.botoes(c, l.confirma(credito.reais(valor), quem, credito.reais(s.resta - valor)), [['cred_ok', l.si], ['cred_no', l.no]]);
}

// cria o pedido ja pago; o pix sai sozinho descontando do credito
async function pagar(c, d, valor) {
  const uso = (await require('./premium').taxasDe(c).catch(() => null)) || (await estado.emUso().catch(() => null));
  const taxa = uso ? Number(uso.BOB_BRL) : 0;
  const p = await pedidos.criar(c, { recebe: 'BOB', bob: Math.round(valor * taxa * 100) / 100, brl: valor, taxa });
  return pedidos.definirDestino(p, d);
}

async function atender(c, m, texto, s) {
  const ses = atual(c);
  const l = t.de(c);
  if (m.botao === 'cred_no') { limpar(c); return zap.texto(c, l.cred.cancelado); }
  if (m.botao === 'cred_ok' && ses.passo === 'cred_ok') { limpar(c); return pagar(c, ses.destino, ses.valor); }
  if (m.botao || /^men[uú]$/i.test(texto) || s.resta <= 0) return ola(c, s);
  if (ses.passo === 'cred_valor' && !m.foto && /^(r\$)?\s*[\d.,]+\s*(reais|reales)?$/i.test(texto)) {
    const v = pix.parseAmount(texto.replace(/r\$|reais|reales/gi, '').trim());
    return v > 0 ? pedirOk(c, s, ses.destino, v) : zap.texto(c, l.valorRuim);
  }
  const lido = await lerPix(m, texto);
  if (!lido) return ses.passo ? zap.texto(c, l.destinoRuim.BOB) : ola(c, s);
  if (lido.erro) return zap.texto(c, l.qrRuim[lido.erro]);
  const d = { chave: lido.chave, tipo: lido.tipo, nome: lido.nome };
  if (lido.valor) return pedirOk(c, s, d, Number(lido.valor));
  guardar(c, { passo: 'cred_valor', destino: d });
  return zap.texto(c, l.cred.cuanto);
}

// undefined = cliente sem credito, segue o fluxo normal; com credito nunca cai no menu comum
async function receber(c, m, texto) {
  const s = await credito.saldoDe(c);
  return s ? (await atender(c, m, texto, s)) ?? null : undefined;
}

module.exports = { receber };
