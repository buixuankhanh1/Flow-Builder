import { FlowSimulator } from './simulator.js';

// --- CẤU HÌNH CÓ THỂ ĐIỀU CHỈNH ---
const AUTO_RUN_INTERVAL_MS = 900;            // Tốc độ chạy tự động (mili-giây)
const MAX_SIMULATION_STEPS = 30;             // Số bước tối đa mỗi lượt mô phỏng
const DEFAULT_NODE_OPERAND = 10;             // Tham số mặc định khi thêm node mới
const STORAGE_KEY = 'flow_builder_state_v1'; // Khóa lưu trữ sơ đồ trong LocalStorage

const DEFAULT_NODES = [
  { id: 'node-1', title: 'Nguồn số', op: 'set', operand: 20, currentValue: null, status: 'idle', x: 40, y: 150 },
  { id: 'node-2', title: 'Kiểm tra > 15', op: 'if_gt', operand: 15, currentValue: null, status: 'idle', x: 300, y: 140 },
  { id: 'node-3', title: 'Nhánh Đúng (+100)', op: 'add', operand: 100, currentValue: null, status: 'idle', x: 580, y: 60 },
  { id: 'node-4', title: 'Nhánh Sai (-5)', op: 'sub', operand: 5, currentValue: null, status: 'idle', x: 580, y: 230 }
];

const DEFAULT_CONNECTIONS = [
  { from: 'node-1', fromPort: 'output', to: 'node-2' },
  { from: 'node-2', fromPort: 'out-true', to: 'node-3' },
  { from: 'node-2', fromPort: 'out-false', to: 'node-4' }
];

const state = {
  nodeCounter: 4,
  selectedPort: null,
  autoTimer: null,
  modalMode: null,
  editingNodeId: null,
  nodes: DEFAULT_NODES.map((n) => ({ ...n })),
  connections: DEFAULT_CONNECTIONS.map((c) => ({ ...c }))
};

const simulator = new FlowSimulator(MAX_SIMULATION_STEPS);

const canvas = document.getElementById('canvas');
const wiresLayer = document.getElementById('wiresLayer');
const logList = document.getElementById('logList');
const autoRunBtn = document.getElementById('autoRunBtn');

const modalBackdrop = document.getElementById('modalBackdrop');
const modalTitle = document.getElementById('modalTitle');
const editNodeFields = document.getElementById('editNodeFields');
const importJsonFields = document.getElementById('importJsonFields');
const modalError = document.getElementById('modalError');
const modalCloseBtn = document.getElementById('modalCloseBtn');
const modalCancelBtn = document.getElementById('modalCancelBtn');
const modalConfirmBtn = document.getElementById('modalConfirmBtn');

const nodeTitleInput = document.getElementById('nodeTitleInput');
const nodeOpSelect = document.getElementById('nodeOpSelect');
const nodeOperandInput = document.getElementById('nodeOperandInput');
const jsonTextarea = document.getElementById('jsonTextarea');

function log(message) {
  const div = document.createElement('div');
  div.className = 'log-item';
  div.textContent = message;
  logList.prepend(div);
}

function stopAutoRun() {
  if (state.autoTimer) {
    clearInterval(state.autoTimer);
    state.autoTimer = null;
    autoRunBtn.textContent = '▶ Chạy tự động';
  }
}

