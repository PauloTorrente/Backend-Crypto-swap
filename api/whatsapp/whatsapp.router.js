const express = require('express');
const zap = require('../../services/zap');
const api = require('../../services/zap/api');
const { iguais, hmacSha256 } = require('../../services/seguro');

const router = express.Router();

// a meta confere o endereco uma vez
router.get('/webhook', (req, res) => {
  const ok = process.env.WHATSAPP_VERIFY_TOKEN && iguais(req.query['hub.verify_token'], process.env.WHATSAPP_VERIFY_TOKEN);
  return ok ? res.type('text/plain').send(String(req.query['hub.challenge'] || '')) : res.sendStatus(403);
});

// mensagens dos clientes. Assinatura: X-Hub-Signature-256 = sha256=<hmac hex do corpo>
router.post('/webhook', (req, res) => {
  if (!api.configured()) return res.sendStatus(503);
  const hmac = hmacSha256(process.env.WHATSAPP_APP_SECRET, req.rawBody).toString('hex');
  if (!iguais(req.get('X-Hub-Signature-256'), `sha256=${hmac}`)) {
    console.warn('⚠️ Webhook WhatsApp com assinatura inválida');
    return res.sendStatus(401);
  }
  res.sendStatus(200); // responde logo senao a meta reenvia
  return zap.receberWebhook(req.body || {});
});

module.exports = router;
