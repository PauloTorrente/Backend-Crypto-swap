const jwt = require('jsonwebtoken');

// sem JWT_SECRET forte ninguem loga, melhor que assinar token com senha padrao
function jwtSecret() {
  const s = process.env.JWT_SECRET || '';
  return s.length >= 32 ? s : null;
}

function verifyToken(req, res, next) {
  const secret = jwtSecret();
  if (!secret) return res.status(503).json({ message: 'Auth not configured' });
  const [tipo, token] = String(req.headers.authorization || '').split(' ');
  if (tipo !== 'Bearer' || !token) return res.status(401).json({ message: 'Token is required' });

  try {
    req.user = jwt.verify(token, secret, { algorithms: ['HS256'] });
    next();
  } catch {
    res.status(401).json({ message: 'Unauthorized' });
  }
}

function checkAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ message: 'Access denied: admin only' });
  next();
}

const exigirAdmin = [verifyToken, checkAdmin];

module.exports = { jwtSecret, verifyToken, checkAdmin, exigirAdmin };
