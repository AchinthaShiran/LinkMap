const { Router } = require('express');
const { createIntent } = require('../services/payments');

const router = Router();
router.post('/intent', async (req, res) => {
  res.json(await createIntent(req.body.orderId));
});

module.exports = router;
