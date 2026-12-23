// sinal do lucro do cambio em uso: verde, amarelo (tolera e avisa) e vermelho (para o automatico)
const ALVO = () => Number(process.env.CAMBIO_LUCRO_ALVO || 0.035);
const AMARELO = () => Number(process.env.CAMBIO_LUCRO_AMARELO || 0.03);
const MIN = () => Number(process.env.CAMBIO_LUCRO_MIN || 0.025); // abaixo disso e vermelho

const n = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

// o pior lado do cambio em uso contra o meio do mercado (bob por real)
const lucroDe = (uso, mid) => Math.min(uso.BOB_BRL - mid, mid - uso.BRL_BOB);

// entre o amarelo e o alvo mantem o sinal anterior, pra nao ficar piscando
function sinal(lucro, antes) {
  if (lucro < 0) return 'prejuizo';
  if (lucro < MIN()) return 'vermelho';
  if (lucro <= AMARELO()) return 'amarelo';
  if (lucro >= ALVO()) return 'verde';
  return !antes || antes === 'verde' ? 'verde' : 'amarelo';
}

const TEXTO = {
  amarelo: (l) => `🟡 <b>Sinal amarelo: lucro em ${n(l)} por real</b> (alvo ${n(ALVO())}). Ainda tolerável, o automático segue.`,
  vermelho: (l) => `🔴 <b>Sinal vermelho: lucro em ${n(l)} por real</b>, abaixo de ${n(MIN())}. O automático PAROU: Pix, robô e novas cotações vão para a equipe.`,
  prejuizo: (l) => `🚨 <b>Prejuízo: ${n(l)} por real.</b> O automático está parado.`,
  verde: (l) => `🟢 <b>Lucro voltou para ${n(l)} por real.</b> Automático liberado.`,
};

// texto do aviso quando o sinal muda; amarelo voltando pra verde nao precisa avisar
function aviso(antes, agora, lucro) {
  if (agora === (antes || 'verde')) return null;
  if (agora === 'verde' && antes === 'amarelo') return null;
  return TEXTO[agora](lucro);
}

module.exports = { ALVO, AMARELO, MIN, lucroDe, sinal, aviso };
