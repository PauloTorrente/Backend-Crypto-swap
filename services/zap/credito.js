// cliente que manda o dinheiro antes: saldo em reais que vai baixando ate renovar no telegram (/credito)
const { DataTypes, Op } = require('sequelize');
const sequelize = require('../../config/database');
const { Contato, Pedido } = require('./contatos');
const { ehDono } = require('./telefone');
const { escapeHtml: esc } = require('../telegram/format');
const { parseAmount } = require('../telegram/pix/parse');
const totp = require('../telegram/totp');
const { begin, end, ask, cancelRow } = require('../telegram/flow/session');
const { codigoCerto } = require('../telegram/flow/codigo');
const { broadcast } = require('../telegram/bot');
const Config = sequelize.models.TelegramConfig || require('../../api/telegram/config.model')(sequelize, DataTypes);

const fim = (tel) => String(tel || '').replace(/\D/g, '').slice(-8);
const chave = (tel) => `zap_credito:${fim(tel)}`;
const reais = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

async function ler(tel) {
  if (fim(tel).length < 8) return null;
  const r = await Config.findByPk(chave(tel)).catch(() => null);
  let cfg = null;
  try { cfg = r ? JSON.parse(r.valor) : null; } catch { return null; }
  return cfg && (await ehDono(cfg, tel)) ? cfg : null;
}

// null = cliente sem credito; { total, resta, trato }
async function saldoDe(c) {
  const cfg = await ler(c.telefone);
  if (!cfg) return null;
  const lista = await Pedido.findAll({
    where: { contato_id: c.id, status: ['RECEBIDO', 'CONCLUIDO'], createdAt: { [Op.gte]: new Date(cfg.desde) } },
    attributes: ['brl', 'destino'], raw: true,
  });
  const usado = lista.filter((p) => p.destino && p.destino.credito).reduce((s, p) => s + Number(p.brl), 0);
  return { total: cfg.total, resta: Math.round((cfg.total - usado) * 100) / 100, trato: cfg.trato || '' };
}

// null = fluxo normal; { cabe, resta } = cliente com credito
async function conferir(c, p) {
  const s = p.recebe === 'BOB' ? await saldoDe(c) : null;
  return s && { cabe: Number(p.brl) <= s.resta, resta: s.resta };
}

// /credito -> lista ; /credito 59170000000 10000 [Sr. Fulano] -> renova (zera o usado e comeca de novo)
async function comando(ctx, text) {
  await Config.sync();
  const [, tel, valor, ...trato] = text.trim().split(/\s+/);
  if (!tel) {
    const lista = await Config.findAll({ where: { chave: { [Op.like]: 'zap_credito:%' } } });
    const linhas = [];
    for (const r of lista) {
      const c = await Contato.findOne({ where: { telefone: { [Op.like]: `%${r.chave.split(':')[1]}` } } });
      const s = c && (await saldoDe(c));
      const cfg = JSON.parse(r.valor);
      linhas.push(`• ${esc(cfg.trato || (c && (c.kyc_nome || c.perfil)) || r.chave.split(':')[1])}: ${s ? reais(s.resta) : '?'} de ${reais(cfg.total)}`);
    }
    return ctx.sendTo(ctx.chatId, `💳 <b>Crédito pré-pago no WhatsApp</b>\n${linhas.join('\n') || 'Ninguém com crédito.'}\n\nRenovar: <code>/credito 59170000000 10000 Sr. Fulano</code>\nTirar: <code>/credito 59170000000 0</code>`);
  }
  const v = parseAmount(valor);
  if (fim(tel).length < 8 || !(v >= 0)) return ctx.sendTo(ctx.chatId, '❌ Use: <code>/credito 59170000000 10000 Sr. Fulano</code>');
  if (v === 0) {
    await Config.destroy({ where: { chave: chave(tel) } });
    return ctx.sendTo(ctx.chatId, `🗑 Crédito do ${fim(tel)} retirado. Ele volta pro fluxo normal (paga o QR).`);
  }
  const velho = await ler(tel);
  const nome = trato.join(' ').slice(0, 40) || (velho && velho.trato) || '';
  if (!totp.secretFor(ctx.chatId)) return ctx.sendTo(ctx.chatId, '⛔ Este chat não tem Google Authenticator configurado para dar crédito.');
  const s = begin(ctx.chatId, 'credito', 'totp', { tel: tel.replace(/\D/g, ''), total: v, trato: nome });
  return ask(ctx, `💳 Crédito de <b>${reais(v)}</b> para <b>${esc(nome || 'cliente')}</b> (${s.data.tel})\n⚠️ Os Pix dele saem <b>sozinhos, sem código</b>, até acabar o saldo.\n\n🔐 Manda o <b>código do Authenticator</b> para confirmar.`, [cancelRow(s)]);
}

// com credito o pix sai sem codigo, entao o codigo e pedido aqui, na hora de dar o credito
async function codigo(ctx, s, text) {
  if (!(await codigoCerto(ctx, s, text, 'dar crédito a um cliente'))) return null;
  if (!end(ctx.chatId)) return null;
  const { tel, total, trato } = s.data;
  await Config.upsert({ chave: chave(tel), valor: JSON.stringify({ tel, total, desde: new Date().toISOString(), trato }), por: ctx.name });
  return broadcast(`✅ Crédito do ${fim(tel)}${trato ? ` (${esc(trato)})` : ''} renovado: <b>${reais(total)}</b>, por ${esc(ctx.name)}.`);
}

module.exports = { saldoDe, conferir, comando, codigo, reais };
