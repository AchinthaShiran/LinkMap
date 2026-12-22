async function createIntent(orderId) {
  return { orderId, clientSecret: 'test' };
}
module.exports = { createIntent };
