const items = new Map<string, string>();

export const fakeStorage = {
  items,
  reset() {
    items.clear();
  },
};

const Storage = {
  getItemSync: (key: string) => items.get(key) ?? null,
  setItemSync: (key: string, value: string) => void items.set(key, value),
  removeItemSync: (key: string) => items.delete(key),
};

export default Storage;
