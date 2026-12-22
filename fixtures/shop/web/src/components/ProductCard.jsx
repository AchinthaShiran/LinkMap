import { useEffect, useState } from 'react';

export function ProductCard({ id }) {
  const [product, setProduct] = useState(null);
  useEffect(() => {
    fetch(`/api/products/${id}`).then((r) => r.json()).then(setProduct);
  }, [id]);
  return <div>{product?.name}</div>;
}

// Third-party call: no endpoint in the workspace, so it must stay unresolved.
export const trackView = (id) => fetch('https://analytics.example.com/v1/events', { method: 'POST', body: id });
