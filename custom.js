(function exposeCustomInventory(globalScope) {
  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const MAX_INVENTORY_SIZE = 6;
  const MAX_ENCODED_ITEMS = ALPHABET.length ** 2;
  let runtime = null;

  function createCodec(itemIds) {
    const ids = [...new Set((itemIds || []).map(String))]
      .sort((left, right) => Number(left) - Number(right));
    if (ids.length > MAX_ENCODED_ITEMS) {
      throw new Error(`Inventory codec supports at most ${MAX_ENCODED_ITEMS} buyable items.`);
    }

    const indexById = new Map(ids.map((id, index) => [id, index]));

    function encode(inventoryIds) {
      if (!Array.isArray(inventoryIds) || inventoryIds.length > MAX_INVENTORY_SIZE) {
        throw new Error(`Inventory must contain at most ${MAX_INVENTORY_SIZE} items.`);
      }

      return inventoryIds
        .map((id) => {
          const index = indexById.get(String(id));
          if (index === undefined) throw new Error(`Item ${id} cannot be bought in this shop.`);
          return index;
        })
        .sort((left, right) => left - right)
        .map((index) => `${ALPHABET[index >> 6]}${ALPHABET[index & 63]}`)
        .join('');
    }

    function decode(encoded) {
      if (typeof encoded !== 'string' || encoded.length % 2 !== 0) {
        throw new Error('Inventory code must contain complete two-character item indexes.');
      }
      if (encoded.length / 2 > MAX_INVENTORY_SIZE) {
        throw new Error(`Inventory code contains more than ${MAX_INVENTORY_SIZE} items.`);
      }

      const inventoryIds = [];
      for (let offset = 0; offset < encoded.length; offset += 2) {
        const high = ALPHABET.indexOf(encoded[offset]);
        const low = ALPHABET.indexOf(encoded[offset + 1]);
        if (high === -1 || low === -1) throw new Error('Inventory code contains an invalid character.');
        const id = ids[(high << 6) | low];
        if (id === undefined) throw new Error('Inventory code refers to an unavailable shop item.');
        inventoryIds.push(id);
      }
      return inventoryIds;
    }

    return Object.freeze({ encode, decode, itemCount: ids.length });
  }

  function initialize(options) {
    if (!options || typeof options.getInventory !== 'function' || typeof options.replaceInventory !== 'function') {
      throw new Error('Custom inventory requires getInventory and replaceInventory callbacks.');
    }

    runtime = {
      codec: createCodec(options.itemIds),
      getInventory: options.getInventory,
      replaceInventory: options.replaceInventory,
    };

    if (!globalScope.location) return;
    const url = new URL(globalScope.location.href);
    if (!url.searchParams.has('i')) return;

    try {
      runtime.replaceInventory(runtime.codec.decode(url.searchParams.get('i')));
    } catch (error) {
      console.warn(`Could not import inventory: ${error.message}`);
    }
  }

  function exportInventory() {
    if (!runtime) throw new Error('The shop must finish loading before inventory can be exported.');
    const url = new URL(globalScope.location.href);
    url.searchParams.set('i', runtime.codec.encode(runtime.getInventory()));
    const link = url.toString();
    console.info(link);
    return link;
  }

  const api = Object.freeze({ createCodec, initialize, exportInventory });
  globalScope.CustomInventory = api;
  globalScope.exportInventory = exportInventory;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof window !== 'undefined' ? window : globalThis));
