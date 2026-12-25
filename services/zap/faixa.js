// faixas por valor em usdt: ate 200 sai sozinho, ate 1000 pede o authenticator, acima e atendimento pessoal
const exchange = require('../../api/exchange/exchange.service');
const estado = require('../telegram/taxa/estado');
const semaforo = require('../telegram/taxa/semaforo');

const AUTO = () => Number(process.env.FAIXA_AUTO_USDT || 200);
const PESSOAL = () => Number(process.env.FAIXA_PESSOAL_USDT || 1000);
const LUCRO_MIN = semaforo.MIN; // sinal vermelho para o automatico

// quanto o pedido vale em usdt pelo preco do mercado em reais
async function usdt(p) {
  const u = await exchange.getUsdtPrices();
  return Number(p.brl) / u.BRL.mid;
}

// lucro do pedido contra o meio do mercado de agora (bob por real)
async function lucro(p) {
  const { mid } = await estado.mercado();
  return p.recebe === 'BOB' ? Number(p.taxa) - mid : mid - Number(p.taxa);
}

// 'auto', 'totp' ou 'pessoal'; sem lucro bom nunca vai sozinho
async function de(p) {
  if (p.destino && p.destino.direto) return 'totp'; // sem cambio nunca vai sem codigo
  // credito pre-pago: o codigo foi pedido no /credito, aqui sai sozinho em qualquer valor (sem cambio definido vai pra equipe)
  if (p.destino && p.destino.credito) return Number(p.taxa) > 0 ? 'auto' : 'totp';
  const v = await usdt(p);
  if (v >= PESSOAL()) return 'pessoal';
  if (v > AUTO()) return 'totp';
  return (await lucro(p)) >= LUCRO_MIN() - 1e-6 ? 'auto' : 'totp';
}

module.exports = { AUTO, PESSOAL, LUCRO_MIN, usdt, lucro, de };
