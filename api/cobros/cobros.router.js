const crypto = require('crypto');
const express = require('express');
const store = require('../../services/telegram/cobro/store');

const router = express.Router();

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// aviso de pagamento do banco. BANECO_WEBHOOK_AUTH = header Authorization inteiro (ex: Bearer abc)
router.post('/notifyPaymentQR', async (req, res) => {
  const auth = process.env.BANECO_WEBHOOK_AUTH;
  if (!auth) return res.status(503).json({ responseCode: 1, message: 'Servicio no configurado' });
  if (!safeEqual(req.get('Authorization'), auth)) {
    console.warn('⚠️ Webhook Baneco com autorização inválida');
    return res.status(401).json({ responseCode: 1, message: 'No autorizado' });
  }
  const p = (req.body && (req.body.payment || req.body.Payment)) || {};
  const qrId = String(p.qrId || '');
  try {
    const cobro = /^\d{1,40}$/.test(qrId) ? await store.findByQr(qrId) : null;
    if (!cobro) return res.json({ responseCode: 1, message: 'QR no encontrado' });
    // nao confia no corpo: pergunta pro banco se ta pago mesmo
    const status = await store.refresh(cobro);
    if (status !== 'PAID') return res.json({ responseCode: 1, message: 'Pago no confirmado' });
    return res.json({ responseCode: 0, message: '' });
  } catch (err) {
    console.error('⚠️ Webhook Baneco:', err.message);
    return res.json({ responseCode: 1, message: 'Error interno' }); // o banco tenta de novo
  }
});

module.exports = router;
