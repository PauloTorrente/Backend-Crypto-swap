const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../users/users.model');
const { jwtSecret } = require('../../middlewares/auth.middleware');

// hash qualquer pra comparar quando o email nao existe, assim o tempo de resposta nao entrega quem tem conta
const HASH_FALSO = bcrypt.hashSync('nao-existe', 10);

async function authenticateUser(email, password) {
  const secret = jwtSecret();
  if (!secret) throw new Error('JWT_SECRET ausente ou curto');

  const user = await User.findOne({ where: { email } });
  const ok = await bcrypt.compare(password, user ? user.password : HASH_FALSO);
  if (!user || !ok) return null;

  return jwt.sign({ id: user.id, role: user.role }, secret, { expiresIn: '4h', algorithm: 'HS256' });
}

module.exports = { authenticateUser };
