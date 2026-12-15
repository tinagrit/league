(function exposeLeagueStats(globalScope) {
  const scalarStats = [
    'heal-and-shield-power',
    'attack-damage',
    'ability-power',
    'armor',
    'magic-resistance',
    'attack-speed',
    'ability-haste',
    'lifesteal',
    'critical-strike-chance',
    'omnivamp',
    'tenacity',
    'bonus-health',
    'bonus-mana',
  ];

  const mixedStats = [
    'armor-penetration',
    'magic-penetration',
    'move-speed',
    'health-regen',
    'mana-regen',
  ];

  const percentStats = new Set([
    'heal-and-shield-power',
    'attack-speed',
    'lifesteal',
    'critical-strike-chance',
    'omnivamp',
    'tenacity',
  ]);

  const rawStatFallbacks = {
    FlatPhysicalDamageMod: ['attack-damage', 1, 'flat'],
    FlatMagicDamageMod: ['ability-power', 1, 'flat'],
    FlatArmorMod: ['armor', 1, 'flat'],
    FlatSpellBlockMod: ['magic-resistance', 1, 'flat'],
    PercentAttackSpeedMod: ['attack-speed', 100, 'percent'],
    FlatCritChanceMod: ['critical-strike-chance', 100, 'percent'],
    PercentLifeStealMod: ['lifesteal', 100, 'percent'],
    FlatMovementSpeedMod: ['move-speed', 1, 'flat'],
    PercentMovementSpeedMod: ['move-speed', 100, 'percent'],
    FlatHPPoolMod: ['bonus-health', 1, 'flat'],
    FlatMPPoolMod: ['bonus-mana', 1, 'flat'],
    FlatHPRegenMod: ['health-regen', 1, 'flat'],
    FlatMPRegenMod: ['mana-regen', 1, 'flat'],
  };

  function createEmptyStats() {
    const stats = {};
    scalarStats.forEach((key) => { stats[key] = 0; });
    mixedStats.forEach((key) => { stats[key] = { flat: 0, percent: 0 }; });
    return stats;
  }

  function normalizeLabel(label) {
    return label
      .replace(/&amp;/gi, '&')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function statKeyForLabel(label) {
    const normalized = normalizeLabel(label);
    const labels = {
      'attack damage': 'attack-damage',
      'ability power': 'ability-power',
      armor: 'armor',
      'magic resist': 'magic-resistance',
      'attack speed': 'attack-speed',
      'ability haste': 'ability-haste',
      'cooldown reduction': 'ability-haste',
      'life steal': 'lifesteal',
      'critical strike chance': 'critical-strike-chance',
      omnivamp: 'omnivamp',
      tenacity: 'tenacity',
      health: 'bonus-health',
      mana: 'bonus-mana',
      'armor penetration': 'armor-penetration',
      lethality: 'armor-penetration',
      'magic penetration': 'magic-penetration',
      'move speed': 'move-speed',
      'base health regen': 'health-regen',
      'health regen per 5 seconds': 'health-regen',
      'base mana regen': 'mana-regen',
      'heal and shield power': 'heal-and-shield-power',
      'heal & shield power': 'heal-and-shield-power',
      'mana regen per 5 seconds': 'mana-regen',
    };
    return labels[normalized] || null;
  }

  function addValue(stats, key, value, isPercent) {
    if (!Number.isFinite(value) || !key) return;
    if (mixedStats.includes(key)) {
      stats[key][isPercent ? 'percent' : 'flat'] += value;
    } else {
      stats[key] += value;
    }
  }

  function parseDescriptionStats(item, stats) {
    const statsBlock = (item.description || '').match(/<stats>([\s\S]*?)<\/stats>/i);
    const parsedKeys = new Set();
    if (!statsBlock) return parsedKeys;

    statsBlock[1].split(/<br\s*\/?\s*>/i).forEach((line) => {
      const text = line.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const match = text.match(/^([+-]?\d+(?:\.\d+)?)\s*(%)?\s+(.+)$/);
      if (!match) return;

      const key = statKeyForLabel(match[3]);
      if (!key) return;
      const isPercent = Boolean(match[2]) || percentStats.has(key);
      addValue(stats, key, Number(match[1]), isPercent);
      parsedKeys.add(key);
    });

    return parsedKeys;
  }

  function applyRawStatFallbacks(item, stats, parsedKeys) {
    Object.entries(item.stats || {}).forEach(([rawKey, rawValue]) => {
      const mapping = rawStatFallbacks[rawKey];
      if (!mapping) return;
      const [key, multiplier, unit] = mapping;
      if (parsedKeys.has(key)) return;
      addValue(stats, key, Number(rawValue) * multiplier, unit === 'percent');
    });
  }

  function statsForItem(item) {
    const stats = createEmptyStats();
    if (!item) return stats;
    const parsedKeys = parseDescriptionStats(item, stats);
    applyRawStatFallbacks(item, stats, parsedKeys);
    return stats;
  }

  function addStats(total, addition) {
    scalarStats.forEach((key) => { total[key] += addition[key]; });
    mixedStats.forEach((key) => {
      total[key].flat += addition[key].flat;
      total[key].percent += addition[key].percent;
    });
    return total;
  }

  function parseRuleAmount(rawValue) {
    const text = String(rawValue ?? '0').trim();
    return {
      value: Number(text.replace('%', '')) || 0,
      isPercent: text.includes('%'),
    };
  }

  function scaledMoveSpeed(value) {
    if (Number.isFinite(value)) return value;
    const flat = value?.flat || 0;
    const percent = value?.percent || 0;
    return flat * (1 + percent / 100);
  }

  function numericStatValue(stats, key) {
    const value = stats[key];
    if (Number.isFinite(value)) return value;
    if (!value || typeof value !== 'object') return 0;
    if (key === 'health-regen' || key === 'mana-regen') return value.percent || value.flat || 0;
    if (key === 'move-speed') return scaledMoveSpeed(value);
    return (value.flat || 0) + (value.percent || 0);
  }

  function addPassiveBonus(bonuses, key, amount) {
    if (!Number.isFinite(amount) || !key) return;
    if (!(key in bonuses)) bonuses[key] = 0;
    if (typeof bonuses[key] === 'object') bonuses[key].flat += amount;
    else bonuses[key] += amount;
  }

  function resolvePassiveTarget(stat, adaptiveTarget) {
    if (stat !== 'adaptive') return { key: stat, conversion: 1 };
    if (adaptiveTarget === 'attack-damage') return { key: 'attack-damage', conversion: 0.6 };
    return { key: 'ability-power', conversion: 1 };
  }

  function applyPassives(baseTotals, items, passiveRules, options = {}) {
    const ownedItemNames = new Set((items || []).map((item) => item?.name).filter(Boolean));
    const bonuses = createEmptyStats();

    (passiveRules || []).forEach((rule) => {
      if (!rule || !ownedItemNames.has(rule.item) || !rule.stat) return;
      const scale = parseRuleAmount(rule.scale);
      let contribution = scale.value;

      if (rule.cost && rule['cost-multiplier']) {
        const cost = parseRuleAmount(rule.cost).value;
        const sourceValue = numericStatValue(baseTotals, rule['cost-multiplier']);
        contribution = cost ? scale.value * (sourceValue / cost) : 0;
      } else if (rule.multiplier) {
        const sourceValue = numericStatValue(baseTotals, rule.multiplier);
        contribution = sourceValue * (scale.isPercent ? scale.value / 100 : scale.value);
      }

      const target = resolvePassiveTarget(rule.stat, options.adaptiveTarget);
      addPassiveBonus(bonuses, target.key, contribution * target.conversion);
    });

    return addStats(baseTotals, bonuses);
  }

  function roundStats(stats) {
    Object.keys(stats).forEach((key) => {
      if (typeof stats[key] === 'number') stats[key] = Math.round(stats[key]);
      else if (stats[key] && typeof stats[key] === 'object') {
        stats[key].flat = Math.round(stats[key].flat || 0);
        stats[key].percent = Math.round(stats[key].percent || 0);
      }
    });
    return stats;
  }

  function aggregateItems(items, passiveRules = [], options = {}) {
    const totals = (items || []).reduce((total, item) => addStats(total, statsForItem(item)), createEmptyStats());
    applyPassives(totals, items, passiveRules, options);
    totals['move-speed'] = scaledMoveSpeed(totals['move-speed']);
    roundStats(totals);
    totals['critical-strike-chance'] = Math.min(totals['critical-strike-chance'], 100);
    return totals;
  }

  function calculateScore(target, current, keys = Object.keys(target)) {
    let credit = 0;
    let count = 0;

    function compare(goal, actual = 0) {
      if (!goal) return;
      const error = Math.abs(actual - goal) / Math.abs(goal);
      credit += Math.max(0, 1 - error);
      count += 1;
    }

    for (const key of keys) {
      const goal = target[key];
      const actual = current[key];
      if (key === 'armor-penetration' || key === 'magic-penetration') {
        compare(goal?.flat, actual?.flat);
        compare(goal?.percent, actual?.percent);
      } else if (key === 'health-regen' || key === 'mana-regen') {
        compare((goal?.flat || 0) + (goal?.percent || 0),
          (actual?.flat || 0) + (actual?.percent || 0));
      } else if (key === 'move-speed') {
        compare(scaledMoveSpeed(goal), scaledMoveSpeed(actual));
      } else {
        compare(goal, actual);
      }
    }
    return count ? credit * 100 / count : 0;
  }

  function formatNumber(value) {
    const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
    return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(/0+$/, '').replace(/\.$/, '');
  }

  function formatMixedStat(value, alwaysShowBoth = false, defaultToPercent = false) {
    const flat = formatNumber(value?.flat || 0);
    const percent = formatNumber(value?.percent || 0);
    if (alwaysShowBoth || (value?.flat && value?.percent)) return `${flat} | ${percent}%`;
    if (value?.percent) return `${percent}%`;
    if (!value?.flat && defaultToPercent) return '0%';
    return flat;
  }

  function formatStat(key, value) {
    if (key === 'armor-penetration' || key === 'magic-penetration') return formatMixedStat(value, true);
    if (key === 'move-speed') return formatNumber(scaledMoveSpeed(value));
    if (key === 'health-regen' || key === 'mana-regen') {
      return `${formatNumber((value?.flat || 0) + (value?.percent || 0))}%`;
    }
    if (percentStats.has(key)) return `${formatNumber(value || 0)}%`;
    return formatNumber(value || 0);
  }

  const api = Object.freeze({
    createEmptyStats,
    statsForItem,
    applyPassives,
    aggregateItems,
    calculateScore,
    formatStat,
  });

  globalScope.LeagueStats = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof window !== 'undefined' ? window : globalThis));
