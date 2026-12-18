const express = require('express');
const authController = require('./auth.controller');
const limite = require('../../middlewares/limite');

const router = express.Router();

// 10 tentativas por IP a cada 15 min, segura forca bruta na senha
router.post('/login', limite({ max: 10, janelaMs: 15 * 60000 }), authController.login);

module.exports = router;
