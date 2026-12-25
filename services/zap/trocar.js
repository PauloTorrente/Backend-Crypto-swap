// cliente mudou de ideia antes de pagar: cancela o pedido ou troca o valor
const zap = require('./api');
const t = require('./textos');
const pedidos = require('./pedidos');
const { guardar } = require('./sessao');

const pode = (p) => ['REVISAO', 'PAGAR'].includes(p.status);
const podeCancelar = (p) => pode(p) || p.status === 'DESTINO';

// acao: trocar ou cancelar; com "ok" no fim = ja disse que nao pagou. false = o pedido andou, quem chamou mostra como esta
async function desistir(c, p, acao) {
  const l = t.de(c).trocar;
  const troca = acao.startsWith('trocar');
  if (!(troca ? pode(p) : podeCancelar(p))) return false;
  const pix = p.status === 'PAGAR' && p.recebe === 'BRL';
  if (pix && !acao.endsWith('ok')) { // o copia e cola nao da pra anular, entao pergunta antes; o QR do banco o encerrar confere e anula
    await zap.botoes(c, l.pagou, [[`${acao}ok:${p.id}`, troca ? l.nao : l.naoCancelar], ['humano', l.sim]]);
    return true;
  }
  if (!(await pedidos.encerrar(p, 'CANCELADO', troca ? 'cliente quer outro valor' : 'cliente'))) return false;
  if (troca) guardar(c, { passo: 'valor', recebe: p.recebe });
  const partes = [pix && l.naoPague, troca && t.de(c).quanto(p.recebe)].filter(Boolean);
  if (partes.length) await zap.texto(c, partes.join('\n\n'));
  return true;
}

module.exports = { pode, podeCancelar, desistir };
