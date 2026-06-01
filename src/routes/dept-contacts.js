import { Router } from 'express';
import { db } from '../db/client.js';
import { userGuard } from '../middleware/userGuard.js';

export const deptContactsRouter = Router();
deptContactsRouter.use(userGuard);

deptContactsRouter.get('/', async (req, res, next) => {
  try {
    const contacts = await db.deptContact.findMany({ orderBy: [{ department: 'asc' }, { createdAt: 'asc' }] });
    res.json(contacts);
  } catch (e) { next(e); }
});

deptContactsRouter.post('/', async (req, res, next) => {
  try {
    const { department, name, email } = req.body;
    if (!department || !email) return res.status(400).json({ error: 'department and email required' });
    const contact = await db.deptContact.create({ data: { department, name: name || null, email } });
    res.status(201).json(contact);
  } catch (e) { next(e); }
});

deptContactsRouter.delete('/:id', async (req, res, next) => {
  try {
    await db.deptContact.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (e) { next(e); }
});
