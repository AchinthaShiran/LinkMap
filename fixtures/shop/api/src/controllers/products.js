export function getProduct(req, res) {
  res.json(findProduct(req.params.id));
}

function findProduct(id) {
  return { id, name: `Product ${id}` };
}
