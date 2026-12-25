// coisas basicas das mensagens: caixa ascii, dinheiro, data (nada de emoji dentro do <pre> senao desalinha)

const W = 30; // largura interna da caixa

const LABEL = 8; // largura da coluna de rótulos

const escapeHtml = (t) =>
  String(t ?? '-').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const str = (v) => (v === null || v === undefined || v === '' ? '-' : String(v));

function fmtMoney(value, currency = 'BRL') {
  const v = Number(value);
  if (!Number.isFinite(v)) return `${value} ${currency}`;
  const s = Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (v < 0 ? '-' : '') + (currency === 'BRL' ? 'R$ ' : `${currency} `) + s;
}

function fmtDate(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return String(iso);
  return d
    .toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit', month: '2-digit', year: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    })
    .replace(',', '');
}

// linha do lucro na arte; sem cambio nao mostra nada
const linhaLucro = (v) => (Number.isFinite(v) ? [`${v < 0 ? 'PREJUIZO -' : 'LUCRO +'} ${fmtMoney(Math.abs(v))}`] : []);

const docOf = (p) => {
  const d = (p && p.document) || {};
  return `${d.type || ''} ${d.number || ''}`.trim() || '-';
};

const bankOf = (p) => {
  const b = (p && p.bank) || {};
  return b.name || b.ispb || '-';
};

const center = (t) => {
  t = t.slice(0, W);
  const left = Math.floor((W - t.length) / 2);
  return ' '.repeat(left) + t + ' '.repeat(W - t.length - left);
};

const line = (t = '', align = 'center') =>
  `║${align === 'center' ? center(t) : (' ' + t).padEnd(W).slice(0, W)}║`;

const top = () => '╔' + '═'.repeat(W) + '╗';

const mid = () => '╠' + '═'.repeat(W) + '╣';

const bottom = () => '╚' + '═'.repeat(W) + '╝';

function wrap(text, width) {
  const out = [];
  let cur = '';
  for (let word of String(text).split(/\s+/).filter(Boolean)) {
    while (word.length > width) {
      if (cur) { out.push(cur); cur = ''; }
      out.push(word.slice(0, width));
      word = word.slice(width);
    }
    if (!cur) cur = word;
    else if (cur.length + 1 + word.length <= width) cur += ' ' + word;
    else { out.push(cur); cur = word; }
  }
  if (cur) out.push(cur);
  return out.length ? out : ['-'];
}

function rows(list) {
  const out = [];
  for (const [label, value] of list) {
    wrap(str(value), W - LABEL - 4).forEach((chunk, i) => {
      const prefix = i === 0 ? `${label.padEnd(LABEL)}: ` : ' '.repeat(LABEL + 2);
      out.push(line(prefix + chunk, 'left'));
    });
  }
  return out;
}

function card(header, highlight, list, footer) {
  const l = [top(), ...header.map((h) => line(h)), mid()];
  if (highlight && highlight.length) l.push(line(), ...highlight.map((h) => line(h)), line(), mid());
  l.push(...rows(list));
  if (footer && footer.length) l.push(mid(), ...footer.map((f) => line(f)));
  l.push(bottom());
  return l.join('\n');
}

const wrapPre = (title, art, extra = '') =>
  `${title}\n<pre>${escapeHtml(art)}</pre>` + (extra ? `\n${extra}` : '');

module.exports = { escapeHtml, str, fmtMoney, fmtDate, linhaLucro, docOf, bankOf, line, top, mid, bottom, card, wrapPre };
