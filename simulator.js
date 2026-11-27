export class FlowSimulator {
  constructor(maxSteps = 30) {
    this.maxSteps = maxSteps; // Giới hạn số bước mô phỏng mỗi lượt chạy
    this.queue = [];
    this.stepCount = 0;
    this.activeWires = new Set();
  }

  evaluateNode(node, incomingValue) {
    const operand = Number(node.operand) || 0;

    if (node.op === 'if_gt') {
      const passed = incomingValue > operand;
      return {
        outputValue: incomingValue,
        activePort: passed ? 'out-true' : 'out-false',
        branchLabel: passed
          ? `Đúng (${incomingValue} > ${operand})`
          : `Sai (${incomingValue} <= ${operand})`
      };
    }

    let outputValue = incomingValue;
    switch (node.op) {
      case 'set':
        outputValue = operand;
        break;
      case 'add':
        outputValue = incomingValue + operand;
        break;
      case 'sub':
        outputValue = incomingValue - operand;
        break;
      case 'mul':
        outputValue = incomingValue * operand;
        break;
      default:
        outputValue = incomingValue + operand;
    }

    return {
      outputValue,
      activePort: 'output',
      branchLabel: null
    };
  }

  formatOperation(node) {
    const operand = Number(node.operand) || 0;
    switch (node.op) {
      case 'set':
        return `Gán = ${operand}`;
      case 'add':
        return `Cộng +${operand}`;
      case 'sub':
        return `Trừ -${operand}`;
      case 'mul':
        return `Nhân ×${operand}`;
      case 'if_gt':
        return `Nếu > ${operand}`;
      default:
        return `Cộng +${operand}`;
    }
  }

  reset(nodes, connections, onLog) {
    this.stepCount = 0;
    this.activeWires.clear();

    nodes.forEach((node) => {
      node.currentValue = null;
      node.status = 'idle';
    });

    const incomingTargetIds = new Set(connections.map((c) => c.to));
    const startNodes = nodes.filter((n) => !incomingTargetIds.has(n.id));

    this.queue = startNodes.map((n) => ({
      nodeId: n.id,
      incomingValue: 0
    }));

    if (onLog) {
      if (this.queue.length === 0) {
        onLog('⚠️ Không có node bắt đầu (mọi node đều có dây nối vào).');
      } else {
        onLog(`Đã đặt lại mô phỏng (${this.queue.length} node bắt đầu).`);
      }
    }
  }

  step(nodes, connections, onLog) {
    if (this.stepCount === 0 && this.queue.length === 0) {
      this.reset(nodes, connections);
    }

    if (this.queue.length === 0) {
      if (onLog) onLog('✅ Đã chạy xong toàn bộ luồng dữ liệu.');
      return { finished: true, changed: false };
    }

    if (this.stepCount >= this.maxSteps) {
      if (onLog) onLog(`🛑 Dừng khẩn cấp: vượt quá ${this.maxSteps} bước (kiểm tra vòng lặp).`);
      return { finished: true, changed: false };
    }

    this.stepCount += 1;
    this.activeWires.clear();

    nodes.forEach((n) => {
      if (n.status === 'active') {
        n.status = 'done';
      }
    });

    const currentBatch = [...this.queue];
    this.queue = [];

    currentBatch.forEach((item) => {
      const node = nodes.find((n) => n.id === item.nodeId);
      if (!node) return;

      const result = this.evaluateNode(node, item.incomingValue);
      node.currentValue = result.outputValue;
      node.status = 'active';

      if (onLog) {
        if (result.branchLabel) {
          onLog(`Bước ${this.stepCount} [${node.title}]: ${result.branchLabel} → rẽ nhánh`);
        } else {
          onLog(`Bước ${this.stepCount} [${node.title}]: ${item.incomingValue} → ${result.outputValue}`);
        }
      }

      const outgoing = connections.filter(
        (c) => c.from === node.id && (c.fromPort || 'output') === result.activePort
      );

      outgoing.forEach((conn) => {
        const portName = conn.fromPort || 'output';
        this.activeWires.add(`${conn.from}:${portName}->${conn.to}`);
        this.queue.push({
          nodeId: conn.to,
          incomingValue: result.outputValue
        });
      });
    });

    return { finished: this.queue.length === 0, changed: true };
  }
}