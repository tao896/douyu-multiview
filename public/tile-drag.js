// 从标题栏启动拖动，网格统一处理空位和窗口的落点。
export function installTileDrag(grid, onDrop) {
  let dragging = null;
  let target = null;

  // 同一时刻只高亮一个可用落点。
  function highlight(node) {
    if (target === node) return;
    target?.classList.remove('drop-target');
    target = node;
    target?.classList.add('drop-target');
  }

  // 排除来源窗口和网格以外的元素。
  function dropTarget(event) {
    const node = event.target.closest('.tile:not([hidden]), .grid-slot');
    return dragging && node && node.parentElement === grid && node !== dragging.el ? node : null;
  }

  // 清理结束或取消的拖动，包含因窗口消失而无法落位的情况。
  function reset() {
    if (dragging) {
      dragging.el.classList.remove('dragging');
      dragging.el.draggable = false;
    }
    dragging = null;
    highlight(null);
  }

  // 拖到无效区域时立即清除高亮。
  grid.addEventListener('dragover', (event) => {
    if (!dragging) return;
    const node = dropTarget(event);
    highlight(node);
    if (!node) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  });

  // 在同一个落点的子元素间移动时保留高亮。
  grid.addEventListener('dragleave', (event) => {
    if (!target?.contains(event.relatedTarget)) highlight(null);
  });

  // 先清理拖动界面，再提交一次格位变化。
  grid.addEventListener('drop', (event) => {
    const node = dropTarget(event);
    if (!node) return;
    event.preventDefault();
    const tile = dragging;
    reset();
    onDrop(tile, node);
  });

  // 每个窗口只允许从标题栏发起拖动。
  return function bindTile(tile) {
    const handle = tile.el.querySelector('[data-drag-handle]');
    tile.el.addEventListener('mousedown', (event) => {
      tile.el.draggable = event.button === 0 && handle.contains(event.target) && !event.target.closest('button, input, select');
    });
    tile.el.addEventListener('mouseup', () => { tile.el.draggable = false; });

    // 记录来源窗口，供网格校验与提交落点。
    tile.el.addEventListener('dragstart', (event) => {
      if (event.target !== tile.el || !tile.el.draggable) return;
      reset();
      dragging = tile;
      tile.el.classList.add('dragging');
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', tile.s.rid);
    });
    tile.el.addEventListener('dragend', reset);
  };
}