// --- LƯU & KHÔI PHỤC LOCALSTORAGE ---
function saveToStorage() {
  try {
    const snapshot = {
      nodeCounter: state.nodeCounter,
      nodes: state.nodes.map(({ id, title, op, operand, x, y }) => ({
        id,
        title,
        op,
        operand,
        x,
        y
      })),
      connections: state.connections
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch (err) {
    log(`⚠️ Không thể lưu LocalStorage: ${err.message}`);
  }
}

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.connections)) {
      return false;
    }

    const validOps = ['set', 'add', 'sub', 'mul', 'if_gt'];
    state.nodeCounter = Number(parsed.nodeCounter) || parsed.nodes.length;
    state.nodes = parsed.nodes.map((n, idx) => ({
      id: String(n.id || `node-${idx + 1}`),
      title: String(n.title || `Khối ${idx + 1}`),
      op: validOps.includes(n.op) ? n.op : 'add',
      operand: Number(n.operand) || 0,
      currentValue: null,
      status: 'idle',
      x: Number(n.x) || 80 + idx * 40,
      y: Number(n.y) || 100 + idx * 30
    }));

    state.connections = parsed.connections.map((c) => ({
      from: String(c.from),
      fromPort: String(c.fromPort || 'output'),
      to: String(c.to)
    }));

    return true;
  } catch (err) {
    log(`⚠️ Dữ liệu lưu tạm không hợp lệ: ${err.message}`);
    return false;
  }
}

function clearSavedStorage() {
  stopAutoRun();
  localStorage.removeItem(STORAGE_KEY);
  state.nodeCounter = DEFAULT_NODES.length;
  state.nodes = DEFAULT_NODES.map((n) => ({ ...n }));
  state.connections = DEFAULT_CONNECTIONS.map((c) => ({ ...c }));
  state.selectedPort = null;
  simulator.reset(state.nodes, state.connections, log);
  renderNodes();
  log('🗑 Đã xóa lưu tạm và khôi phục sơ đồ mặc định.');
}

// --- QUẢN LÝ MODAL ---
function showModalError(message) {
  modalError.textContent = message;
  modalError.classList.remove('hidden');
}

function hideModalError() {
  modalError.textContent = '';
  modalError.classList.add('hidden');
}

function closeModal() {
  state.modalMode = null;
  state.editingNodeId = null;
  hideModalError();
  editNodeFields.classList.add('hidden');
  importJsonFields.classList.add('hidden');
  modalBackdrop.classList.add('hidden');
}

function openEditNodeModal(node) {
  stopAutoRun();
  state.modalMode = 'edit-node';
  state.editingNodeId = node.id;
  hideModalError();

  modalTitle.textContent = `Chỉnh sửa Node (${node.id})`;
  nodeTitleInput.value = node.title;
  nodeOpSelect.value = node.op;
  nodeOperandInput.value = String(node.operand);

  editNodeFields.classList.remove('hidden');
  importJsonFields.classList.add('hidden');
  modalConfirmBtn.textContent = 'Lưu Node';
  modalBackdrop.classList.remove('hidden');
  nodeTitleInput.focus();
}

function openImportJsonModal() {
  stopAutoRun();
  state.modalMode = 'import-json';
  state.editingNodeId = null;
  hideModalError();

  modalTitle.textContent = 'Nhập cấu hình sơ đồ từ JSON';
  jsonTextarea.value = '';

  importJsonFields.classList.remove('hidden');
  editNodeFields.classList.add('hidden');
  modalConfirmBtn.textContent = 'Áp dụng JSON';
  modalBackdrop.classList.remove('hidden');
  jsonTextarea.focus();
}

