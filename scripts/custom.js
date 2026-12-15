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
        throw new Error('Your URL is valid but it contains an invalid challenge. Please ask the sender to generate the URL again.');
      }
      if (encoded.length / 2 > MAX_INVENTORY_SIZE) {
        throw new Error(`Your URL is valid but it contains an invalid challenge. Inventory code contains more than ${MAX_INVENTORY_SIZE} items.`);
      }

      const inventoryIds = [];
      for (let offset = 0; offset < encoded.length; offset += 2) {
        const high = ALPHABET.indexOf(encoded[offset]);
        const low = ALPHABET.indexOf(encoded[offset + 1]);
        if (high === -1 || low === -1) throw new Error('Your URL is valid but it contains an invalid challenge. Please ask the sender to generate the URL again.');
        const id = ids[(high << 6) | low];
        if (id === undefined) throw new Error('Your URL is valid but it involves items not buyable in the shop. This challenge might have been made in a different patch.');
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
      onImportError: typeof options.onImportError === 'function' ? options.onImportError : null,
    };

    if (!globalScope.location) return;
    const rawUrl = globalScope.location.href;
    const url = new URL(rawUrl);
    if (!url.searchParams.has('i')) return;

    try {
      importFromUrl(url.toString());
    } catch (error) {
      console.warn(`Could not import inventory: ${error.message}`);
      runtime.onImportError?.(rawUrl, error);
    }
  }

  function importFromUrl(rawUrl) {
    if (!runtime) throw new Error('The shop must finish loading before a challenge can be imported.');
    let url;
    try {
      url = new URL(String(rawUrl || '').trim());
    } catch (_error) {
      throw new Error('Your URL is invalid. Please make sure there is no typo.');
    }
    if (!url.searchParams.has('i')) throw new Error('Your URL is valid but it does not contain a custom challenge. Please ask the sender to generate the URL again.');
    const inventoryIds = runtime.codec.decode(url.searchParams.get('i'));
    runtime.replaceInventory(inventoryIds);
    return inventoryIds;
  }

  function challengeUrl(itemIds) {
    if (!runtime) throw new Error('The shop must finish loading before inventory can be exported.');
    const url = new URL(globalScope.location.href);
    url.searchParams.set('i', runtime.codec.encode(itemIds));
    return url.toString();
  }

  function exportInventory() {
    const link = challengeUrl(runtime?.getInventory());
    console.info(link);
    return link;
  }

  const api = Object.freeze({ createCodec, initialize, importFromUrl, challengeUrl, exportInventory });
  globalScope.CustomInventory = api;
  globalScope.exportInventory = exportInventory;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof window !== 'undefined' ? window : globalThis));
