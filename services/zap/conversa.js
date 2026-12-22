// conversa com o cliente: cumprimenta, pergunta o cambio, o valor e o destino
const zap = require('./api');
const t = require('./textos');
const contatos = require('./contatos');
const pedidos = require('./pedidos');
const { guardar, atual, limpar } = require('./sessao');
const { pedirDestino, lerDestino } = require('./destino');
const mordomo = require('./mordomo');
const estado = require('../telegram/taxa/estado');
const pix = require('../telegram/pix');
const kyc = require('../telegram/kyc.client');
const avisos = () => require('../telegram/zap'); // tarde pra nao dar require circular

function menu(c) {
  guardar(c, {});
  const l = t.de(c);
  const nome = String(c.kyc_nome || c.perfil || '').trim().split(/\s+/)[0];
  const bonito = nome && nome[0].toUpperCase() + nome.slice(1).toLowerCase();
  const brl = process.env.WHATSAPP_BRL_BOB === '1' ? [['brl', 'BRL ➡️ BOB']] : []; // liga quando o robo do banco estiver rodando
  return zap.botoes(c, l.ola(c, bonito), [['bob', 'BOB ➡️ BRL'], ...brl, ['humano', l.humano]]);
}

async function humano(c, motivo) {
  limpar(c);
  await contatos.pausar(c);
  await zap.texto(c, t.de(c).chamando);
  return avisos().chamou(c, motivo);
}

// so cota com o cambio escolhido no telegram e sem prejuizo, senao passa pra equipe
async function cambioSeguro(recebe) {
  const uso = await estado.emUso();
  if (!uso) return [null, 'ninguém definiu o câmbio no /taxa'];
  const { mid } = await estado.mercado();
  const perde = recebe === 'BOB' ? uso.BOB_BRL < mid : uso.BRL_BOB > mid;
  return perde ? [null, 'o câmbio em uso está dando prejuízo: veja /taxa'] : [uso, null];
}

async function cotar(c, s, texto) {
  const l = t.de(c);
  const valor = pix.parseAmount(texto.replace(/\s*(reais|real|brl|bolivianos?|bob|bs\.?)$/i, '').replace(/^(bs\.?|bob|brl)\s*/i, ''));
  if (!(valor > 0)) return zap.texto(c, l.valorRuim);
  const [taxas, motivo] = await cambioSeguro(s.recebe);
  if (motivo) return humano(c, `quer trocar ${t.dinheiro(valor, s.recebe)}, mas ${motivo}`);
  const sai = Math.floor(estado.converter(valor, s.recebe, taxas) * 100 + 1e-6) / 100;
  if (!(sai > 0)) return zap.texto(c, l.valorRuim);
  const bob = s.recebe === 'BOB';
  const p = { recebe: s.recebe, bob: bob ? valor : sai, brl: bob ? sai : valor, taxa: bob ? taxas.BOB_BRL : taxas.BRL_BOB };
  if (p.brl > pix.MAX_VALUE) {
    await zap.texto(c, l.limite(t.dinheiro(pix.MAX_VALUE, 'BRL')));
    return humano(c, `quer trocar ${t.dinheiro(valor, s.recebe)}, acima do limite`);
  }
  guardar(c, { passo: 'confirmar', recebe: s.recebe, cotacao: p });
  return zap.botoes(c, l.cotacao(t.resumo(p)), [['ok', l.confirmar], ['outro', l.outro], ['menu', l.cancelar]]);
}

async function confirmar(c, s) {
  // o cambio pode ter mudado enquanto o cliente pensava, ai cota de novo
  const [taxas] = await cambioSeguro(s.recebe);
  const agora = taxas && (s.recebe === 'BOB' ? taxas.BOB_BRL : taxas.BRL_BOB);
  if (!taxas || Math.abs(agora - s.cotacao.taxa) > 0.005) {
    return cotar(c, s, s.cotacao[s.recebe.toLowerCase()].toFixed(2).replace('.', ','));
  }
  limpar(c);
  const p = await pedidos.criar(c, s.cotacao);
  const salvo = await pedidos.destinoSalvo(c, s.recebe);
  if (!salvo) return pedirDestino(c, p);
  const l = t.de(c);
  return zap.botoes(c, l.destinoSalvo(pedidos.mostrarDestino(salvo)), [
    [`mesmo:${p.id}`, l.mesmo], [`nova:${p.id}`, l.nova], [`cancelar:${p.id}`, l.cancelar],
  ]);
}