function handleModalConfirm() {
  if (state.modalMode === 'edit-node') {
    const targetNode = state.nodes.find((n) => n.id === state.editingNodeId);
    if (!targetNode) {
      closeModal();
      return;
    }

    const nextTitle = nodeTitleInput.value.trim();
    const nextOp = nodeOpSelect.value;
    const nextOperand = Number(nodeOperandInput.value);

    if (Number.isNaN(nextOperand)) {
      showModalError('Tham số phải là một số hợp lệ.');
      return;
    }

    const wasCondition = targetNode.op === 'if_gt';
    const isNowCondition = nextOp === 'if_gt';

    targetNode.title = nextTitle || targetNode.title;
    targetNode.op = nextOp;
    targetNode.operand = nextOperand;

    if (wasCondition !== isNowCondition) {
      state.connections = state.connections.filter((c) => c.from !== targetNode.id);
    }

    saveToStorage();
    log(`Đã cập nhật [${targetNode.title}] (${simulator.formatOperation(targetNode)}).`);
    simulator.reset(state.nodes, state.connections);
    renderNodes();
    closeModal();
    return;
  }

  if (state.modalMode === 'import-json') {
    const raw = jsonTextarea.value.trim();
    if (!raw) {
      showModalError('Vui lòng dán nội dung JSON trước khi áp dụng.');
      return;
    }

    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.connections)) {
        throw new Error('JSON cần có đủ hai mảng "nodes" và "connections".');
      }

      const validOps = ['set', 'add', 'sub', 'mul', 'if_gt'];
      state.nodeCounter = parsed.nodes.length;
      state.nodes = parsed.nodes.map((n, idx) => ({
        id: String(n.id || `node-imported-${idx + 1}`),
        title: String(n.title || `Khối ${idx + 1}`),
        op: validOps.includes(n.op) ? n.op : 'add',
        operand: Number(n.operand) || 0,
        currentValue: null,
        status: 'idle',
        x: Number(n.x) || 80 + idx * 40,
        y: Number(n.y) || 100 + idx * 30
      }));

      state.connections = parsed.connections.map((c) => ({
        from: String(c.from),
        fromPort: String(c.fromPort || 'output'),
        to: String(c.to)
      }));

      saveToStorage();
      simulator.reset(state.nodes, state.connections, log);
      renderNodes();
      log('📥 Đã nhập sơ đồ JSON thành công.');
      closeModal();
    } catch (err) {
      showModalError(`JSON không hợp lệ: ${err.message}`);
    }
  }
}

// --- VẼ NODES VÀ DÂY NỐI ---
function renderNodes() {
  canvas.querySelectorAll('.node').forEach((el) => el.remove());

  state.nodes.forEach((node) => {
    const isCondition = node.op === 'if_gt';
    const nodeEl = document.createElement('div');
    nodeEl.className = `node ${isCondition ? 'condition-node' : ''} ${node.status}`;
    nodeEl.id = node.id;
    nodeEl.style.left = `${node.x}px`;
    nodeEl.style.top = `${node.y}px`;

    const valueText = node.currentValue !== null ? `Giá trị: ${node.currentValue}` : 'Chưa chạy';
    const opText = simulator.formatOperation(node);

    const outputPortsHtml = isCondition
      ? `
        <div class="output-ports">
          <div class="port-row true-label">
            <span>Đúng</span>
            <div class="port out-true" data-node="${node.id}" data-port="out-true" data-dir="out" title="Nhánh Đúng (True)"></div>
          </div>
          <div class="port-row false-label">
            <span>Sai</span>
            <div class="port out-false" data-node="${node.id}" data-port="out-false" data-dir="out" title="Nhánh Sai (False)"></div>
          </div>
        </div>
      `
      : `<div class="port output" data-node="${node.id}" data-port="output" data-dir="out" title="Cổng ra"></div>`;

    nodeEl.innerHTML = `
      <div class="node-header">
        <span>${node.title}</span>
        <div class="node-actions">
          <button type="button" class="mini-btn edit-btn" title="Sửa node">Sửa</button>
          <button type="button" class="mini-btn danger del-btn" title="Xóa node">✕</button>
        </div>
      </div>
      <div class="node-body">
        <div class="port input" data-node="${node.id}" data-port="input" data-dir="in" title="Cổng vào"></div>
        <div class="node-info">
          <div>${opText}</div>
          <div class="node-value">${valueText}</div>
        </div>
        ${outputPortsHtml}
      </div>
    `;

    bindNodeEvents(nodeEl, node);
    canvas.appendChild(nodeEl);
  });

  renderWires();
}

