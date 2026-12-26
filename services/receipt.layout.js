// cores, textos e secoes do comprovante

const C = {
  primary: '#0a2540',
  primaryLight: '#1a3a5c',
  accent: '#00c9a7',
  danger: '#e63946',
  bg: '#f1f5f9',
  card: '#ffffff',
  text: '#1e293b',
  muted: '#64748b',
  border: '#e2e8f0',
};

const W = 1080;

const PAD = 72;

const esc = (t) =>
  String(t ?? '-').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function money(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return 'R$ ' + Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function dateTime(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return String(iso);
  const opt = { timeZone: 'America/Sao_Paulo' };
  const date = d.toLocaleDateString('pt-BR', { ...opt, day: '2-digit', month: 'long', year: 'numeric' });
  const time = d.toLocaleTimeString('pt-BR', { ...opt, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return `${date}, ${time}`;
}

function doc(d) {
  if (!d) return null;
  const type = typeof d === 'object' ? d.type : null;
  const num = String(typeof d === 'object' ? d.number : d);
  const digits = num.replace(/\D/g, '');
  if (!num.includes('*') && digits.length === 14) {
    return `CNPJ ${digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')}`;
  }
  if (!num.includes('*') && digits.length === 11) {
    return `CPF ${digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')}`;
  }
  return `${type ? type + ' ' : ''}${num}`;
}

// Quebra de linha aproximada (Inter ~0.55em por caractere)
function wrap(text, fontSize, maxWidth) {
  const max = Math.max(8, Math.floor(maxWidth / (fontSize * 0.62)));
  const out = [];
  let cur = '';
  for (let word of String(text).split(/\s+/).filter(Boolean)) {
    while (word.length > max) {
      if (cur) { out.push(cur); cur = ''; }
      out.push(word.slice(0, max));
      word = word.slice(max);
    }
    if (!cur) cur = word;
    else if ((cur + ' ' + word).length <= max) cur += ' ' + word;
    else { out.push(cur); cur = word; }
  }
  if (cur) out.push(cur);
  return out.length ? out : ['-'];
}

// Monta as seções a partir do payload da GOWD (Pix enviado)
function sectionsFrom(p) {
  const r = p.receiver || {};
  const rb = r.bank || {};
  const o = p.ownerBank || {};
  const ob = o.bank || {};
  const pixKey = rb.pix && rb.pix.key ? `${rb.pix.type ? rb.pix.type + ' ' : ''}${rb.pix.key}` : null;
  const agConta = [ob.branch && `Ag ${ob.branch}`, ob.account && `Conta ${ob.account}`].filter(Boolean).join(' · ');

  const s = [
    {
      title: 'Destinatário',
      rows: [
        ['Nome', r.name],
        ['Documento', doc(r.document)],
        ['Instituição', rb.name || rb.ispb],
        ['Chave Pix', pixKey],
      ],
    },
    {
      title: 'Origem',
      rows: [
        ['Nome', o.name],
        ['Documento', doc(o.document)],
        ['Instituição', ob.name || ob.ispb],
        ['Agência / Conta', agConta || null],
      ],
    },
    {
      title: 'Transação',
      rows: [
        ['ID E2E', p.endToEndId],
        ['ID da operação', p.id],
        ['Descrição', p.description || null],
      ],
    },
  ];
  return s.map((sec) => ({ ...sec, rows: sec.rows.filter(([, v]) => v) })).filter((sec) => sec.rows.length);
}

module.exports = { C, W, PAD, esc, money, dateTime, doc, wrap, sectionsFrom };
