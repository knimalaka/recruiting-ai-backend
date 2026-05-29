import { Router } from 'express';
import { db } from '../db/client.js';
import { userGuard } from '../middleware/userGuard.js';

export const usersRouter = Router();
usersRouter.use(userGuard);

// List all users
usersRouter.get('/', async (req, res, next) => {
  try {
    const users = await db.user.findMany({ orderBy: { createdAt: 'asc' } });
    res.json(users);
  } catch (e) { next(e); }
});

// Add user to allowlist
usersRouter.post('/', async (req, res, next) => {
  try {
    const { email, name } = req.body;
    if (!email) return res.status(400).json({ error: 'email required' });
    const user = await db.user.upsert({
      where: { email },
      update: { active: true, name: name || undefined },
      create: { email, name: name || null },
    });
    res.status(201).json(user);
  } catch (e) { next(e); }
});

// Activate / deactivate user
usersRouter.patch('/:id', async (req, res, next) => {
  try {
    const { active, name } = req.body;
    const user = await db.user.update({
      where: { id: req.params.id },
      data: {
        ...(active !== undefined && { active }),
        ...(name !== undefined && { name }),
      },
    });
    res.json(user);
  } catch (e) { next(e); }
});