function getPortCenter(nodeId, portName) {
  const nodeEl = document.getElementById(nodeId);
  const portEl = nodeEl?.querySelector(`.port[data-port="${portName}"]`);
  if (!portEl) return { x: 0, y: 0 };

  const canvasRect = canvas.getBoundingClientRect();
  const portRect = portEl.getBoundingClientRect();

  return {
    x: portRect.left - canvasRect.left + portRect.width / 2,
    y: portRect.top - canvasRect.top + portRect.height / 2
  };
}

function renderWires() {
  wiresLayer.innerHTML = '';

  state.connections.forEach((conn) => {
    const portName = conn.fromPort || 'output';
    const start = getPortCenter(conn.from, portName);
    const end = getPortCenter(conn.to, 'input');

    const curve = Math.max(50, Math.abs(end.x - start.x) * 0.5);
    const d = `M ${start.x} ${start.y} C ${start.x + curve} ${start.y}, ${end.x - curve} ${end.y}, ${end.x} ${end.y}`;

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);

    const key = `${conn.from}:${portName}->${conn.to}`;
    path.setAttribute('class', simulator.activeWires.has(key) ? 'wire active' : 'wire');
    wiresLayer.appendChild(path);
  });
}

function deleteNode(nodeId) {
  stopAutoRun();
  const target = state.nodes.find((n) => n.id === nodeId);
  state.nodes = state.nodes.filter((n) => n.id !== nodeId);
  state.connections = state.connections.filter((c) => c.from !== nodeId && c.to !== nodeId);

  if (state.selectedPort?.nodeId === nodeId) {
    state.selectedPort = null;
  }

  saveToStorage();
  log(`Đã xóa node [${target ? target.title : nodeId}].`);
  simulator.reset(state.nodes, state.connections);
  renderNodes();
}

function bindNodeEvents(nodeEl, node) {
  nodeEl.querySelector('.edit-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    openEditNodeModal(node);
  });

  nodeEl.querySelector('.del-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    deleteNode(node.id);
  });

  const header = nodeEl.querySelector('.node-header');
  header.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) return;

    const canvasRect = canvas.getBoundingClientRect();
    const offsetX = e.clientX - canvasRect.left - node.x;
    const offsetY = e.clientY - canvasRect.top - node.y;

    function onMouseMove(moveEvent) {
      const maxX = canvas.clientWidth - nodeEl.offsetWidth;
      const maxY = canvas.clientHeight - nodeEl.offsetHeight;
      node.x = Math.max(0, Math.min(maxX, moveEvent.clientX - canvasRect.left - offsetX));
      node.y = Math.max(0, Math.min(maxY, moveEvent.clientY - canvasRect.top - offsetY));
      nodeEl.style.left = `${node.x}px`;
      nodeEl.style.top = `${node.y}px`;
      renderWires();
    }

    function onMouseUp() {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      saveToStorage();
    }

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  });

  nodeEl.querySelectorAll('.port').forEach((portEl) => {
    portEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const nodeId = portEl.dataset.node;
      const portName = portEl.dataset.port;
      const dir = portEl.dataset.dir;

      if (!state.selectedPort) {
        state.selectedPort = { nodeId, portName, dir, el: portEl };
        portEl.classList.add('selected');
        return;
      }

      if (state.selectedPort.el === portEl) {
        state.selectedPort.el.classList.remove('selected');
        state.selectedPort = null;
        return;
      }

      let fromId = null;
      let fromPort = null;
      let toId = null;

      if (state.selectedPort.dir === 'out' && dir === 'in') {
        fromId = state.selectedPort.nodeId;
        fromPort = state.selectedPort.portName;
        toId = nodeId;
      } else if (state.selectedPort.dir === 'in' && dir === 'out') {
        fromId = nodeId;
        fromPort = portName;
        toId = state.selectedPort.nodeId;
      }

      state.selectedPort.el.classList.remove('selected');
      state.selectedPort = null;

      if (fromId && toId && fromId !== toId) {
        const existingIndex = state.connections.findIndex(
          (c) => c.from === fromId && (c.fromPort || 'output') === fromPort && c.to === toId
        );

        if (existingIndex === -1) {
          state.connections.push({ from: fromId, fromPort, to: toId });
          log(`Đã nối ${fromId} (${fromPort}) → ${toId}.`);
        } else {
          state.connections.splice(existingIndex, 1);
          log(`Đã gỡ dây nối ${fromId} (${fromPort}) → ${toId}.`);
        }
        saveToStorage();
        stopAutoRun();
        simulator.reset(state.nodes, state.connections);
        renderNodes();
      }
    });
  });
}

