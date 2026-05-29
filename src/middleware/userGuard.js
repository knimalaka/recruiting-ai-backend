import { db } from '../db/client.js';

export async function userGuard(req, res, next) {
  const email = req.session?.user?.email;
  if (!email) return res.status(401).json({ error: 'Not authenticated' });

  const user = await db.user.findUnique({ where: { email } });
  if (!user || !user.active) return res.status(401).json({ error: 'Not authorized' });

  next();
}
