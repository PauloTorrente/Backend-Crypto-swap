// conversa com o cliente: cumprimenta, pergunta o cambio, o valor e o destino
const zap = require('./api');
const t = require('./textos');
const contatos = require('./contatos');
const pedidos = require('./pedidos');
const { guardar, atual, limpar } = require('./sessao');
const { pedirDestino, lerDestino } = require('./destino');
const escrito = require('./escrito');
const mordomo = require('./mordomo');
const pausa = require('./pausa');
const troca = require('./trocar');
const estado = require('../telegram/taxa/estado');
const { cambioSeguro, brlBob } = require('./premium');
const pix = require('../telegram/pix');
const kyc = require('../telegram/kyc.client');
const avisos = () => require('../telegram/zap'); // tarde pra nao dar require circular

async function menu(c) {
  guardar(c, {});
  const l = t.de(c);
  const nome = String(c.kyc_nome || String(c.agenda || '').replace(/^#?\d+([.,]\d+)?\s*[-·.:]?\s+/, '') || c.perfil || '').trim().split(/\s+/)[0]; // nome da nossa agenda antes do perfil
  const bonito = nome && nome[0].toUpperCase() + nome.slice(1).toLowerCase();
  const brl = (await brlBob(c)) ? [['brl', 'BRL ➡️ BOB']] : []; // liga quando o robo do banco estiver rodando (premium ja tem)
  return zap.botoes(c, l.ola(c, bonito), [['bob', 'BOB ➡️ BRL'], ...brl, ['humano', l.humano]]);
}

async function humano(c, motivo) {
  limpar(c);
  await contatos.pausar(c);
  await zap.texto(c, t.de(c).chamando);
  return avisos().chamou(c, motivo);
}

async function cotar(c, s, texto) {
  const l = t.de(c);
  const lido = escrito.valor(texto, pix.parseAmount);
  let { valor } = lido;
  if (!(valor > 0)) return zap.texto(c, l.valorRuim);
  const [taxas, motivo] = await cambioSeguro(c, s.recebe);
  if (motivo) return humano(c, `quer trocar ${t.dinheiro(valor, lido.moeda || s.recebe)}, mas ${motivo}`);
  // disse na outra moeda ("500 reales"): e o que ele quer receber, calcula quanto tem que mandar
  if (lido.moeda && lido.moeda !== s.recebe) valor = Math.ceil((s.recebe === 'BOB' ? valor * taxas.BOB_BRL : valor / taxas.BRL_BOB) * 100 - 1e-6) / 100;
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
  const [taxas] = await cambioSeguro(c, s.recebe);
  const agora = taxas && (s.recebe === 'BOB' ? taxas.BOB_BRL : taxas.BRL_BOB);
  if (!taxas || Math.abs(agora - s.cotacao.taxa) > 0.005) {
    return cotar(c, s, s.cotacao[s.recebe.toLowerCase()].toFixed(2).replace('.', ','));
  }
  limpar(c);
  const p = await pedidos.criar(c, s.cotacao);
  const salvo = await pedidos.destinoSalvo(c, s.recebe);
  if (!salvo) return pedirDestino(c, p);
  guardar(c, { passo: 'salvo' });
  const l = t.de(c);
  return zap.botoes(c, l.destinoSalvo(pedidos.mostrarDestino(salvo)), [
    [`mesmo:${p.id}`, l.mesmo], [`nova:${p.id}`, l.nova], [`cancelar:${p.id}`, l.cancelar],
  ]);
}

// ja tem pedido andando: mostra como esta
function emAndamento(c, p) {
  const l = t.de(c);
  const lista = [['humano', l.humano]];
  if (p.status === 'DESTINO') lista.unshift([`nova:${p.id}`, l.abrir]);
  if (troca.pode(p)) lista.unshift([`trocar:${p.id}`, l.trocar.botao]);
  if (troca.podeCancelar(p)) lista.push([`cancelar:${p.id}`, l.cancelar]);
  return zap.botoes(c, l.aberto(p.id, l.estados[p.status]), lista);
}

async function botaoPedido(c, p, acao, id) {
  if (!p) return menu(c);
  if (p.id !== Number(id)) return emAndamento(c, p);
  if (/^(trocar|cancelar)/.test(acao)) return (await troca.desistir(c, p, acao)) || emAndamento(c, p);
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

// m: { botao, texto, foto, outro }; outro = audio, figurinha, documento...
async function receber(c, m) {
  const texto = String(m.texto || '').trim();
  const pediuMenu = /^men[uú]$/i.test(texto);
  if (contatos.pausado(c)) {
    if (!pediuMenu && !m.botao) return pausa.perdida(c, m, texto); // alguem ta atendendo na mao
  }
  if (c.pausa_ate) { // acabou o tempo ou o cliente chamou o bot
    await contatos.pausar(c, 0);
    await pausa.voltou(c);
  }
  if (!atual(c).passo && !m.foto && (await require('./quieto').calar(c, m, texto))) return null; // conversa pessoal: o bot nao se mete
  if (m.outro) return zap.botoes(c, t.de(c).soTexto, [['humano', t.de(c).humano]]);
  kyc.wake();
  const s = atual(c);
  const p = await pedidos.aberto(c);
  if (!m.botao && texto) m = { ...m, botao: escrito.botao(texto, s, p) };
  if (m.botao === 'humano') return humano(c);
  if (!m.botao && [undefined, 'cred_pix', 'cred_fim'].includes(s.passo) && escrito.obrigado(texto)) return p ? null : zap.texto(c, t.de(c).deNada);
  const [acao, id] = String(m.botao || '').split(':');
  if (['mesmo', 'nova', 'certo', 'cancelar', 'cancelarok', 'trocar', 'trocarok'].includes(acao)) return botaoPedido(c, p, acao, id);
  if (!p || (p.destino && p.destino.credito)) { // cliente com credito pode mandar varios pix seguidos
    const r = await mordomo.receber(c, m, texto);
    if (r !== undefined) return r;
  }
  if (p && p.status === 'DESTINO' && ['destino', 'salvo'].includes(s.passo) && !m.botao && !pediuMenu) return lerDestino(c, p, m, texto);
  if (p) return emAndamento(c, p);
  const moeda = acao === 'bob' || acao === 'brl' ? acao.toUpperCase() : acao === 'outro' ? s.recebe : !m.botao && escrito.moeda(texto);
  if (moeda === 'BRL' && !(await brlBob(c))) return humano(c, 'quer BRL ➡️ BOB (desligado no bot, atender na mão)');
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
