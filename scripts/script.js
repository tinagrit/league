const PATCH_VERSION = "16.24.1";

const DRAGONTAIL_PATH = `dragontail/${PATCH_VERSION}`;
const DATA_PATH = `${DRAGONTAIL_PATH}/data/en_US/item.json`;
const SHOP_CATEGORIES_PATH = 'scripts/categories.json';
const PASSIVE_PATH = 'scripts/passive.json';
const GROUPS_PATH = 'scripts/groups.json';
const ITEM_IMAGE_PATH = `${DRAGONTAIL_PATH}/img/item/`;
const STARTING_GOLD = 20000;
const UTILITY_IDS = ['2138', '2139', '2140'];
const BOOT_IDS = ['1001', '3006', '3008', '3009', '3020', '3047', '3111', '3158'];
const EPIC_BOOT_IDS = BOOT_IDS.filter((id) => id !== '1001');
const JUNGLE_COMPANION_IDS = new Set(['1101', '1102', '1103', '1105', '1106', '1107', '2421']);
const TIER_ORDER = ['Starter', 'Basic', 'Epic', 'Legendary'];
const BUILD_GRID_SIZE = 6;
const ADAPTIVE_FORCE_TARGET = 'ability-power';
const DEBUG_SHOW_RANDOM_BUILD = true;
const GAME_MODES = [
  { id: 'random', label: 'RANDOM BUILD', startLabel: 'START RANDOM' },
  { id: 'create-custom', label: 'CREATE CUSTOM', startLabel: 'SHARE' },
  { id: 'import-custom', label: 'IMPORT CUSTOM', startLabel: 'IMPORT' },
];

const FILTERS = {
  Damage: { label: 'AD', tags: ['Damage'] },
  CriticalStrike: { label: 'Crit', tags: ['CriticalStrike'] },
  AttackSpeed: { label: 'Attack Speed', tags: ['AttackSpeed'] },
  OnHit: { label: 'On-hit', tags: ['OnHit'] },
  ArmorPenetration: { label: 'Armor Pen', tags: ['ArmorPenetration'] },
  SpellDamage: { label: 'AP', tags: ['SpellDamage'] },
  Mana: { label: 'Mana & Regen', tags: ['Mana', 'ManaRegen'] },
  MagicPenetration: { label: 'Magic Pen', tags: ['MagicPenetration'] },
  Health: { label: 'Health & Regen', tags: ['Health', 'HealthRegen'] },
  Armor: { label: 'Armor', tags: ['Armor'] },
  SpellBlock: { label: 'MR', tags: ['SpellBlock'] },
  AbilityHaste: { label: 'Ability Haste', tags: ['AbilityHaste', 'CooldownReduction'] },
  Movement: { label: 'Movement', tags: ['Boots', 'NonbootsMovement'] },
  Sustain: { label: 'Lifesteal & Omnivamp', tags: ['LifeSteal', 'SpellVamp'] },
};

const initialGameState = () => ({
  rootId: null,
  detailId: null,
  filters: new Set(),
  role: 'All',
  catalogGroup: 'all',
  query: '',
  gold: STARTING_GOLD,
  inventory: [],
  score: 0,
  gameMode: GAME_MODES[0].id,
  gameStarted: false,
  gameStartedAt: null,
  randomTargetItemIds: [],
  randomTargetStats: null,
  hasImportedTarget: false,
  importedTargetItemIds: [],
  importedTargetStats: null,
  history: [],
  sellMode: false,
  buildOverflowOpen: false,
});

const state = {
  allItems: new Map(),
  items: new Map(),
  shopCategories: new Map(),
  itemGroups: new Map(),
  passives: [],
  ...initialGameState(),
};

const elements = {
  shop: document.querySelector('#shop'),
  shopClosed: document.querySelector('#shopClosed'),
  search: document.querySelector('#itemSearch'),
  itemGrid: document.querySelector('#itemGrid'),
  inventory: document.querySelector('#inventory'),
  gold: document.querySelector('#goldValue'),
  sell: document.querySelector('#sellButton'),
  undo: document.querySelector('#undoButton'),
  buildsInto: document.querySelector('#buildsInto'),
  recipeTree: document.querySelector('#recipeTree'),
  itemDetails: document.querySelector('#itemDetails'),
  purchase: document.querySelector('#purchaseButton'),
  start: document.querySelector('#startButton'),
  modeSetupControls: document.querySelector('#modeSetupControls'),
  activeGameControls: document.querySelector('#activeGameControls'),
  gameStopwatch: document.querySelector('#gameStopwatch'),
  end: document.querySelector('#endButton'),
  endDialog: document.querySelector('#endDialog'),
  endProgress: document.querySelector('#endProgress'),
  endTrack: document.querySelector('#endTrack'),
  endTip: document.querySelector('#endTip'),
  endClose: document.querySelector('#endClose'),
  endScore: document.querySelector('#endScore'),
  endShare: document.querySelector('#endShare'),
  endTime: document.querySelector('#endTime'),
  endInventory: document.querySelector('#endInventory'),
  endAnswer: document.querySelector('#endAnswer'),
  showAnswer: document.querySelector('#showAnswer'),
  endRetry: document.querySelector('#endRetry'),
  gameModeLabel: document.querySelector('#gameModeLabel'),
  previousGameMode: document.querySelector('#previousGameMode'),
  nextGameMode: document.querySelector('#nextGameMode'),
  instructionsButton: document.querySelector('#instructionsButton'),
  instructionsPopover: document.querySelector('#instructionsPopover'),
  targetStats: document.querySelector('.target-stats-section'),
  currentStats: document.querySelector('.player-stats-section'),
  catalogShell: document.querySelector('.catalog-shell'),
  detailPanel: document.querySelector('#detailPanel'),
  shopLockOverlay: document.querySelector('#shopLockOverlay'),
  customPopup: document.querySelector('#customPopup'),
  customPopupTitle: document.querySelector('#customPopupTitle'),
  customPopupMessage: document.querySelector('#customPopupMessage'),
  customPopupInput: document.querySelector('#customPopupInput'),
  customShareText: document.querySelector('#customShareText'),
  customPopupError: document.querySelector('#customPopupError'),
  customPopupCancel: document.querySelector('#customPopupCancel'),
  customPopupConfirm: document.querySelector('#customPopupConfirm'),
};

const numberFormat = new Intl.NumberFormat('en-US', { useGrouping: false });
let penetrationOverflowFrame = 0;
let penetrationResizeObserver;
let penetrationMutationObserver;
let customPopupMode = null;
let stopwatchInterval = null;

function itemImage(item) {
  return `${ITEM_IMAGE_PATH}${item.image.full}`;
}

