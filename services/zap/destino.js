// pergunta e le pra onde vai o dinheiro do cliente
const zap = require('./api');
const t = require('./textos');
const pedidos = require('./pedidos');
const pix = require('../telegram/pix');
const { guardar, limpar } = require('./sessao');

const FOTO_MAX = 3 * 1024 * 1024;

function pedirDestino(c, p) {
  guardar(c, { passo: 'destino' });
  return zap.texto(c, t.de(c).destino[p.recebe]);
}

// chave pix, dados do banco ou foto do QR do cliente
async function lerDestino(c, p, m, texto) {
  const l = t.de(c);
  if (p.recebe === 'BRL' && m.foto) {
    const foto = await zap.baixar(m.foto);
    if (foto.length > FOTO_MAX) return zap.texto(c, l.destinoRuim.BRL);
    limpar(c);
    return pedidos.definirDestino(p, { foto: foto.toString('base64') });
  }
  const k = p.recebe === 'BOB' && pix.parseKey(texto);
  const dados = texto.replace(/\s+/g, ' ').slice(0, 200);
  const d = k ? { chave: k.key, tipo: k.type } : p.recebe === 'BRL' && /\d{5}/.test(dados.replace(/[-. ]/g, '')) && /[a-zà-ú]{3}/i.test(dados) ? { texto: dados } : null;
  if (!d) return zap.texto(c, l.destinoRuim[p.recebe]);
  guardar(c, { passo: 'destino', destino: d });
  return zap.botoes(c, l.destinoCerto(d.chave || d.texto), [[`certo:${p.id}`, l.certo], [`nova:${p.id}`, l.corrigir], [`cancelar:${p.id}`, l.cancelar]]);
}

module.exports = { pedirDestino, lerDestino };
