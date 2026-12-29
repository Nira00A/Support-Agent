import { contextBridge, ipcRenderer } from 'electron';
import type { Bridge, MoveProgress } from '../shared/api.ts';
import type { AppEvent } from '../shared/types.ts';

const bridge: Bridge = {
  call: (method, input) => ipcRenderer.invoke('call', method, input),
  onClosing(save) {
    ipcRenderer.removeAllListeners('closing');
    ipcRenderer.on('closing', () => void save().catch(() => false).then((saved) => ipcRenderer.send('closing-done', saved)));
  },
  onEvent(listener) {
    const handler = (_event: unknown, event: AppEvent) => listener(event);
    ipcRenderer.on('event', handler);
    return () => ipcRenderer.off('event', handler);
  },
  onMoveProgress(listener) {
    const handler = (_event: unknown, progress: MoveProgress) => listener(progress);
    ipcRenderer.on('move-progress', handler);
    return () => ipcRenderer.off('move-progress', handler);
  },
};

contextBridge.exposeInMainWorld('cobalt', bridge);
