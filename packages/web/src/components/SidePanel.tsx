import type { ReactNode } from 'react';
import { X } from '../adapters/icon-adapter.js';

export interface SidePanelProps<Tab extends string> {
  current: Tab | null;
  tabs: readonly { id: Tab; name: string; content: ReactNode }[];
  onChangeTab: (tab: Tab) => void;
  onClose: () => void;
}

export function SidePanel<Tab extends string>(props: SidePanelProps<Tab>) {
  const { current, tabs, onChangeTab, onClose } = props;
  return (
    <aside className="panel" aria-label="Side panel" inert={!current}>
      <div className="panel__inner">
        <nav className="tabs panel__tabs" aria-label="Side panel">
          {tabs.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              aria-current={current === id ? 'page' : undefined}
              onClick={() => onChangeTab(id)}
            >
              {name}
            </button>
          ))}
          <button type="button" className="panel__close" aria-label="Close panel" onClick={onClose}>
            <X size={14} aria-hidden="true" />
          </button>
        </nav>
        {tabs.map(({ id, content }) => (
          <div key={id} className={`panel__body panel__body--${id}`} hidden={current !== id}>
            {content}
          </div>
        ))}
      </div>
    </aside>
  );
}
