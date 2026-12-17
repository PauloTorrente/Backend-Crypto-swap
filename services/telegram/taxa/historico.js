// movimento do dolar nas ultimas 24h, tirado da tabela pair_rate_history
const { QueryTypes } = require('sequelize');
const sequelize = require('../../../config/database');

const HORAS = 24;
const COLUNAS = 24;

const media = (fontes) => {
  const v = (fontes || []).map((f) => (Number(f.buy) + Number(f.sell)) / 2).filter(Number.isFinite);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

// uma linha por hora (a ultima de cada), do mais velho pro mais novo
async function ultimas24h() {
  const passo = (HORAS * 3600) / COLUNAS;
  const rows = await sequelize.query(
    `SELECT DISTINCT ON (floor(extract(epoch FROM created_at) / :passo)) created_at, prices
       FROM pair_rate_history
      WHERE created_at > now() - (:horas * interval '1 hour') AND prices IS NOT NULL
      ORDER BY floor(extract(epoch FROM created_at) / :passo), created_at DESC`,
    { replacements: { passo, horas: HORAS }, type: QueryTypes.SELECT }
  );
  const serie = (m) => rows.map((r) => media(r.prices[m])).filter((v) => v !== null).slice(-COLUNAS);
  return { BOB: serie('BOB'), BRL: serie('BRL') };
}

module.exports = { ultimas24h };
