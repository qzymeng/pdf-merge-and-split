import { ref, onMounted } from 'vue';

const HISTORY_KEY = 'pdf-editor-history';
const MAX_HISTORY_SIZE = 50;

/**
 * 撤销/重做组合式函数
 * @param {Ref} stateRef - 需要追踪的状态响应式对象
 * @param {Function} onRestore - 恢复状态时的回调函数
 */
export function useHistory(stateRef, onRestore) {
  const undoStack = ref([]);
  const redoStack = ref([]);
  let isInternalChange = false;

  // 保存历史到本地
  function saveToLocal() {
    try {
      const data = {
        undo: undoStack.value,
        redo: redoStack.value
      };
      localStorage.setItem(HISTORY_KEY, JSON.stringify(data));
    } catch (e) {
      console.warn('保存历史记录失败:', e);
    }
  }

  // 从本地加载历史
  function loadFromLocal() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data) {
        undoStack.value = data.undo || [];
        redoStack.value = data.redo || [];
      }
    } catch (e) {
      console.warn('加载历史记录失败:', e);
    }
  }

  /**
   * 推送新状态到历史记录
   */
  function push(state) {
    if (isInternalChange) return;

    // 深拷贝状态，防止引用问题
    const snapshot = JSON.parse(JSON.stringify(state));
    
    // 如果新状态与栈顶状态一致，则不记录
    const lastState = undoStack.value[undoStack.value.length - 1];
    if (lastState && JSON.stringify(lastState) === JSON.stringify(snapshot)) {
      return;
    }

    undoStack.value.push(snapshot);
    if (undoStack.value.length > MAX_HISTORY_SIZE) {
      undoStack.value.shift();
    }
    
    // 产生新操作时，清空重做栈
    redoStack.value = [];
    saveToLocal();
  }

  /**
   * 撤销
   */
  function undo() {
    if (undoStack.value.length <= 1) return; // 至少保留一个当前状态

    const currentState = undoStack.value.pop();
    redoStack.value.push(currentState);
    
    const prevState = undoStack.value[undoStack.value.length - 1];
    applyState(prevState);
    saveToLocal();
  }

  /**
   * 重做
   */
  function redo() {
    if (redoStack.value.length === 0) return;

    const nextState = redoStack.value.pop();
    undoStack.value.push(nextState);
    
    applyState(nextState);
    saveToLocal();
  }

  function applyState(state) {
    isInternalChange = true;
    const snapshot = JSON.parse(JSON.stringify(state));
    if (onRestore) {
      onRestore(snapshot);
    } else {
      stateRef.value = snapshot;
    }
    // 延迟恢复标识，确保同步变更已完成
    setTimeout(() => {
      isInternalChange = false;
    }, 0);
  }

  /**
   * 初始化
   * @param {any} initialState - 初始状态
   */
  function init(initialState) {
    loadFromLocal();
    if (undoStack.value.length === 0 && initialState) {
      undoStack.value.push(JSON.parse(JSON.stringify(initialState)));
    }
  }

  function clear() {
    undoStack.value = [];
    redoStack.value = [];
    localStorage.removeItem(HISTORY_KEY);
  }

  /**
   * 用最新状态替换栈顶快照，但不新增撤销步骤。
   * 用于页面编辑器退出后同步基线：编辑元素期间的改动不进入页面操作历史，
   * 退出时把当前 files 写回栈顶，避免之后撤销某次页面操作时把元素改动一并丢失。
   * @param {any} state - 需要作为新基线的当前状态。
   * @returns {void}
   */
  function replaceTop(state) {
    const snapshot = JSON.parse(JSON.stringify(state));
    if (undoStack.value.length === 0) {
      undoStack.value.push(snapshot);
    } else {
      undoStack.value[undoStack.value.length - 1] = snapshot;
    }
    saveToLocal();
  }

  return {
    undoStack,
    redoStack,
    push,
    undo,
    redo,
    init,
    clear,
    replaceTop,
    canUndo: () => undoStack.value.length > 1,
    canRedo: () => redoStack.value.length > 0
  };
}
