export const orderService = {
  list: async () => [],
  get: async (id) => ({ id }),
  create: async (input) => ({ id: 'new', ...input }),
  cancel: async (_id) => {},
};