// pix pode ja ter sido pago, ai so a equipe cancela
const podeCancelar = (p) => ['DESTINO', 'REVISAO'].includes(p.status) || (p.status === 'PAGAR' && p.recebe === 'BOB');

// ja tem pedido andando: mostra como esta
function emAndamento(c, p) {
  const l = t.de(c);
  const lista = [['humano', l.humano]];
  if (p.status === 'DESTINO') lista.unshift([`nova:${p.id}`, l.abrir]);
  if (podeCancelar(p)) lista.push([`cancelar:${p.id}`, l.cancelar]);
  return zap.botoes(c, l.aberto(p.id, l.estados[p.status]), lista);
}

async function botaoPedido(c, p, acao, id) {
  if (!p) return menu(c);
  if (p.id !== Number(id)) return emAndamento(c, p);
  if (acao === 'cancelar' && podeCancelar(p)) {
    const feito = await pedidos.encerrar(p, 'CANCELADO', 'cliente');
    return feito || emAndamento(c, p);
  }
  if (p.status !== 'DESTINO') return emAndamento(c, p);
  if (acao === 'nova') return pedirDestino(c, p);
  if (acao === 'certo') {
    const { destino } = atual(c);
    if (!destino) return pedirDestino(c, p);
    limpar(c);
    return pedidos.definirDestino(p, destino);
  }
  const salvo = await pedidos.destinoSalvo(c, p.recebe);
  return salvo ? pedidos.definirDestino(p, salvo) : pedirDestino(c, p);
}

// escreveu "BRL a BOB" ou "reales a bolivianos" em vez de tocar no botao
const BS = '(bob|bs|bolivianos?)';
const RS = '(brl|reais|real|reales)';
const PARA = '\\s*(a|para|pra|en|em|->|➡️|→)\\s*';
function moedaEscrita(texto) {
  const x = texto.toLowerCase().replace(/[.!?]+$/, '').trim();
  const vale = (de, para) => new RegExp(`(^|\\s)${de}${PARA}${para}$`).test(x);
  if (vale(BS, RS)) return 'BOB';
  return vale(RS, BS) ? 'BRL' : null;
}

// m: { botao, texto, foto }
async function receber(c, m) {
  const texto = String(m.texto || '').trim();
  const pediuMenu = /^men[uú]$/i.test(texto);
  if (contatos.pausado(c)) {
    if (!pediuMenu && !m.botao) return null; // alguem ta atendendo na mao
    await contatos.pausar(c, 0);
  }
  kyc.wake();
  if (m.botao === 'humano') return humano(c);
  const s = atual(c);
  const p = await pedidos.aberto(c);
  const [acao, id] = String(m.botao || '').split(':');
  if (['mesmo', 'nova', 'certo', 'cancelar'].includes(acao)) return botaoPedido(c, p, acao, id);
  if (!p || (p.destino && p.destino.credito)) { // cliente com credito pode mandar varios pix seguidos
    const r = await mordomo.receber(c, m, texto);
    if (r !== undefined) return r;
  }
  if (p && p.status === 'DESTINO' && s.passo === 'destino' && !m.botao && !pediuMenu) return lerDestino(c, p, m, texto);
  if (p) return emAndamento(c, p);
  const moeda = acao === 'bob' || acao === 'brl' ? acao.toUpperCase() : acao === 'outro' ? s.recebe : !m.botao && moedaEscrita(texto);
  if (moeda === 'BRL' && process.env.WHATSAPP_BRL_BOB !== '1') return humano(c, 'quer BRL ➡️ BOB (desligado no bot, atender na mão)');
  if (moeda) {
    guardar(c, { passo: 'valor', recebe: moeda });
    return zap.texto(c, t.de(c).quanto(moeda));
  }
  if (acao === 'ok' && s.passo === 'confirmar') return confirmar(c, s);
  if (m.botao || pediuMenu) return menu(c);
  if (s.recebe && /\d/.test(texto)) return cotar(c, s, texto);
  return s.passo === 'valor' ? zap.texto(c, t.de(c).valorRuim) : menu(c);
}

module.exports = { receber };
