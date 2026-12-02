import React, { useCallback, useEffect, useState } from 'react';
import { ignoresPlaybackShortcut } from '../shortcuts';
import './SubtitleMask.css';

const STORAGE_KEY = 'hongguo:subtitle-mask:v1';
const DEFAULT_STATE = { enabled: false, bottomPct: 16, heightPct: 14, mode: 'blur' };

export const SUBTITLE_MASK_TOGGLE_EVENT = 'hongguo:subtitle-mask-toggle';
export const SUBTITLE_MASK_CHANGE_EVENT = 'hongguo:subtitle-mask-changed';

function readState() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
    if (raw && typeof raw === 'object') {
      const heightPct = Math.max(4, Math.min(45, Number(raw.heightPct) || DEFAULT_STATE.heightPct));
      const bottomPct = Math.max(0, Math.min(96 - heightPct, Number(raw.bottomPct) ?? DEFAULT_STATE.bottomPct));
      const mode = raw.mode === 'black' ? 'black' : 'blur';
      return { enabled: !!raw.enabled, bottomPct, heightPct, mode };
    }
  } catch { /* ignore */ }
  return { ...DEFAULT_STATE };
}

function saveState(next) {
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
}

export function useSubtitleMask(stageRef, floating = false) {
  const [state, setState] = useState(readState);

  const update = useCallback((patch) => {
    setState(prev => {
      const next = typeof patch === 'function' ? patch(prev) : { ...prev, ...patch };
      saveState(next);
      window.dispatchEvent(new CustomEvent(SUBTITLE_MASK_CHANGE_EVENT, { detail: next }));
      return next;
    });
  }, []);

  const toggle = useCallback(() => {
    update(prev => ({ ...prev, enabled: !prev.enabled }));
  }, [update]);

  const toggleMode = useCallback(() => {
    update(prev => ({ ...prev, mode: prev.mode === 'black' ? 'blur' : 'black' }));
  }, [update]);

  const adjustHeight = useCallback((delta) => {
    update(prev => {
      const nextHeight = Math.max(4, Math.min(45, Math.round((prev.heightPct + delta) * 10) / 10));
      const nextBottom = Math.max(0, Math.min(96 - nextHeight, prev.bottomPct));
      return { ...prev, heightPct: nextHeight, bottomPct: nextBottom };
    });
  }, [update]);

  useEffect(() => {
    const onToggleEvent = () => toggle();
    window.addEventListener(SUBTITLE_MASK_TOGGLE_EVENT, onToggleEvent);
    return () => window.removeEventListener(SUBTITLE_MASK_TOGGLE_EVENT, onToggleEvent);
  }, [toggle]);

  useEffect(() => {
    const win = stageRef?.current?.ownerDocument?.defaultView || window;
    const onKeyDown = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.isComposing) return;
      if (ignoresPlaybackShortcut(event.target)) return;
      if (event.code === 'KeyB' || String(event.key || '').toLowerCase() === 'b') {
        event.preventDefault();
        toggle();
      }
    };
    win.addEventListener('keydown', onKeyDown);
    if (win !== window) window.addEventListener('keydown', onKeyDown);
    return () => {
      win.removeEventListener('keydown', onKeyDown);
      if (win !== window) window.removeEventListener('keydown', onKeyDown);
    };
  }, [stageRef, floating, toggle]);

  return { ...state, update, toggle, toggleMode, adjustHeight };
}

export default function SubtitleMask({ mask, stageRef }) {
  if (!mask?.enabled) return null;

  const startDrag = (kind) => (event) => {
    event.preventDefault();
    event.stopPropagation();
    const stage = stageRef?.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.height) return;
    const doc = stage.ownerDocument || document;
    const startY = event.clientY;
    const startBottom = mask.bottomPct;
    const startHeight = mask.heightPct;

    const onMove = (e) => {
      const dyPct = ((e.clientY - startY) / rect.height) * 100;
      if (kind === 'move') {
        const nextBottom = Math.max(0, Math.min(96 - startHeight, startBottom - dyPct));
        mask.update({ bottomPct: Math.round(nextBottom * 10) / 10 });
      } else if (kind === 'top') {
        const nextHeight = Math.max(4, Math.min(45, Math.min(96 - startBottom, startHeight - dyPct)));
        mask.update({ heightPct: Math.round(nextHeight * 10) / 10 });
      } else if (kind === 'bottom') {
        const topPct = startBottom + startHeight;
        const nextBottom = Math.max(0, Math.min(topPct - 4, startBottom - dyPct));
        const nextHeight = Math.max(4, Math.min(45, topPct - nextBottom));
        mask.update({
          bottomPct: Math.round((topPct - nextHeight) * 10) / 10,
          heightPct: Math.round(nextHeight * 10) / 10,
        });
      }
    };

    const onUp = () => {
      doc.removeEventListener('pointermove', onMove);
      doc.removeEventListener('pointerup', onUp);
      doc.removeEventListener('pointercancel', onUp);
    };

    doc.addEventListener('pointermove', onMove);
    doc.addEventListener('pointerup', onUp);
    doc.addEventListener('pointercancel', onUp);
  };

  const pillBottom = Math.min(92, mask.bottomPct + mask.heightPct);

  return (
    <>
      <div
        className={`subtitle-mask-bar subtitle-mask-${mask.mode}`}
        style={{ bottom: `${mask.bottomPct}%`, height: `${mask.heightPct}%` }}
        onPointerDown={startDrag('move')}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => { e.stopPropagation(); mask.toggleMode(); }}
      >
        <div className="subtitle-mask-handle subtitle-mask-handle-top" onPointerDown={startDrag('top')} />
        <div className="subtitle-mask-handle subtitle-mask-handle-bottom" onPointerDown={startDrag('bottom')} />
      </div>
      <div
        className="subtitle-mask-dock"
        style={{ bottom: `${pillBottom}%` }}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <span className="subtitle-mask-drag" onPointerDown={startDrag('move')} title="按住上下拖动遮罩位置">↕ 遮罩</span>
        <button type="button" onClick={() => mask.adjustHeight(2)} title="调高遮罩">+</button>
        <button type="button" onClick={() => mask.adjustHeight(-2)} title="调矮遮罩">-</button>
        <button type="button" onClick={mask.toggleMode} title="切换毛玻璃/纯黑">{mask.mode === 'blur' ? '纯黑' : '模糊'}</button>
      </div>
    </>
  );
}
