// le o QR de pix da foto (ou o copia e cola escrito) e devolve a chave pra mandar o pix
const jsQR = require('jsqr');
const jpeg = require('jpeg-js');
const { PNG } = require('pngjs');
const brcode = require('../pix.brcode');
const pix = require('../telegram/pix/parse');

function pixels(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) {
    // png pequeno pode abrir gigante e derrubar o servidor por memoria
    if (buf.length < 24 || buf.readUInt32BE(16) * buf.readUInt32BE(20) > 20e6) throw new Error('imagem grande demais');
    const p = PNG.sync.read(buf);
    return { data: new Uint8ClampedArray(p.data), width: p.width, height: p.height };
  }
  const j = jpeg.decode(buf, { useTArray: true, maxResolutionInMP: 50, maxMemoryUsageInMB: 512 });
  return { data: new Uint8ClampedArray(j.data), width: j.width, height: j.height };
}

// metade do tamanho, ajuda quando a foto e grande ou meio tremida
function reduzir({ data, width, height }) {
  const w = width >> 1, h = height >> 1, out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((y * 2) * width + x * 2) * 4, o = (y * w + x) * 4;
    for (let k = 0; k < 4; k++) out[o + k] = data[i + k];
  }
  return { data: out, width: w, height: h };
}

function lerFoto(buf) {
  let img = pixels(buf);
  for (let i = 0; i < 3 && img.width > 200; i++, img = reduzir(img)) {
    const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
    if (r && r.data) return r.data;
  }
  return null;
}

// texto do qr da foto, ou null se nao deu pra ler
function textoDaFoto(buf) {
  try { return lerFoto(buf); } catch { return null; }
}

// { chave, tipo, nome } ou { erro } ; so serve qr com chave (o dinamico so tem link do banco que cobra)
function doCodigo(texto) {
  const q = brcode.extract(texto || '');
  if (!q) return null;
  const r = pix.parseCopiaECola(q.code);
  if (r.error) return { erro: 'invalido' };
  if (!r.q.key) return { erro: 'dinamico' };
  const k = pix.parseKey(r.q.key);
  return k ? { chave: k.key, tipo: k.type, nome: r.q.name || '', valor: r.q.amount > 0 ? r.q.amount : null } : { erro: 'invalido' };
}

function daFoto(buf) {
  const texto = textoDaFoto(buf);
  if (!texto) return { erro: 'ilegivel' };
  return doCodigo(texto) || { erro: 'naopix' };
}

module.exports = { textoDaFoto, daFoto, doCodigo };
