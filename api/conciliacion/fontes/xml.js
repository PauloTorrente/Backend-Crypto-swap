const JSZip = require('jszip');

// o .xlsx do Banco Economico vem do .NET com caminho absoluto que o exceljs nao abre, entao le o XML na mao
const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = s =>
  s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(parseInt(e[1].toLowerCase() === 'x' ? e.slice(2) : e.slice(1), e[1].toLowerCase() === 'x' ? 16 : 10)) : XML_ENTITIES[e] ?? m
  );
const tag = name => `<(?:\\w+:)?${name}`;
const close = name => `</(?:\\w+:)?${name}>`;
const texts = xml => [...xml.matchAll(new RegExp(`${tag('t')}(?:\\s[^>]*)?>([\\s\\S]*?)${close('t')}`, 'g'))].map(m => unescapeXml(m[1])).join('');
const colIndex = ref => [...ref.replace(/\d+/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

// → [[valores da linha 1 por coluna (1 = A)], ...], só a primeira aba, tudo como texto
async function readFirstSheet(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const sheetFile = Object.keys(zip.files)
    .filter(f => /^\/?xl\/worksheets\/[^/]+\.xml$/.test(f))
    .sort()[0];
  if (!sheetFile) throw new Error('Planilha sem abas');
  const sharedFile = zip.file(/^\/?xl\/sharedStrings\.xml$/)[0];
  const shared = sharedFile
    ? [...(await sharedFile.async('string')).matchAll(new RegExp(`${tag('si')}>([\\s\\S]*?)${close('si')}`, 'g'))].map(m => texts(m[1]))
    : [];

  const xml = await zip.file(sheetFile).async('string');
  const rows = [];
  for (const [, attrs, body] of xml.matchAll(new RegExp(`${tag('row')}\\s([^>]*)>([\\s\\S]*?)${close('row')}`, 'g'))) {
    const r = +attrs.match(/\br="(\d+)"/)[1];
    const values = [];
    for (const [, cAttrs, cBody = ''] of body.matchAll(new RegExp(`${tag('c')}\\s([^>]*?)(?:/>|>([\\s\\S]*?)${close('c')})`, 'g'))) {
      const ref = cAttrs.match(/\br="([A-Z]+\d+)"/)[1];
      const type = cAttrs.match(/\bt="(\w+)"/)?.[1];
      const v = cBody.match(new RegExp(`${tag('v')}>([\\s\\S]*?)${close('v')}`))?.[1];
      values[colIndex(ref)] = type === 's' ? shared[+v] : type === 'inlineStr' ? texts(cBody) : v === undefined ? '' : unescapeXml(v);
    }
    rows[r] = values;
  }
  return rows;
}

module.exports = { readFirstSheet };
