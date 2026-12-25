// rotas do robo do PC; Authorization: Bearer <ROBO_TOKEN>
const express = require('express');
const robo = require('../../services/zap/robo');
const saldo = require('../../services/telegram/saldo');
const { iguais } = require('../../services/seguro');
const { acompanhar } = require('../../services/andamento');

const router = express.Router();

router.use((req, res, next) => {
  const tk = process.env.ROBO_TOKEN;
  if (!tk || tk.length < 32) return res.sendStatus(503); // sem token forte o robo fica desligado
  return iguais(req.get('Authorization'), `Bearer ${tk}`) ? next() : res.sendStatus(401);
});

const rota = (fn) => async (req, res) => {
  try { res.json({ ok: true, r: await acompanhar(fn(req)) }); } catch (err) {
    console.error('⚠️ Robô:', err.message);
    res.status(500).json({ ok: false, erro: err.message });
  }
};

router.get('/proximo', rota(() => robo.proximo()));
router.get('/preparar', rota(() => robo.preparar()));
router.get('/saldo', rota(async () => saldo.querem()));
router.post('/saldo', rota((req) => saldo.chegou(req.body || {})));
router.post('/:id/pegar', rota((req) => robo.pegar(req.params.id, req.body || {})));
router.post('/:id/pago', rota((req) => robo.pago(req.params.id, req.body || {})));
router.post('/:id/falhou', rota((req) => robo.falhou(req.params.id, req.body || {})));
router.post('/alerta', rota((req) => robo.alerta((req.body || {}).texto)));

module.exports = router;
