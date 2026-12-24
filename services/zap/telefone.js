// compara telefone inteiro: so os 8 ultimos digitos podem ser de outra pessoa em outro ddd ou pais
const { Op } = require('sequelize');

const digitos = (t) => String(t || '').replace(/\D/g, '');
// o whatsapp as vezes tira o 9 do celular do brasil
const base = (t) => digitos(t).replace(/^(55\d{2})9(\d{8})$/, '$1$2');
// salvo pode ter sido escrito sem o codigo do pais (brasil ou bolivia)
const mesmo = (salvo, tel) => Boolean(digitos(salvo) && digitos(tel)) && ['', '55', '591'].some((ddi) => base(ddi + digitos(salvo)) === base(tel));

// credito e premium antigos so guardavam o final: vale pro primeiro contato que apareceu com ele
async function ehDono(cfg, tel) {
  if (cfg.tel) return mesmo(cfg.tel, tel);
  const { Contato } = require('./contatos');
  const lista = await Contato.findAll({ where: { telefone: { [Op.like]: `%${digitos(tel).slice(-8)}` } }, order: [['id', 'ASC']] });
  const primeiro = lista.find((c) => digitos(c.telefone).length >= 10);
  return !primeiro || mesmo(primeiro.telefone, tel);
}

module.exports = { mesmo, ehDono };
