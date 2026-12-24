// guarda o cambio em uso e a ultima cotacao avisada (tabela telegram_config, sobrevive a restart)
const { DataTypes } = require('sequelize');
const sequelize = require('../../../config/database');
const exchange = require('../../../api/exchange/exchange.service');

const Config = sequelize.models.TelegramConfig || require('../../../api/telegram/config.model')(sequelize, DataTypes);

const CHAVES = { uso: 'cambio_uso', ref: 'cambio_ref' };
const mem = { uso: null, ref: null };
let carregado = null;

function carregar() {
  if (!carregado) {
    carregado = Config.sync().then(async () => {
      for (const k of Object.keys(CHAVES)) {
        const c = await Config.findByPk(CHAVES[k]);
        mem[k] = c && c.valor ? JSON.parse(c.valor) : null;
      }
    }).catch((err) => { carregado = null; throw err; });
  }
  return carregado;
}

async function salvar(k, valor, por) {
  await carregar();
  await Config.upsert({ chave: CHAVES[k], valor: JSON.stringify(valor), por });
  mem[k] = valor;
}

// { BOB_BRL, BRL_BOB, por, em } ou null se ninguem escolheu (ai segue o mercado)
async function emUso() {
  await carregar();
  return mem.uso;
}

async function ultimaRef() {
  await carregar();
  return mem.ref;
}

const definir = (BOB_BRL, BRL_BOB, por) => salvar('uso', { BOB_BRL, BRL_BOB, por, em: new Date().toISOString() }, por);
const salvarRef = (foto) => salvar('ref', foto, 'bot');

// o cambio que vale: o escolhido, ou o do mercado se ninguem escolheu
const valendo = async () => (await emUso()) || mercado();

// cotacao de agora com os anuncios que entraram na conta
async function mercado() {
  const [pares, usdt] = await Promise.all([exchange.getPairRates(), exchange.getUsdtPrices()]);
  const ads = exchange.repo.detalhes;
  const lado = (m) => ({ mid: usdt[m].mid, fontes: ads[m] || usdt[m].sources });
  return { mid: pares.bob_per_brl, margin: pares.margin, BOB_BRL: pares.BOB_BRL, BRL_BOB: pares.BRL_BOB, BOB: lado('BOB'), BRL: lado('BRL'), em: new Date().toISOString() };
}

// reais multiplica, bolivianos divide
const converter = (valor, moeda, t) => (moeda === 'BRL' ? valor * t.BRL_BOB : valor / t.BOB_BRL);

// sugestao: bob->brl arredondado em centavos (2,0972 vira 2,10) e brl->bob 10 pontos abaixo (2,00)
const DIFERENCA = () => Number(process.env.CAMBIO_DIFERENCA || 0.10);
const centavos = (v) => Number(v.toFixed(2));
const brlBobDe = (bobBrl) => Number((bobBrl - DIFERENCA()).toFixed(4));
function sugestao(m) {
  const BOB_BRL = centavos(m.BOB_BRL);
  return { BOB_BRL, BRL_BOB: brlBobDe(BOB_BRL) };
}

module.exports = { emUso, ultimaRef, definir, salvarRef, valendo, mercado, converter, DIFERENCA, brlBobDe, sugestao };
