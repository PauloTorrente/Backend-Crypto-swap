// liga o contato do whatsapp com o cliente do KYC pelo nome da agenda ("3 Samuel")
const { Op, DataTypes } = require('sequelize');
const sequelize = require('../../config/database');
const kyc = require('../telegram/kyc.client');

const { Contato, Pedido } = require('../../api/whatsapp/whatsapp.models')(sequelize, DataTypes);

let pronto = null;
const ensure = () => {
  pronto = pronto || Contato.sync().then(() => Pedido.sync()).catch((err) => { pronto = null; throw err; });
  return pronto;
};

const digitos = (x) => String(x || '').replace(/\D/g, '') || null;
const limpo = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// acha ou cria; o cliente pode vir com telefone, com user_id ou com os dois
async function achar({ telefone, user_id, perfil }) {
  await ensure();
  const tel = digitos(telefone);
  const ou = [tel && { telefone: tel }, user_id && { user_id }].filter(Boolean);
  if (!ou.length) return null;
  let c = await Contato.findOne({ where: { [Op.or]: ou }, order: [['id', 'ASC']] });
  const novo = !c || Boolean(perfil && !c.perfil && !c.kyc_id); // so a equipe tinha escrito, ou so estava na agenda
  if (!c) c = await Contato.create({ telefone: tel, user_id: user_id || null, perfil: perfil || null });
  else {
    const muda = {};
    if (tel && !c.telefone) muda.telefone = tel;
    if (user_id && !c.user_id) muda.user_id = user_id;
    if (perfil && perfil !== c.perfil) muda.perfil = perfil;
    // telefone ou user_id ja em outra linha: segue com o contato que achou
    if (Object.keys(muda).length) await c.update(muda).catch((err) => { console.error('⚠️ Contato do WhatsApp:', err.message); return c.reload(); });
  }
  return { c, novo };
}

// lista do kyc guardada 2 min; o codigo tem que ser exato (a busca por 3 traz 13, 30...)
let cache = null;
async function clientes() {
  if (!cache || Date.now() - cache.em > 120000) cache = { em: Date.now(), lista: (await kyc.search('')) || [] };
  return cache.lista;
}
const porCodigo = async (cod) => (await clientes()).find((k) => Number(k.codigo) === Number(String(cod).replace(',', '.'))) || null;
const noKyc = async (c) => (c.kyc_id ? (await clientes()).find((k) => k.id === c.kyc_id) || null : null);

const ligar = (c, k, por) => c.update({ kyc_id: k.id, kyc_codigo: String(k.codigo), kyc_nome: k.nome, ligado_por: por });

// "3 Samuel" -> { codigo: 3, nome: Samuel }
function lerAgenda(nome) {
  const m = String(nome || '').trim().match(/^#?(\d{1,6}(?:[.,]\d+)?)\s*[-·.:]?\s+(.+)$/);
  return m ? { codigo: m[1], nome: m[2] } : null;
}

// so liga sozinho se o codigo existir e o primeiro nome bater com o kyc
async function daAgenda({ telefone, user_id, nome }) {
  const a = lerAgenda(nome);
  const r = await achar({ telefone, user_id });
  if (!r) return null;
  const { c } = r;
  if (c.agenda !== nome) await c.update({ agenda: nome });
  if (!a) return null;
  const k = await porCodigo(a.codigo);
  if (k && c.kyc_id === k.id) return null;
  const bate = k && limpo(k.nome).split(/\s+/).includes(limpo(a.nome).split(/\s+/)[0]);
  // ja ligado a outro cliente, ou nome diferente: uma pessoa decide
  if (!bate || c.kyc_id) return { c, duvida: !k ? `código ${a.codigo} não existe no KYC` : `no KYC o código ${a.codigo} é ${k.nome}` };
  await ligar(c, k, 'agenda');
  return null;
}

const rotulo = (c) => (c.kyc_id ? `${String(c.kyc_codigo).replace(/\.0+$/, '')} · ${c.kyc_nome}` : c.agenda || c.perfil || 'sem nome');
const pausado = (c) => Boolean(c.pausa_ate && new Date(c.pausa_ate) > new Date());
const pausar = (c, horas = 2) => c.update({ pausa_ate: horas ? new Date(Date.now() + horas * 3600000) : null });

module.exports = { Contato, Pedido, ensure, achar, porCodigo, noKyc, ligar, lerAgenda, daAgenda, rotulo, pausado, pausar };