function exportFlowJson() {
  const payload = JSON.stringify(
    {
      nodes: state.nodes.map(({ id, title, op, operand, x, y }) => ({
        id,
        title,
        op,
        operand,
        x,
        y
      })),
      connections: state.connections
    },
    null,
    2
  );

  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'flow-config.json';
  a.click();
  URL.revokeObjectURL(url);
  log('💾 Đã xuất sơ đồ ra file flow-config.json.');
}

modalCloseBtn.addEventListener('click', closeModal);
modalCancelBtn.addEventListener('click', closeModal);
modalConfirmBtn.addEventListener('click', handleModalConfirm);

modalBackdrop.addEventListener('click', (e) => {
  if (e.target === modalBackdrop) closeModal();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.modalMode !== null) closeModal();
});

document.getElementById('addNodeBtn').addEventListener('click', () => {
  stopAutoRun();
  state.nodeCounter += 1;
  const id = `node-${Date.now()}`;
  state.nodes.push({
    id,
    title: `Khối #${state.nodeCounter}`,
    op: 'add',
    operand: DEFAULT_NODE_OPERAND,
    currentValue: null,
    status: 'idle',
    x: 140 + (state.nodeCounter * 35) % 280,
    y: 120 + (state.nodeCounter * 30) % 200
  });
  saveToStorage();
  simulator.reset(state.nodes, state.connections);
  renderNodes();
  log(`Đã thêm Khối #${state.nodeCounter}.`);
});

document.getElementById('clearWiresBtn').addEventListener('click', () => {
  stopAutoRun();
  state.connections.length = 0;
  saveToStorage();
  simulator.reset(state.nodes, state.connections);
  renderNodes();
  log('Đã xóa toàn bộ dây nối.');
});

document.getElementById('stepBtn').addEventListener('click', () => {
  stopAutoRun();
  simulator.step(state.nodes, state.connections, log);
  renderNodes();
});

autoRunBtn.addEventListener('click', () => {
  if (state.autoTimer) {
    stopAutoRun();
    log('Đã tạm dừng chạy tự động.');
    return;
  }

  if (simulator.queue.length === 0) {
    simulator.reset(state.nodes, state.connections);
  }

  autoRunBtn.textContent = '⏸ Tạm dừng';
  const first = simulator.step(state.nodes, state.connections, log);
  renderNodes();

  if (first.finished) {
    stopAutoRun();
    return;
  }

  state.autoTimer = setInterval(() => {
    const result = simulator.step(state.nodes, state.connections, log);
    renderNodes();
    if (result.finished) {
      stopAutoRun();
    }
  }, AUTO_RUN_INTERVAL_MS);
});

document.getElementById('resetSimBtn').addEventListener('click', () => {
  stopAutoRun();
  simulator.reset(state.nodes, state.connections, log);
  renderNodes();
});

document.getElementById('exportJsonBtn').addEventListener('click', exportFlowJson);
document.getElementById('importJsonBtn').addEventListener('click', openImportJsonModal);
document.getElementById('clearStorageBtn').addEventListener('click', clearSavedStorage);

const restored = loadFromStorage();
simulator.reset(state.nodes, state.connections, log);
renderNodes();
if (restored) {
  log('💾 Đã khôi phục sơ đồ đã lưu từ LocalStorage.');
}