function formatPrice(value) {
  return value === 0 ? 'Free' : numberFormat.format(value);
}

function formatStopwatch(elapsedMilliseconds) {
  const totalSeconds = Math.max(0, Math.floor(elapsedMilliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(totalSeconds % 60).padStart(2, '0')}`;
}

function updateStopwatch() {
  const elapsed = state.gameStartedAt ? Date.now() - state.gameStartedAt : 0;
  elements.gameStopwatch.textContent = formatStopwatch(elapsed);
}

function syncRunningGameControls() {
  const isRunning = state.gameStarted && (state.gameMode === 'random' || state.gameMode === 'import-custom');
  elements.modeSetupControls.hidden = isRunning;
  elements.activeGameControls.hidden = !isRunning;

  if (isRunning) {
    if (!state.gameStartedAt) state.gameStartedAt = Date.now();
    updateStopwatch();
    if (!stopwatchInterval) stopwatchInterval = window.setInterval(updateStopwatch, 1000);
    return;
  }

  if (stopwatchInterval) window.clearInterval(stopwatchInterval);
  stopwatchInterval = null;
  state.gameStartedAt = null;
  elements.gameStopwatch.textContent = formatStopwatch(0);
}

function renderGameMode() {
  const mode = GAME_MODES.find(({ id }) => id === state.gameMode) || GAME_MODES[0];
  elements.gameModeLabel.textContent = mode.label;
  if (mode.id === 'create-custom') elements.start.textContent = 'SHARE';
  else if (mode.id === 'import-custom' && state.hasImportedTarget) elements.start.textContent = 'START CUSTOM';
  else elements.start.textContent = mode.startLabel;
  elements.start.dataset.gameMode = mode.id;
  elements.targetStats.hidden = mode.id === 'create-custom';
  const shopLocked = isShopUiLocked();
  elements.shopLockOverlay.hidden = !shopLocked;
  elements.shopLockOverlay.setAttribute('aria-hidden', String(!shopLocked));
  elements.catalogShell.inert = shopLocked;
  elements.detailPanel.inert = shopLocked;
  syncRunningGameControls();
  renderTargetStats();
}

function cycleGameMode(direction) {
  const currentIndex = GAME_MODES.findIndex(({ id }) => id === state.gameMode);
  const nextIndex = (currentIndex + direction + GAME_MODES.length) % GAME_MODES.length;
  state.gameMode = GAME_MODES[nextIndex].id;
  state.gameStarted = false;
  state.gameStartedAt = null;
  state.randomTargetItemIds = [];
  state.randomTargetStats = null;
  state.inventory = [];
  state.history = [];
  state.sellMode = false;
  state.gold = STARTING_GOLD;
  if (elements.shop.contains(document.activeElement)) document.activeElement.blur();
  renderGameMode();
  renderAllDynamic();
}

function isShopUiLocked() {
  return state.gameMode === 'import-custom' && (!state.hasImportedTarget || !state.gameStarted);
}

function canPurchaseItems() {
  if (state.gameMode === 'create-custom') return true;
  if (state.gameMode === 'random') return state.gameStarted;
  if (state.gameMode === 'import-custom') return state.hasImportedTarget && state.gameStarted;
  return false;
}

function setInstructionsOpen(shouldOpen) {
  elements.instructionsPopover.hidden = !shouldOpen;
  elements.instructionsButton.setAttribute('aria-expanded', String(shouldOpen));
}

function closeCustomPopup() {
  elements.customPopup.hidden = true;
  elements.customPopupError.hidden = true;
  customPopupMode = null;
}

async function openSharePopup() {
  customPopupMode = 'share';
  elements.customPopupTitle.textContent = 'Share Custom Challenge';
  elements.customPopupMessage.textContent = 'Copy this URL to share your custom challenge!';
  elements.customPopupInput.hidden = true;
  elements.customShareText.hidden = false;
  elements.customPopupError.hidden = true;
  elements.customPopupCancel.hidden = true;
  elements.customPopupConfirm.textContent = 'CLOSE';
  elements.customPopupConfirm.style.gridColumn = '1 / -1';
  elements.customPopup.hidden = false;
  try {
    elements.customShareText.value = `[League Item Puzzle] Try this Custom challenge I made:\n${exportInventory()}`;
  } catch (error) {
    elements.customShareText.value = '';
    elements.customPopupError.textContent = error.message;
    elements.customPopupError.hidden = false;
    return;
  }
  elements.customShareText.focus();
  elements.customShareText.select();
  const message = elements.customShareText.value;
  try {
    await navigator.clipboard.writeText(message);
    if (customPopupMode === 'share' && elements.customShareText.value === message) {
      elements.customPopupMessage.textContent = 'Challenge copied to clipboard!';
    }
  } catch {
    
  }
}

function openImportPopup(url = '', errorMessage = '') {
  customPopupMode = 'import';
  elements.customPopupTitle.textContent = 'Import Custom Challenge';
  elements.customPopupMessage.textContent = 'Paste a shared URL to load the custom challenge!';
  elements.customShareText.hidden = true;
  elements.customPopupInput.hidden = false;
  elements.customPopupInput.value = url;
  elements.customPopupError.textContent = errorMessage;
  elements.customPopupError.hidden = !errorMessage;
  elements.customPopupCancel.hidden = false;
  elements.customPopupConfirm.textContent = 'IMPORT';
  elements.customPopupConfirm.style.gridColumn = '';
  elements.customPopup.hidden = false;
  requestAnimationFrame(() => elements.customPopupInput.focus());
}

function showInitialImportError(url, error) {
  state.gameMode = 'import-custom';
  state.gameStarted = false;
  state.gameStartedAt = null;
  state.randomTargetItemIds = [];
  state.randomTargetStats = null;
  state.hasImportedTarget = false;
  state.importedTargetStats = null;
  state.inventory = [];
  state.history = [];
  state.sellMode = false;
  state.gold = STARTING_GOLD;
  renderGameMode();
  renderAllDynamic();
  openImportPopup(url, error?.message || String(error));
}

function confirmCustomPopup() {
  if (customPopupMode === 'share') {
    closeCustomPopup();
    return;
  }
  if (customPopupMode !== 'import') return;

  try {
    CustomInventory.importFromUrl(elements.customPopupInput.value);
    closeCustomPopup();
  } catch (error) {
    elements.customPopupError.textContent = error.message;
    elements.customPopupError.hidden = false;
  }
}

async function handlePrimaryModeAction() {
  if (state.gameStarted || elements.modeSetupControls.inert) return;
  if (state.gameMode === 'create-custom') {
    openSharePopup();
    return;
  }
  if (state.gameMode === 'import-custom' && !state.hasImportedTarget) {
    openImportPopup();
    return;
  }
  if (state.gameMode === 'random' && !state.randomTargetStats && !generateRandomTarget()) return;

  const setup = elements.modeSetupControls;
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    setup.inert = true;
    try {
      await setup.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 250,
        easing: 'ease-in-out',
      }).finished;
    } finally {
      setup.inert = false;
    }
  }

  state.gameStarted = true;
  state.gameStartedAt = Date.now();
  renderGameMode();
  const selectedItem = state.allItems.get(state.detailId);
  if (selectedItem) updatePurchaseState(selectedItem);
}

function isSummonersRiftItem([id, item]) {
  return !JUNGLE_COMPANION_IDS.has(id)
    && item.maps?.['11'] === true
    && item.gold?.purchasable === true
    && item.inStore !== false
    && !item.requiredChampion
    && Number(id) >= 1000
    && Number(id) < 10000;
}

function shareableInventoryItemIds() {
  const catalogIds = [...state.items.values()]
    .filter((item) => !item.tags?.includes('Trinket'))
    .filter((item) => !item.tags?.includes('Consumable') || UTILITY_IDS.includes(item.id))
    .map((item) => item.id);
  const shareableIds = new Set(catalogIds);

  function addTreeComponents(itemId) {
    const item = state.allItems.get(itemId);
    (item?.from || []).forEach((componentId) => {
      if (shareableIds.has(componentId)) return;
      shareableIds.add(componentId);
      addTreeComponents(componentId);
    });
  }

  catalogIds.forEach(addTreeComponents);
  return [...shareableIds];
}

function importCustomTarget(itemIds) {
  const importedItems = itemIds.map((id) => state.allItems.get(id)).filter(Boolean);
  state.importedTargetStats = LeagueStats.aggregateItems(importedItems, state.passives, { adaptiveTarget: ADAPTIVE_FORCE_TARGET });
  state.importedTargetItemIds = [...itemIds];
  state.hasImportedTarget = true;
  state.gameMode = 'import-custom';
  state.gameStarted = false;
  state.gameStartedAt = null;
  state.randomTargetItemIds = [];
  state.randomTargetStats = null;
  state.inventory = [];
  state.history = [];
  state.sellMode = false;
  state.gold = STARTING_GOLD;
  renderGameMode();
  renderTargetStats();
  renderAllDynamic();
}

function searchableText(item) {
  return `${item.name} ${item.plaintext || ''} ${(item.tags || []).join(' ')}`.toLowerCase();
}

function statIcon(line) {
  const text = line.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').toLowerCase();
  if (/attack damage/.test(text)) return 'attackdamage.webp';
  if (/adaptive force/.test(text)) return 'adaptiveforce.webp';
  if (/ability power/.test(text)) return 'abilitypower.webp';
  if (/attack speed/.test(text)) return 'attackspeed.webp';
  if (/critical strike/.test(text)) return 'criticalstrike.webp';
  if (/armor penetration|lethality/.test(text)) return 'armorpenetration.webp';
  if (/magic penetration/.test(text)) return 'magicpenetration.webp';
  if (/ability haste|cooldown reduction/.test(text)) return 'abilityhaste.webp';
  if (/magic resist/.test(text)) return 'magicresistance.webp';
  if (/armor/.test(text)) return 'armor.webp';
  if (/mana regen/.test(text)) return 'manaregen.webp';
  if (/mana/.test(text)) return 'mana.webp';
  if (/health regen/.test(text)) return 'healthregen.webp';
  if (/health/.test(text)) return 'health.webp';
  if (/life steal/.test(text)) return 'lifesteal.webp';
  if (/omnivamp/.test(text)) return 'omnivamp.webp';
  if (/move speed/.test(text)) return 'movespeed.webp';
  if (/heal and shield/.test(text)) return 'healandshield.webp';
  if (/tenacity/.test(text)) return 'tenacity.webp';
  if (/gold/.test(text)) return 'gold_white.webp';
  return 'adaptiveforce.webp';
}

function addStatIcons(description) {
  return description.replace(/<stats>([\s\S]*?)<\/stats>/gi, (_match, contents) => {
    const lines = contents.split(/<br\s*\/?\s*>/i).filter((line) => line.trim());
    return `<stats>${lines.map((line) => `<span class="item-stat"><img class="item-stat-icon" src="assets/staticons/${statIcon(line)}" alt="">${line}</span>`).join('')}</stats>`;
  });
}

function normalizedDescription(item) {
  const source = item.description || item.plaintext || 'No item description available.';
  const normalized = source
    .replace(/<stats>\s*<\/stats>/gi, '')
    .replace(/<\/stats>\s*(?:<br\s*\/?\s*>\s*)+/gi, '</stats>')
    .replace(/(?:<br\s*\/?\s*>\s*){3,}/gi, '<br><br>')
    .replace(/<maintext>\s*(?:<br\s*\/?\s*>\s*)+/gi, '<mainText>')
    .replace(/(?:<br\s*\/?\s*>\s*)+<\/maintext>/gi, '</mainText>');
  return addStatIcons(normalized);
}

function matchesFilters(item) {
  const itemTags = new Set(item.tags || []);
  return [...state.filters].every((filterId) => FILTERS[filterId].tags.some((tag) => itemTags.has(tag)));
}

function matchesRole(item) {
  if (state.role === 'All') return true;
  return state.shopCategories.get(item.id)?.has(state.role.toLowerCase()) ?? false;
}

function matchesQuery(item) {
  const terms = state.query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return terms.every((term) => searchableText(item).includes(term));
}

function itemTier(item) {
  const hasComponents = Boolean(item.from?.length);
  const isStarter = !hasComponents
    && item.gold.total <= 500
    && (item.tags?.includes('Lane') || item.tags?.includes('Jungle'));
  if (isStarter) return 'Starter';
  if (!hasComponents) return 'Basic';
  const buildsFurther = item.into?.some((id) => state.items.has(id));
  return buildsFurther ? 'Epic' : 'Legendary';
}

function indexItemGroups(groupPayload) {
  const groupsByName = new Map();
  (Array.isArray(groupPayload) ? groupPayload : []).forEach(({ group, items }) => {
    if (!group || !Array.isArray(items)) return;
    items.forEach((itemName) => {
      if (!groupsByName.has(itemName)) groupsByName.set(itemName, new Set());
      groupsByName.get(itemName).add(group);
    });
  });

  const groupsById = new Map();
  state.allItems.forEach((item, id) => {
    groupsById.set(id, new Set(groupsByName.get(item.name) || []));
  });
  return groupsById;
}

function groupsForItem(item) {
  return state.itemGroups.get(item?.id) || new Set();
}

function addItemGroups(target, item) {
  groupsForItem(item).forEach((group) => target.add(group));
}

function conflictsWithGroups(item, ownedGroups) {
  return [...groupsForItem(item)].some((group) => ownedGroups.has(group));
}

function randomItem(items, random = Math.random) {
  return items[Math.floor(random() * items.length)];
}

function generateRandomBuild(random = Math.random) {
  const itemCount = 3 + Math.floor(random() * 4);
  const build = [];
  const selectedLegendaryIds = new Set();
  const selectedGroups = new Set();
  const bootCandidates = EPIC_BOOT_IDS.map((id) => state.items.get(id)).filter(Boolean);
  const itemCandidates = [...state.items.values()]
    .filter((item) => !item.tags?.includes('Boots'))
    .filter((item) => !item.tags?.includes('Consumable'))
    .filter((item) => !item.tags?.includes('Trinket'));

  if (random() < 0.5 && bootCandidates.length) {
    const boot = randomItem(bootCandidates, random);
    build.push(boot);
    addItemGroups(selectedGroups, boot);
  }

  while (build.length < itemCount) {
    const eligibleItems = itemCandidates.filter((item) =>
      !conflictsWithGroups(item, selectedGroups)
      && (itemTier(item) !== 'Legendary' || !selectedLegendaryIds.has(item.id)));
    if (!eligibleItems.length) break;
    const item = randomItem(eligibleItems, random);
    build.push(item);
    if (itemTier(item) === 'Legendary') selectedLegendaryIds.add(item.id);
    addItemGroups(selectedGroups, item);
  }

  return build;
}

function generateRandomTarget() {
  const build = generateRandomBuild();
  if (build.length < 3) return false;
  state.randomTargetItemIds = build.map((item) => item.id);
  state.randomTargetStats = LeagueStats.aggregateItems(build, state.passives, { adaptiveTarget: ADAPTIVE_FORCE_TARGET });
  if (DEBUG_SHOW_RANDOM_BUILD) {
    console.group('Random build answer');
    console.table(build.map((item, index) => ({
      slot: index + 1,
      item: item.name,
      id: item.id,
      tier: itemTier(item),
    })));
    console.groupEnd();
  }
  return true;
}

function filteredItems() {
  const utilityIds = state.catalogGroup === 'elixirs'
    ? UTILITY_IDS
    : (state.catalogGroup === 'boots' ? BOOT_IDS : null);
  const items = utilityIds
    ? utilityIds.map((id) => state.items.get(id)).filter(Boolean)
    : [...state.items.values()].filter((item) => !item.tags?.includes('Consumable') && !item.tags?.includes('Trinket'));

  return items
    .filter(matchesFilters)
    .filter((item) => state.catalogGroup === 'all' ? matchesRole(item) : true)
    .filter(matchesQuery)
    .sort((a, b) => a.gold.total - b.gold.total || a.name.localeCompare(b.name));
}

function saveSnapshot() {
  state.history.push({
    gold: state.gold,
    inventory: [...state.inventory],
  });
  if (state.history.length > 20) state.history.shift();
}

function purchaseCost(item) {
  const consumedIndexes = [];
  let discount = 0;

  for (const requiredId of item.from || []) {
    const index = state.inventory.findIndex((inventoryId, inventoryIndex) =>
      inventoryId === requiredId && !consumedIndexes.includes(inventoryIndex));
    if (index !== -1) {
      consumedIndexes.push(index);
      discount += state.allItems.get(requiredId)?.gold.total || 0;
    }
  }

  return {
    cost: Math.max(item.gold.total - discount, item.gold.base || 0),
    consumedIndexes,
  };
}

function purchaseRestriction(item, pricing = purchaseCost(item)) {
  const remainingInventory = state.inventory.filter((_, index) => !pricing.consumedIndexes.includes(index));
  const alreadyOwned = remainingInventory.includes(item.id);

  if (itemTier(item) === 'Legendary' && alreadyOwned) {
    return { type: 'owned', reason: 'You already own this Legendary item' };
  }

  const itemGroups = groupsForItem(item);
  if (!itemGroups.size) return null;
  const conflictingItem = remainingInventory
    .map((id) => state.allItems.get(id))
    .find((ownedItem) => ownedItem && [...groupsForItem(ownedItem)].some((group) => itemGroups.has(group)));
  if (!conflictingItem) return null;

  return alreadyOwned
    ? { type: 'owned', reason: 'You already own this restricted item' }
    : { type: 'locked', reason: `${conflictingItem.name} blocks this item` };
}

function restrictionClasses(restriction) {
  return restriction ? `purchase-blocked restriction-${restriction.type}` : '';
}

function itemTileMarkup(item) {
  const pricing = purchaseCost(item);
  const unaffordable = pricing.cost > state.gold;
  const restriction = purchaseRestriction(item, pricing);
  return `
    <button class="item-tile ${state.rootId === item.id ? 'selected' : ''} ${unaffordable ? 'cannot-afford' : ''} ${restrictionClasses(restriction)}" type="button" data-catalog-id="${item.id}" title="${item.name}${restriction ? ` — ${restriction.reason}` : ''}">
      <img src="${itemImage(item)}" alt="" loading="lazy">
      <span class="price">${formatPrice(item.gold.total)}</span>
    </button>`;
}

function renderCatalog() {
  const items = filteredItems();

  const tiers = new Map(TIER_ORDER.map((tier) => [tier, []]));
  items.forEach((item) => tiers.get(itemTier(item)).push(item));

  elements.itemGrid.innerHTML = items.length
    ? TIER_ORDER.filter((tier) => tiers.get(tier).length).map((tier) => `
        <section class="item-tier-section">
          <h2 class="tier-heading">${tier}</h2>
          <div class="tier-grid">${tiers.get(tier).map(itemTileMarkup).join('')}</div>
        </section>`).join('')
    : '<div class="no-results"><strong>No items found</strong>Try removing a filter or changing the search.</div>';

  elements.itemGrid.querySelectorAll('[data-catalog-id]').forEach((button) => {
    button.addEventListener('click', () => selectCatalogItem(button.dataset.catalogId));
    button.addEventListener('dblclick', () => {
      selectCatalogItem(button.dataset.catalogId);
      purchaseSelected();
    });
    button.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      selectCatalogItem(button.dataset.catalogId);
      purchaseSelected();
    });
  });
}

function updateSelectionHighlights() {
  document.querySelectorAll('[data-catalog-id]').forEach((button) => {
    button.classList.toggle('selected', button.dataset.catalogId === state.rootId);
  });
}

function selectCatalogItem(id) {
  if (!state.allItems.has(id)) return;
  state.rootId = id;
  state.detailId = id;
  state.buildOverflowOpen = false;
  updateSelectionHighlights();
  renderRightPanel();
}

function selectTreeItem(id) {
  if (!state.allItems.has(id)) return;
  state.detailId = id;
  state.buildOverflowOpen = false;
  elements.recipeTree.querySelectorAll('[data-tree-id]').forEach((button) => {
    button.classList.toggle('tree-selected', button.dataset.treeId === id);
  });
  const item = state.allItems.get(id);
  renderBuildsInto(item);
  renderItemDetails(item);
  updatePurchaseState(item);
}

function buildSlotMarkup(item) {
  if (!item) return '<div class="build-slot" aria-hidden="true"></div>';
  const pricing = purchaseCost(item);
  const unaffordable = pricing.cost > state.gold;
  const restriction = purchaseRestriction(item, pricing);
  return `<button class="build-slot filled ${unaffordable ? 'cannot-afford' : ''} ${restrictionClasses(restriction)}" type="button" data-build-id="${item.id}" title="${item.name}${restriction ? ` — ${restriction.reason}` : ''}"><img src="${itemImage(item)}" alt="${item.name}"></button>`;
}

function overflowItemMarkup(item) {
  const pricing = purchaseCost(item);
  const unaffordable = pricing.cost > state.gold;
  const restriction = purchaseRestriction(item, pricing);
  return `
    <button class="overflow-item ${unaffordable ? 'cannot-afford' : ''} ${restrictionClasses(restriction)}" type="button" data-build-id="${item.id}" title="${item.name}${restriction ? ` — ${restriction.reason}` : ''}">
      <img src="${itemImage(item)}" alt="">
      <span>${item.name}</span>
      <small>${formatPrice(item.gold.total)}</small>
    </button>`;
}

function renderBuildsInto(item) {
  const upgrades = (item.into || []).map((id) => state.items.get(id)).filter(Boolean);
  const hasOverflow = upgrades.length > BUILD_GRID_SIZE;
  const visibleCount = hasOverflow ? BUILD_GRID_SIZE - 1 : upgrades.length;
  const visible = upgrades.slice(0, visibleCount);
  const emptyCount = hasOverflow ? 0 : BUILD_GRID_SIZE - visible.length;

  elements.buildsInto.innerHTML = [
    ...visible.map(buildSlotMarkup),
    ...Array(emptyCount).fill('<div class="build-slot" aria-hidden="true"></div>'),
    hasOverflow ? `<button class="build-slot overflow" id="buildOverflowButton" type="button">+${upgrades.length - visibleCount}</button>` : '',
    state.buildOverflowOpen && hasOverflow ? `
      <div class="build-overflow-list">
        ${upgrades.slice(visibleCount).map(overflowItemMarkup).join('')}
      </div>` : '',
  ].join('');

  elements.buildsInto.querySelectorAll('[data-build-id]').forEach((button) => {
    button.addEventListener('click', () => selectCatalogItem(button.dataset.buildId));
  });
  document.querySelector('#buildOverflowButton')?.addEventListener('click', () => {
    state.buildOverflowOpen = !state.buildOverflowOpen;
    renderBuildsInto(item);
  });
}

function treeLayoutMetrics(id, ancestry = new Set()) {
  const item = state.allItems.get(id);
  if (!item || ancestry.has(id)) return { span: 1, anchor: 0.5 };
  const nextAncestry = new Set(ancestry).add(id);
  const components = (item.from || []).filter((componentId) => state.allItems.has(componentId));
  if (!components.length) return { span: 1, anchor: 0.5 };

  const children = components.map((componentId) => treeLayoutMetrics(componentId, nextAncestry));
  const span = children.reduce((total, child) => total + child.span, 0);
  const middleIndex = Math.floor(children.length / 2);
  const childAnchors = [];
  let childOffset = 0;
  children.forEach((child) => {
    childAnchors.push(childOffset + child.anchor);
    childOffset += child.span;
  });

  if (children.length % 2 === 0) {
    return { span, anchor: (childAnchors[middleIndex - 1] + childAnchors[middleIndex]) / 2 };
  }
  return { span, anchor: childAnchors[middleIndex] };
}

function treeNodeMarkup(id, isRoot = false, ancestry = new Set()) {
  const item = state.allItems.get(id);
  if (!item || ancestry.has(id)) return '';
  const nextAncestry = new Set(ancestry).add(id);
  const components = (item.from || []).filter((componentId) => state.allItems.has(componentId));
  const layout = treeLayoutMetrics(id, ancestry);
  const pricing = purchaseCost(item);
  const displayCost = isRoot ? pricing.cost : item.gold.total;
  const unaffordable = pricing.cost > state.gold;
  const restriction = purchaseRestriction(item, pricing);

  return `
    <li style="--branch-width:${layout.span * 82}px;--node-offset:${layout.anchor * 82}px;--remaining-width:${(layout.span - layout.anchor) * 82}px">
      <button class="tree-node ${isRoot ? 'root' : ''} ${state.detailId === id ? 'tree-selected' : ''} ${unaffordable ? 'cannot-afford' : ''} ${restrictionClasses(restriction)}" type="button" data-tree-id="${id}" title="${item.name}${restriction ? ` — ${restriction.reason}` : ''}">
        <img src="${itemImage(item)}" alt="${item.name}">
        <span>${formatPrice(displayCost)}</span>
      </button>
      ${components.length ? `<ul class="${components.length === 1 ? 'single-child' : ''}" style="--connector-offset:${layout.anchor * 82}px">${components.map((componentId) => treeNodeMarkup(componentId, false, nextAncestry)).join('')}</ul>` : ''}
    </li>`;
}

function renderRecipeTree(item) {
  elements.recipeTree.innerHTML = `<ul class="component-tree">${treeNodeMarkup(item.id, true)}</ul>`;
  elements.recipeTree.style.width = '';
  elements.recipeTree.style.minWidth = '';
  elements.recipeTree.style.paddingLeft = '';
  elements.recipeTree.style.paddingRight = '';
  elements.recipeTree.querySelectorAll('[data-tree-id]').forEach((button) => {
    button.addEventListener('click', () => selectTreeItem(button.dataset.treeId));
    button.addEventListener('dblclick', () => {
      selectTreeItem(button.dataset.treeId);
      purchaseSelected();
    });
    button.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      selectTreeItem(button.dataset.treeId);
      purchaseSelected();
    });
  });
  requestAnimationFrame(() => {
    const viewport = elements.recipeTree.closest('.build-tree-section');
    const tree = elements.recipeTree.querySelector('.component-tree');
    const root = elements.recipeTree.querySelector('.tree-node.root');
    if (!viewport || !tree || !root) return;

    const treeRect = tree.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const viewportStyle = getComputedStyle(viewport);
    const horizontalPadding = (parseFloat(viewportStyle.paddingLeft) || 0) + (parseFloat(viewportStyle.paddingRight) || 0);
    const viewportWidth = viewport.clientWidth - horizontalPadding;
    const viewportHalf = viewportWidth / 2;
    const rootCenterInTree = rootRect.left - treeRect.left + rootRect.width / 2;
    const leftSpace = Math.max(0, viewportHalf - rootCenterInTree);
    const rightSpace = Math.max(0, viewportHalf - (treeRect.width - rootCenterInTree));
    const scrollWidth = Math.max(viewportWidth, treeRect.width + leftSpace + rightSpace);

    elements.recipeTree.style.width = `${scrollWidth}px`;
    elements.recipeTree.style.minWidth = `${scrollWidth}px`;
    elements.recipeTree.style.paddingLeft = `${leftSpace}px`;
    elements.recipeTree.style.paddingRight = `${rightSpace}px`;

    const desiredScroll = leftSpace + rootCenterInTree - viewportHalf;
    viewport.scrollLeft = Math.max(0, Math.min(desiredScroll, viewport.scrollWidth - viewport.clientWidth));
  });
}

function renderItemDetails(item) {
  const pricing = purchaseCost(item);
  elements.itemDetails.innerHTML = `
    <div class="detail-heading">
      <img src="${itemImage(item)}" alt="${item.name}">
      <div>
        <h2>${item.name}</h2>
        <div class="detail-price">
          <span class="coin"></span>${formatPrice(pricing.cost)}
          ${pricing.cost !== item.gold.total ? `<small>${numberFormat.format(item.gold.total)} total</small>` : ''}
        </div>
      </div>
    </div>
    <div class="detail-description">${normalizedDescription(item)}</div>`;
}

function updatePurchaseState(item) {
  const pricing = purchaseCost(item);
  const restriction = purchaseRestriction(item, pricing);
  const canAfford = pricing.cost <= state.gold;
  const hasRoom = state.inventory.length - pricing.consumedIndexes.length < 6;
  const buyingEnabled = canPurchaseItems();
  elements.purchase.disabled = !buyingEnabled || Boolean(restriction) || !canAfford || !hasRoom;
  elements.purchase.title = !buyingEnabled
    ? 'Start this mode before purchasing items'
    : (restriction
    ? restriction.reason
    : (!canAfford
    ? `Need ${numberFormat.format(pricing.cost - state.gold)} more gold`
    : (!hasRoom ? 'Inventory is full' : 'Purchase item')));
}

function renderRightPanel() {
  const rootItem = state.allItems.get(state.rootId);
  const detailItem = state.allItems.get(state.detailId);
  if (!rootItem || !detailItem) return;
  renderRecipeTree(rootItem);
  renderBuildsInto(detailItem);
  renderItemDetails(detailItem);
  updatePurchaseState(detailItem);
}

function purchaseSelected() {
  if (!canPurchaseItems()) return;
  const item = state.allItems.get(state.detailId);
  if (!item) return;
  const pricing = purchaseCost(item);
  const { cost, consumedIndexes } = pricing;
  if (purchaseRestriction(item, pricing)) return;
  if (cost > state.gold) return;
  if (state.inventory.length - consumedIndexes.length >= 6) return;

  saveSnapshot();
  state.gold -= cost;
  state.inventory = state.inventory.filter((_, index) => !consumedIndexes.includes(index));
  state.inventory.push(item.id);
  state.sellMode = false;
  renderAllDynamic();
}

function sellInventoryItem(index) {
  const item = state.allItems.get(state.inventory[index]);
  if (!item) return;
  saveSnapshot();
  state.inventory.splice(index, 1);
  state.gold += item.gold.sell;
  state.sellMode = false;
  renderAllDynamic();
}

function inventorySlotMarkup(item, index) {
  if (!item) return '<div class="inventory-slot" aria-label="Empty inventory slot"></div>';
  return `
    <button class="inventory-slot filled ${state.sellMode ? 'sellable' : ''}" type="button" data-slot-index="${index}" title="${item.name} — right-click to sell">
      <img src="${itemImage(item)}" alt="${item.name}">
    </button>`;
}

function updatePenetrationStatOverflow() {
  cancelAnimationFrame(penetrationOverflowFrame);
  penetrationOverflowFrame = requestAnimationFrame(() => {
    const penetrationStats = document.querySelectorAll('.penetration-stat');
    penetrationStats.forEach((statElement) => statElement.classList.remove('hide-overflow-icon'));
    penetrationStats.forEach((statElement) => {
      const valueElement = statElement.querySelector('span');
      const isOverflowing = valueElement && valueElement.scrollWidth > valueElement.clientWidth + 0.5;
      statElement.classList.toggle('hide-overflow-icon', Boolean(isOverflowing));
    });
  });
}

function bindPenetrationOverflowHandling() {
  if ('ResizeObserver' in window) {
    penetrationResizeObserver = new ResizeObserver(updatePenetrationStatOverflow);
    penetrationResizeObserver.observe(elements.targetStats);
    penetrationResizeObserver.observe(elements.currentStats);
  } else {
    window.addEventListener('resize', updatePenetrationStatOverflow);
  }

  penetrationMutationObserver = new MutationObserver(updatePenetrationStatOverflow);
  penetrationMutationObserver.observe(elements.targetStats, { childList: true, characterData: true, subtree: true });
  penetrationMutationObserver.observe(elements.currentStats, { childList: true, characterData: true, subtree: true });
  document.fonts?.ready.then(updatePenetrationStatOverflow);
  updatePenetrationStatOverflow();
}

function statHasValue(value) {
  if (typeof value === 'number') return value !== 0;
  return Boolean(value && (value.flat || value.percent));
}

function renderStatsSection(section, totals, highlightNonZero = false) {
  section.querySelectorAll('[data-stat]').forEach((statElement) => {
    const statValue = totals[statElement.dataset.stat];
    const valueElement = statElement.querySelector('span');
    if (valueElement) valueElement.textContent = LeagueStats.formatStat(statElement.dataset.stat, statValue);
    if (highlightNonZero) statElement.classList.toggle('inactive', !statHasValue(statValue));
  });
  updatePenetrationStatOverflow();
}

const targetStatKeys = Array.from(elements.targetStats.querySelectorAll('[data-stat]'), el => el.dataset.stat);

function activeTargetStats() {
  if (state.gameMode === 'random') return state.randomTargetStats;
  if (state.gameMode === 'import-custom') return state.importedTargetStats;
  return null;
}

function renderTargetStats() {
  renderStatsSection(elements.targetStats, activeTargetStats() || LeagueStats.createEmptyStats(), true);
}

function renderCurrentStats() {
  const inventoryItems = state.inventory.map((id) => state.allItems.get(id)).filter(Boolean);
  const totals = LeagueStats.aggregateItems(inventoryItems, state.passives, { adaptiveTarget: ADAPTIVE_FORCE_TARGET });
  const target = activeTargetStats();
  state.score = target ? LeagueStats.calculateScore(target, totals, targetStatKeys) : 0;
  renderStatsSection(elements.currentStats, totals);
}

function renderInventory() {
  const regularSlots = Array.from({ length: 6 }, (_, index) => inventorySlotMarkup(state.allItems.get(state.inventory[index]), index));
  elements.inventory.innerHTML = regularSlots.join('');

  elements.inventory.querySelectorAll('[data-slot-index]').forEach((slot) => {
    const index = Number(slot.dataset.slotIndex);
    slot.addEventListener('click', () => {
      if (state.sellMode) sellInventoryItem(index);
      else selectCatalogItem(state.inventory[index]);
    });
    slot.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      sellInventoryItem(index);
    });
  });

  elements.gold.textContent = numberFormat.format(state.gold);
  elements.undo.disabled = state.history.length === 0;
  elements.sell.disabled = state.inventory.length === 0;
  elements.sell.classList.toggle('active', state.sellMode);
  renderCurrentStats();
}

function renderAllDynamic() {
  renderInventory();
  renderCatalog();
  if (state.rootId) renderRightPanel();
}

function toggleShop(force) {
  const shouldOpen = typeof force === 'boolean' ? force : elements.shop.hidden;
  elements.shop.hidden = !shouldOpen;
  elements.shopClosed.classList.toggle('visible', !shouldOpen);
  elements.shopClosed.setAttribute('aria-hidden', String(shouldOpen));
}

function updateFilterButtons() {
  document.querySelectorAll('.category-button[data-filter]').forEach((button) => {
    button.classList.toggle('active', button.dataset.filter === 'Clear'
      ? state.filters.size === 0
      : state.filters.has(button.dataset.filter));
  });
}

function updateTopTabs() {
  document.querySelectorAll('.role-filter').forEach((button) => {
    button.classList.toggle('active', state.catalogGroup === 'all' && button.dataset.role === state.role);
  });
  document.querySelectorAll('.utility-filter').forEach((button) => {
    const isActive = button.dataset.utilityTab === state.catalogGroup;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-pressed', String(isActive));
  });
}

let endProgressFrame = null;

function setEndProgress(percent) {
  if (!Number.isFinite(percent)) return;
  cancelAnimationFrame(endProgressFrame);
  endProgressFrame = null;
  drawEndProgress(Math.max(0, Math.min(100, percent)));
}

function drawEndProgress(endProgressPercent) {
  if (!elements.endDialog.open) return;
  elements.endScore.textContent = `${Math.round(endProgressPercent)}%`;
  elements.endProgress.setAttribute('stroke-dasharray', `${endProgressPercent} 100`);
  const track = elements.endTrack;
  const tip = track.getPointAtLength(track.getTotalLength() * endProgressPercent / 100);
  elements.endTip.setAttribute('transform', `translate(${tip.x} ${tip.y})`);
  elements.endTip.style.display = endProgressPercent ? '' : 'none';
}

function renderResultSlots(grid, ids) {
  grid.replaceChildren(...Array.from({ length: 6 }, (_, index) => {
    const item = state.allItems.get(ids[index]);
    const slot = document.createElement('div');
    slot.className = 'inventory-slot';
    if (!item) {
      slot.setAttribute('aria-label', 'Empty inventory slot');
      return slot;
    }
    slot.classList.add('filled');
    const icon = new Image();
    icon.src = itemImage(item);
    icon.alt = icon.title = item.name;
    slot.append(icon);
    return slot;
  }));
}

function showEndMedallion(percent) {
  if (!Number.isFinite(percent) || elements.endDialog.open) return;
  const elapsed = state.gameStartedAt === null ? 0 : Math.max(0, Date.now() - state.gameStartedAt);
  const target = Math.max(0, Math.min(100, percent));
  elements.endTime.textContent = `${formatStopwatch(elapsed)}.${String(Math.floor(elapsed / 10) % 100).padStart(2, '0')}`;
  renderResultSlots(elements.endInventory, state.inventory);
  elements.endAnswer.hidden = true;
  elements.endAnswer.replaceChildren();
  elements.endDialog.returnValue = '';
  window.clearInterval(stopwatchInterval);
  stopwatchInterval = null;
  elements.endDialog.showModal();
  if (!target || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    setEndProgress(target);
    return;
  }

  setEndProgress(0);
  const start = performance.now();
  function animate(now) {
    if (!elements.endDialog.open) return;
    const t = Math.min(1, Math.max(0, (now - start) / 500));
    drawEndProgress(target * t * (2 - t));
    endProgressFrame = t < 1 ? requestAnimationFrame(animate) : null;
  }
  endProgressFrame = requestAnimationFrame(animate);
}

function resetGame(retry = false) {
  elements.endShare.textContent = 'SHARE';
  cancelAnimationFrame(endProgressFrame);
  endProgressFrame = null;
  const challenge = retry ? {
    gameMode: state.gameMode,
    randomTargetItemIds: state.randomTargetItemIds,
    randomTargetStats: state.randomTargetStats,
    hasImportedTarget: state.hasImportedTarget,
    importedTargetItemIds: state.importedTargetItemIds,
    importedTargetStats: state.importedTargetStats,
  } : {};
  Object.assign(state, initialGameState(), challenge);
  const url = new URL(window.location.href);
  if (!retry && url.searchParams.has('i')) {
    url.searchParams.delete('i');
    window.history.replaceState(window.history.state, '', url);
  }
  elements.search.value = '';
  setInstructionsOpen(false);
  updateFilterButtons();
  updateTopTabs();
  renderGameMode();
  renderInventory();
  renderCatalog();
  selectCatalogItem('3036');
  elements.itemGrid.parentElement.scrollTop = 0;
  elements.itemDetails.scrollTop = 0;
  elements.start.focus();
}

function answerItemIds() {
  return state.gameMode === 'random' ? state.randomTargetItemIds : state.importedTargetItemIds;
}

async function shareResult() {
  const startedAt = state.gameStartedAt;
  const mode = state.gameMode === 'random' ? 'Random' : 'Custom';
  const url = CustomInventory.challengeUrl(answerItemIds());
  const message = `[League Item Puzzle] I matched ${Math.round(state.score)}% of a ${mode} build in ${elements.endTime.textContent}!\nTry this challenge: ${url}`;
  try {
    await navigator.clipboard.writeText(message);
    if (elements.endDialog.open && state.gameStartedAt === startedAt) elements.endShare.textContent = 'COPIED';
  } catch {
    if (!elements.endDialog.open || state.gameStartedAt !== startedAt) return;
    window.prompt('Copy your result here!', message);
  }
}

function bindControls() {
  elements.end.addEventListener('click', () => {
    if (state.gameStarted) showEndMedallion(state.score);
  });
  elements.endShare.addEventListener('click', shareResult);
  elements.showAnswer.addEventListener('click', () => {
    renderResultSlots(elements.endAnswer, answerItemIds());
    elements.endAnswer.hidden = false;
    elements.endClose.focus();
  });
  elements.endRetry.addEventListener('click', () => elements.endDialog.close('retry'));
  elements.endClose.addEventListener('click', () => elements.endDialog.close());
  elements.endDialog.addEventListener('close', () => resetGame(elements.endDialog.returnValue === 'retry'));
  elements.previousGameMode.addEventListener('click', () => cycleGameMode(-1));
  elements.nextGameMode.addEventListener('click', () => cycleGameMode(1));
  elements.start.addEventListener('click', handlePrimaryModeAction);
  elements.customPopupCancel.addEventListener('click', closeCustomPopup);
  elements.customPopupConfirm.addEventListener('click', confirmCustomPopup);
  elements.customPopupInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    confirmCustomPopup();
  });
  elements.customPopupInput.addEventListener('input', () => {
    elements.customPopupError.hidden = true;
  });
  elements.customPopup.addEventListener('click', (event) => {
    if (event.target === elements.customPopup) closeCustomPopup();
  });
  elements.instructionsButton.addEventListener('click', (event) => {
    event.stopPropagation();
    setInstructionsOpen(elements.instructionsPopover.hidden);
  });
  document.addEventListener('click', (event) => {
    if (!elements.instructionsPopover.hidden && !elements.instructionsPopover.contains(event.target)) {
      setInstructionsOpen(false);
    }
  });

  document.querySelectorAll('.role-filter').forEach((button) => {
    button.addEventListener('click', () => {
      state.role = button.dataset.role;
      state.catalogGroup = 'all';
      updateTopTabs();
      renderCatalog();
    });
  });

  document.querySelectorAll('.utility-filter').forEach((button) => {
    button.addEventListener('click', () => {
      state.catalogGroup = button.dataset.utilityTab;
      updateTopTabs();
      renderCatalog();
    });
  });

  document.querySelectorAll('.category-button[data-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      const filterId = button.dataset.filter;
      if (filterId === 'Clear') state.filters.clear();
      else if (state.filters.has(filterId)) state.filters.delete(filterId);
      else state.filters.add(filterId);
      updateFilterButtons();
      renderCatalog();
    });
  });

  elements.search.addEventListener('input', (event) => {
    state.query = event.target.value;
    renderCatalog();
  });

  elements.purchase.addEventListener('click', purchaseSelected);
  elements.sell.addEventListener('click', () => {
    if (!state.inventory.length) return;
    state.sellMode = !state.sellMode;
    renderInventory();
  });
  elements.undo.addEventListener('click', () => {
    const previous = state.history.pop();
    if (!previous) return;
    state.gold = previous.gold;
    state.inventory = previous.inventory;
    state.sellMode = false;
    renderAllDynamic();
  });

  elements.shopClosed.addEventListener('click', () => toggleShop(true));

  document.addEventListener('keydown', (event) => {
    if (elements.endDialog.open) return;
    const key = event.key.toLowerCase();
    const popupOpen = !elements.customPopup.hidden;
    if (key === 'p' && !popupOpen && document.activeElement !== elements.search) toggleShop();
    if ((event.ctrlKey || event.metaKey) && key === 'l' && !popupOpen && !isShopUiLocked()) {
      event.preventDefault();
      elements.search.focus();
      elements.search.select();
    }
    if (event.key === 'Escape') {
      if (!elements.customPopup.hidden) {
        closeCustomPopup();
        elements.start.focus();
      } else if (!elements.instructionsPopover.hidden) {
        setInstructionsOpen(false);
        elements.instructionsButton.focus();
      } else if (state.buildOverflowOpen) {
        state.buildOverflowOpen = false;
        renderBuildsInto(state.allItems.get(state.detailId));
      } else if (state.sellMode) {
        state.sellMode = false;
        renderInventory();
      } else if (document.activeElement === elements.search) {
        elements.search.value = '';
        state.query = '';
        elements.search.blur();
        renderCatalog();
      }
    }
  });
}

async function init() {
  document.querySelectorAll('img[data-item-icon]').forEach((image) => {
    image.src = `${ITEM_IMAGE_PATH}${image.dataset.itemIcon}.png`;
  });
  renderGameMode();
  renderInventory();
  bindPenetrationOverflowHandling();
  updateTopTabs();
  bindControls();
  try {
    const [itemResponse, categoryResponse, passiveResponse, groupResponse] = await Promise.all([
      fetch(DATA_PATH),
      fetch(SHOP_CATEGORIES_PATH),
      fetch(PASSIVE_PATH),
      fetch(GROUPS_PATH),
    ]);
    if (!itemResponse.ok) throw new Error(`Item data returned ${itemResponse.status}`);
    if (!categoryResponse.ok) throw new Error(`Shop categories returned ${categoryResponse.status}`);
    if (!passiveResponse.ok) throw new Error(`Passive data returned ${passiveResponse.status}`);
    if (!groupResponse.ok) throw new Error(`Item groups returned ${groupResponse.status}`);
    const [itemPayload, categoryPayload, passivePayload, groupPayload] = await Promise.all([
      itemResponse.json(),
      categoryResponse.json(),
      passiveResponse.json(),
      groupResponse.json(),
    ]);
    state.allItems = new Map(Object.entries(itemPayload.data).map(([id, item]) => [id, { ...item, id }]));
    state.items = new Map([...state.allItems].filter(isSummonersRiftItem));
    state.shopCategories = new Map(Object.entries(categoryPayload)
      .map(([id, categories]) => [id, new Set(categories.map((category) => category.toLowerCase()))]));
    state.passives = Array.isArray(passivePayload) ? passivePayload : [];
    state.itemGroups = indexItemGroups(groupPayload);
    CustomInventory.initialize({
      itemIds: shareableInventoryItemIds(),
      getInventory: () => [...state.inventory],
      replaceInventory: importCustomTarget,
      onImportError: showInitialImportError,
    });
    renderCurrentStats();
    renderCatalog();
    selectCatalogItem('3036');
  } catch (error) {
    console.error(error);
    elements.itemGrid.innerHTML = '<div class="no-results"><strong>Could not load item data</strong>Run this project from a local web server so Data Dragon can be read.</div>';
  }
}

init();
