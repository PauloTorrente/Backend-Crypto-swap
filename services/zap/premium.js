// cliente premium: bob->brl com comissao menor (0.025) e brl->bob 0.07 abaixo disso (/premium no telegram)
const { DataTypes, Op } = require('sequelize');
const sequelize = require('../../config/database');
const estado = require('../telegram/taxa/estado');
const semaforo = require('../telegram/taxa/semaforo');
const { ehDono } = require('./telefone');
const { escapeHtml: esc } = require('../telegram/format');
const Config = sequelize.models.TelegramConfig || require('../../api/telegram/config.model')(sequelize, DataTypes);

const COMISSAO = () => Number(process.env.PREMIUM_COMISSAO || 0.025);
const DIFERENCA = () => Number(process.env.PREMIUM_DIFERENCA || 0.07);
const fim = (tel) => String(tel || '').replace(/\D/g, '').slice(-8);
const chave = (tel) => `zap_premium:${fim(tel)}`;
const n = (v) => Number(v).toFixed(4);

async function ler(tel) {
  if (fim(tel).length < 8) return null;
  const r = await Config.findByPk(chave(tel)).catch(() => null);
  let cfg = null;
  try { cfg = r ? JSON.parse(r.valor) : null; } catch { return null; }
  return cfg && (await ehDono(cfg, tel)) ? cfg : null;
}

// cambio premium em cima do meio do mercado
function taxas(mid) {
  const BOB_BRL = mid + COMISSAO();
  return { BOB_BRL, BRL_BOB: BOB_BRL - DIFERENCA(), premium: true };
}

// brl->bob desligado por enquanto (pedido do chefe): so volta com WHATSAPP_BRL_BOB=1, pra todos
const brlBob = async () => process.env.WHATSAPP_BRL_BOB === '1';

// null = cliente normal
async function taxasDe(c) {
  if (!(await ler(c && c.telefone))) return null;
  return taxas((await estado.mercado()).mid);
}

// so cota com o cambio do /taxa (ou o premium) e fora do sinal vermelho, senao passa pra equipe
async function cambioSeguro(c, recebe) {
  const { mid } = await estado.mercado();
  const uso = (await ler(c && c.telefone)) ? taxas(mid) : await estado.emUso();
  if (!uso) return [null, 'ninguém definiu o câmbio no /taxa'];
  const lucro = recebe === 'BOB' ? uso.BOB_BRL - mid : mid - uso.BRL_BOB;
  return lucro < semaforo.MIN() - 1e-6 ? [null, 'sinal vermelho, o lucro do câmbio em uso caiu demais: veja /taxa'] : [uso, null];
}

// [{ tel, nome }] dos premium cadastrados
async function listar() {
  await Config.sync();
  const lista = await Config.findAll({ where: { chave: { [Op.like]: 'zap_premium:%' } } });
  return lista.map((r) => {
    const { tel, nome } = JSON.parse(r.valor);
    return { tel: tel || r.chave.split(':')[1], nome: nome || r.chave.split(':')[1] };
  });
}

// /premium -> lista ; /premium 59170000000 Fulano Perez -> cadastra ; /premium 59170000000 off -> tira
async function comando(ctx, text) {
  await Config.sync();
  const [, tel, ...resto] = text.trim().split(/\s+/);
  if (!tel) {
    const lista = await listar();
    const x = taxas((await estado.mercado()).mid);
    const linhas = lista.map((v) => `• ${esc(v.nome)} (${esc(v.tel)})`);
    return ctx.sendTo(ctx.chatId, `⭐ <b>Clientes premium</b>\n${linhas.join('\n') || 'Nenhum.'}\n\nCâmbio deles agora:\nBOB → BRL: <b>${n(x.BOB_BRL)}</b> (mercado + ${COMISSAO()})\nBRL → BOB: <b>${n(x.BRL_BOB)}</b> (${DIFERENCA()} abaixo)\n\nCadastrar: <code>/premium 59170000000 Fulano Perez</code>\nTirar: <code>/premium 59170000000 off</code>`);
  }
  if (fim(tel).length < 8) return ctx.sendTo(ctx.chatId, '❌ Use: <code>/premium 59170000000 Fulano Perez</code>');
  if (/^off$/i.test(resto[0] || '')) {
    await Config.destroy({ where: { chave: chave(tel) } });
    return ctx.sendTo(ctx.chatId, `🗑 ${fim(tel)} não é mais premium. Volta pro câmbio do /taxa.`);
  }
  const nome = resto.join(' ').slice(0, 40);
  await Config.upsert({ chave: chave(tel), valor: JSON.stringify({ tel: tel.replace(/\D/g, ''), nome, desde: new Date().toISOString() }), por: ctx.name });
  return ctx.sendTo(ctx.chatId, `⭐ ${esc(nome || fim(tel))} agora é premium, por ${esc(ctx.name)}.`);
}

module.exports = { ler, listar, taxas, taxasDe, brlBob, cambioSeguro, comando };
