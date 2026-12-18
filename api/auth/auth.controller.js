const authService = require('./auth.service');
const { notifyLogin } = require('../../services/telegram');

const texto = (v, max) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);

async function login(req, res) {
  const email = texto(req.body?.email, 200)?.trim();
  const password = texto(req.body?.password, 200);
  const info = { email, ip: req.ip, user_agent: req.headers['user-agent'] };
  if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });

  try {
    const token = await authService.authenticateUser(email, password);
    if (!token) {
      notifyLogin({ ...info, success: false, reason: 'Email ou senha inválidos' });
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    notifyLogin({ ...info, success: true });
    res.json({ token });
  } catch (error) {
    console.error('❌ Login error:', error.message);
    notifyLogin({ ...info, success: false, reason: 'Erro no servidor' });
    res.status(500).json({ message: 'Server error during login' });
  }
}

module.exports = { login };
