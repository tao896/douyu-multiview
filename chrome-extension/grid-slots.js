// 根据当前可用宽度和预设，计算网格的列数和主次结构。
export function gridGeometry(grid) {
  if (matchMedia('(max-width: 900px)').matches) return { columns: 1, hero: false };
  const preset = grid.dataset.preset;
  if (preset === 'hero' || preset === 'dual') return { columns: 2, hero: preset === 'hero' };
  if (preset === 'free') return { columns: grid.dataset.ratios?.split(',').filter(Boolean).length || 2, hero: false };

  const fixed = Number(grid.dataset.cols);
  if (fixed) return { columns: fixed, hero: false };
  const style = getComputedStyle(grid);
  const width = grid.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const gap = parseFloat(style.columnGap);
  const minimum = parseFloat(style.getPropertyValue('--grid-min-column'));
  return { columns: Math.max(1, Math.floor((width + gap) / (minimum + gap))), hero: false };
}

// 按格位和放大状态计算窗口的左上角与跨度。
function footprint(index, expanded, { columns, hero }) {
  const wide = expanded && columns > 1;
  return {
    row: Math.floor(index / columns),
    column: index % columns,
    rows: wide || (hero && index === 0) ? 2 : 1,
    cols: wide ? 2 : 1,
  };
}

// 枚举一个窗口占据的所有单元格。
function footprintCells(area, columns) {
  const cells = [];
  for (let row = area.row; row < area.row + area.rows; row++) {
    for (let column = area.column; column < area.column + area.cols; column++) {
      cells.push(row * columns + column);
    }
  }
  return cells;
}

// 检查目标能否放下窗口，移动时允许复用该窗口自己腾出的格子。
export function fitsGridSlot(index, expanded, layout, from = -1) {
  const { columns, hero, occupied } = layout;
  const area = footprint(index, expanded, layout);
  if (area.column + area.cols > columns) return false;
  return footprintCells(area, columns).every((cell) => {
    // 主次预设的第一格纵跨两行，即使主窗口尚未放入也保留整个格位。
    if (hero && cell === columns && index !== 0) return false;
    return !occupied.has(cell) || occupied.get(cell) === from;
  });
}

// 先保留可用的原格位，再把新开或发生冲突的窗口填入空格。
export function arrangeGridSlots(tiles, preferred, geometry, previousPositions, { appendUnplaced = false } = {}) {
  const positions = new Map();
  const layout = { ...geometry, positions, occupied: new Map(), slots: [] };
  const byRid = new Map(tiles.map((tile) => [String(tile.s.rid), tile]));

  // 同时登记窗口锚点和覆盖范围，避免空位落到放大画面下方。
  function place(tile, index) {
    const rid = String(tile.s.rid);
    const area = footprint(index, tile.s.expanded, layout);
    positions.set(rid, index);
    layout.slots[index] = rid;
    for (const cell of footprintCells(area, layout.columns)) layout.occupied.set(cell, index);
  }

  // 先安置原本就在显示的窗口，恢复显示的窗口只能使用余下的空间。
  const preferredEntries = Array.from(preferred.entries()).filter(([, rid]) => byRid.has(rid));
  if (previousPositions) {
    preferredEntries.sort(([, left], [, right]) => Number(previousPositions.has(right)) - Number(previousPositions.has(left)));
  }
  for (const [index, rid] of preferredEntries) {
    const tile = byRid.get(rid);
    if (!positions.has(rid) && fitsGridSlot(index, tile.s.expanded, layout)) place(tile, index);
  }
  let first = 0;
  for (const tile of tiles) {
    if (positions.has(String(tile.s.rid))) continue;
    let index = appendUnplaced ? layout.slots.length : first;
    while (!fitsGridSlot(index, tile.s.expanded, layout)) index++;
    place(tile, index);
    while (layout.occupied.has(first)) first++;
  }
  layout.slots = Array.from(layout.slots, (rid) => rid ?? null);
  return layout;
}

// 为实际窗口或占位元素设置明确的网格范围。
function positionElement(element, index, expanded, layout) {
  const { row, column, rows, cols } = footprint(index, expanded, layout);
  element.style.gridArea = `${row + 1} / ${column + 1} / span ${rows} / span ${cols}`;
}

// 渲染格位并同步窗口的 DOM 顺序，焦点布局继续使用原有 CSS 定位。
export function renderGridSlots(grid, tiles, layout) {
  const visibleGrid = grid.dataset.layout !== 'focus';
  grid.style.setProperty('--grid-columns', layout.columns);
  const placeholders = new Map([...grid.querySelectorAll('.grid-slot')].map((node) => [Number(node.dataset.slot), node]));
  let next = grid.firstElementChild;
  for (const tile of tiles) {
    const index = layout.positions.get(String(tile.s.rid));
    // 只有顺序变化时才移动节点，浏览器支持时保留视频的原位运行状态。
    if (tile.el === next) next = next.nextElementSibling;
    else if (grid.moveBefore) grid.moveBefore(tile.el, next);
    else {
      grid.insertBefore(tile.el, next);
      tile.resume();
    }
    if (visibleGrid && index !== undefined) positionElement(tile.el, index, tile.s.expanded, layout);
    else tile.el.style.removeProperty('grid-area');
  }

  if (visibleGrid) {
    // 仅补齐最后一行，末行填满时额外留出一整行供拖动。
    const { columns, hero, occupied } = layout;
    const lastCell = [...occupied.keys()].reduce((last, cell) => Math.max(last, cell), hero ? columns : -1);
    const lastRow = Math.max(0, Math.floor(lastCell / columns));
    const end = (lastRow + 1) * columns;
    const rowFull = Array.from({ length: columns }, (_, offset) => end - columns + offset)
      .every((cell) => occupied.has(cell) || (hero && cell === columns));
    const limit = end + (rowFull ? columns : 0);
    for (let index = 0; index < limit; index++) {
      if (occupied.has(index) || (hero && index === columns)) continue;
      const element = placeholders.get(index) || document.createElement('div');
      element.classList.add('grid-slot');
      element.dataset.slot = index;
      if (element.textContent !== '空位') element.textContent = '空位';
      positionElement(element, index, false, layout);
      if (!element.parentNode) grid.append(element);
      placeholders.delete(index);
    }
  }
  for (const node of placeholders.values()) node.remove();
}
