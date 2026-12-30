// avisos do whatsapp que chegam no telegram; o cartao do pedido fica em cartao.js
const { broadcast } = require('../bot');
const { esc } = require('../flow/session');
const vivo = require('../vivo');
const contatos = require('../../zap/contatos');
const { cartao } = require('./cartao');

const quem = (c) => `👤 <b>${esc(contatos.rotulo(c))}</b>${c.telefone ? ` · <a href="https://wa.me/${c.telefone}">+${c.telefone}</a>` : ''}`;
const botaoLigar = (c, texto = '🔗 Ligar ao KYC') => ({ inline_keyboard: [[{ text: texto, callback_data: `zp:lig:${c.id}` }]] });
const curto = (x) => esc(String(x).slice(0, 200));

const chamou = (c, motivo) =>
  broadcast(`🙋 <b>Cliente quer atendimento</b>\n${quem(c)}${motivo ? `\n${curto(motivo)}` : ''}${contatos.pausado(c) ? '\n<i>O bot fica quieto com ele por 2 horas.</i>' : ''}`);
const erro = (c, msg) => broadcast(`⚠️ <b>O bot do WhatsApp deu erro com um cliente</b>\n${quem(c)}\n<i>${curto(msg)}</i>`);
const falhou = (p, c, msg) => broadcast(`⚠️ <b>Não consegui avisar o cliente</b> do pedido #${p.id}\n${quem(c)}\n<i>${curto(msg)}</i>`);

// numero novo, duvida e ligado sao o mesmo cartao do contato
const doContato = (c, texto, teclado, novo) => vivo.mostrar(`contato:${c.id}`, texto, teclado, { novo });
const duvida = (c, texto) =>
  doContato(c, `❓ <b>Contato não bate com o KYC</b>\n${quem(c)}\nAgenda: ${esc(c.agenda)}\n${curto(texto)}`, botaoLigar(c, '🔗 Escolher o código'), true);
const numeroNovo = (c) => doContato(c, `🆕 <b>Número novo no WhatsApp</b>\n${quem(c)}\nQual é o código dele no KYC?`, botaoLigar(c), true);
const ligado = (c, por) => doContato(c, `🔗 ${quem(c)}\nLigado ao KYC por ${esc(por)}.`);

// cliente respondeu o cambio com o bot pausado; quando o bot volta o mesmo aviso muda, sem apitar
const respondeuPausado = (c, p, chave) =>
  vivo.mostrar(chave, `⏸ <b>O cliente respondeu ${p ? `o pedido #${p.id}` : 'o câmbio'}, mas o bot está pausado</b>\n${quem(c)}\nSiga com ele na mão, ou peça para ele escrever <b>menu</b> e mandar de novo: aí o bot continua.`, undefined, { novo: true });
async function voltouPausado(c, chave) {
  if (!Object.keys(await vivo.mensagens(chave)).length) return null;
  return vivo.mostrar(chave, `▶️ ${quem(c)}\nO bot voltou a atender.`);
}

module.exports = { respondeuPausado, voltouPausado, quem, botaoLigar, cartao, chamou, erro, falhou, duvida, numeroNovo, ligado };
