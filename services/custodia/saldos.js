// saldos da custodia: banco economico e gowd pela api, o resto (picpay, binance, caixa) informado no bot
const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');
const baneco = require('../baneco.service');
const gowd = require('../gowd.service');
const exchange = require('../../api/exchange/exchange.service');

const Config = require('../../api/telegram/config.model')(sequelize, DataTypes);
const CHAVE = 'custodia_manual';
const MOEDAS = ['BOB', 'BRL', 'USDT'];

let pronto = false;
async function lerManual() {
  if (!pronto) { await Config.sync(); pronto = true; }
  const c = await Config.findByPk(CHAVE);
  try { return c ? JSON.parse(c.valor) : {}; } catch { return {}; }
}
const salvarManual = (obj, por) => Config.upsert({ chave: CHAVE, valor: JSON.stringify(obj), por });

async function ajustar(nome, saldo, moeda, por) {
  const m = await lerManual();
  m[nome] = { saldo, moeda, por, em: new Date().toISOString() };
  await salvarManual(m, por);
}

async function remover(nome, por) {
  const m = await lerManual();
  if (!m[nome]) return false;
  delete m[nome];
  await salvarManual(m, por);
  return true;
}

const hojeBolivia = () => new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);

// cada conta que falhar vira linha com erro em vez de derrubar o relatorio
async function lerContas() {
  const contas = [];
  if (baneco.configured()) {
    try {
      const { header } = await baneco.queryMovements({ startDate: hojeBolivia(), endDate: hojeBolivia() });
      contas.push({ conta: 'Banco Económico', moeda: 'BOB', saldo: Number(header && header.balanceAvailable), origem: 'API' });
    } catch (err) { contas.push({ conta: 'Banco Económico', moeda: 'BOB', saldo: null, origem: 'API', erro: err.message }); }
  }
  if (gowd.configured()) {
    try {
      const b = await gowd.getBalances();
      for (const [tipo, nome] of [['PAYMENT', 'GOWD (PAYMENT)'], ['ADMINISTRATIVE', 'GOWD (ADMINISTRATIVE)']]) {
        const v = b[tipo] || {};
        if (v.error) contas.push({ conta: nome, moeda: 'BRL', saldo: null, origem: 'API', erro: v.error });
        else if (Number(v.balance)) contas.push({ conta: nome, moeda: 'BRL', saldo: Number(v.balance), origem: 'API' });
      }
    } catch (err) { contas.push({ conta: 'GOWD', moeda: 'BRL', saldo: null, origem: 'API', erro: err.message }); }
  }
  for (const [nome, v] of Object.entries(await lerManual())) {
    contas.push({ conta: nome.charAt(0).toUpperCase() + nome.slice(1), moeda: v.moeda, saldo: Number(v.saldo), origem: `manual (${v.por || '?'})`, em: v.em });
  }
  return contas;
}

// preco de 1 USDT em cada moeda (media das corretoras)
async function precos() {
  const p = await exchange.getUsdtPrices();
  return { BOB: p.BOB && p.BOB.mid, BRL: p.BRL && p.BRL.mid, USDT: 1 };
}

// junta saldos e precos: cada conta com o valor em usdt e o % do total
function calcular(contas, preco, em = new Date()) {
  const linhas = contas.map((c) => {
    const p = preco[c.moeda];
    const usdt = Number.isFinite(c.saldo) && p ? c.saldo / p : null;
    return { ...c, preco: p || null, usdt };
  });
  const total = linhas.reduce((s, l) => s + (l.usdt || 0), 0);
  linhas.forEach((l) => { l.pct = total && l.usdt !== null ? l.usdt / total : null; });
  return { em, linhas, total, preco, totalBrl: preco.BRL ? total * preco.BRL : null };
}

async function custodiaAgora() {
  const [contas, preco] = await Promise.all([lerContas(), precos()]);
  return calcular(contas, preco);
}

module.exports = { custodiaAgora, calcular, ajustar, remover, lerManual, MOEDAS };
