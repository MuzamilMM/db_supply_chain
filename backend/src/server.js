require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { pool, run } = require('./db');
const Q = require('./queries');
const { auth, errorHandler } = require('./middleware');
const { publicRouter, router: master } = require('./routes/master');
const indents = require('./routes/indents');
const orders = require('./routes/orders');
const flow = require('./routes/flow');

const app = express();
app.use(cors());
app.use(express.json());

// Public routes
app.get('/api/health', async (req, res) => {
  try { await pool.query('SELECT 1'); res.json({ status: 'ok', database: 'connected' }); }
  catch (e) { res.status(500).json({ status: 'error', database: e.message }); }
});
app.use('/api', publicRouter);

// Everything below needs a logged-in employee (Bearer token)
app.use('/api', auth, master, indents, orders, flow);

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use(errorHandler);

const PORT = Number(process.env.PORT || 4000);

if (require.main === module) {
  app.listen(PORT, () => console.log(`Procure-to-Stock API running on http://localhost:${PORT}`));

  // BR10: receipts are posted automatically after their inspection window ends
  const minutes = Number(process.env.AUTO_POST_MINUTES ?? 60);
  if (minutes > 0) {
    setInterval(async () => {
      try {
        const [{ posted }] = await run(Q.receiptAutoPost);
        if (posted > 0) console.log(`Auto-posted ${posted} receipt(s) after the inspection window`);
      } catch (e) { console.error('Auto-post failed:', e.message); }
    }, minutes * 60 * 1000);
  }
}

module.exports = app;
