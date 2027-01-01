import {
  type RealtimeTransitionEvent,
  type ServerPushMessage,
  ServiceContainer,
  type WorkspaceSnapshot
} from '@local-project-planner/shared';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { type Mock, vi } from 'vitest';
import { App } from '../../src/App.js';
import { BrowserPreferenceStore } from '../../src/adapters/preference-store.js';
import type { RealtimeClientPort } from '../../src/adapters/realtime-client-adapter.js';
import { PREFERENCE_STORE_TOKEN, REALTIME_CLIENT_TOKEN } from '../../src/wiring/app-container.js';

function fakeClient(
  answer: WorkspaceSnapshot | Error,
  setFolders: RealtimeClientPort['setFolders']
) {
  let push: (message: ServerPushMessage) => void = () => {};
  const read = async () => {
    if (answer instanceof Error) throw answer;
    return { snapshot: answer };
  };
  const client: RealtimeClientPort = {
    connect({ onMessage, onConnectionChange }) {
      push = onMessage;
      onConnectionChange('live');
      return () => {};
    },
    fetchSnapshot: async () => ({ ...(await read()), recentEvents: [] }),
    setFolders,
    triggerRefresh: read,
    fetchSessions: async () => ({ sessions: [], availability: { agy: true, claude: true } }),
    sendChatTurn: async () => ({ turnId: 'turn-1' }),
    cancelChatTurn: async () => {}
  };
  return { client, push: (message: ServerPushMessage) => push(message) };
}

export class PageRobot {
  private constructor(
    private readonly host: HTMLElement,
    private readonly push: (message: ServerPushMessage) => void,
    readonly setFolders: Mock<RealtimeClientPort['setFolders']>,
    readonly close: () => Promise<void>
  ) {}

  static async open(answer: WorkspaceSnapshot | Error, address = '/'): Promise<PageRobot> {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    window.history.replaceState(null, '', address);
    const setFolders = vi.fn<RealtimeClientPort['setFolders']>();
    const { client, push } = fakeClient(answer, setFolders);
    const container = new ServiceContainer()
      .register(REALTIME_CLIENT_TOKEN, () => client)
      .register(PREFERENCE_STORE_TOKEN, () => new BrowserPreferenceStore());
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    await act(async () => root.render(createElement(App, { container })));
    return new PageRobot(host, push, setFolders, async () => {
      await act(async () => root.unmount());
      host.remove();
    });
  }

  get view(): HTMLElement {
    return this.find('.view');
  }

  get address(): string {
    return window.location.hash;
  }

  get panelTitle(): string | null {
    return this.host.querySelector('.has-panel .details h2')?.textContent ?? null;
  }

  get focusedTicket(): string | undefined {
    return (document.activeElement as HTMLElement | null)?.dataset.uid;
  }

  get hasHiddenText(): boolean {
    return document.querySelector('textarea[style]') !== null;
  }

  watchOldCopy(): () => string {
    let copied = '';
    document.execCommand = () => {
      copied = (document.activeElement as HTMLTextAreaElement).value;
      return true;
    };
    return () => copied;
  }

  get openProjectName(): string | null {
    return this.find('h1').textContent;
  }

  shownTickets(): string[] {
    return [...this.view.querySelectorAll<HTMLElement>('[data-uid]')]
      .filter((element) => !element.closest('[inert]'))
      .map((element) => element.dataset.uid ?? '');
  }

  ticket(uid: string): HTMLElement {
    return this.find(`.view [data-uid="${uid}"]`);
  }

  columnOf(uid: string): string | null | undefined {
    return this.ticket(uid).closest('ul')?.getAttribute('aria-label');
  }

  async clickTicket(uid: string): Promise<void> {
    await act(async () => {
      this.ticket(uid).focus();
      this.ticket(uid).click();
    });
  }

  async clickProject(id: string): Promise<void> {
    await act(async () => this.find(`[data-project="${id}"]`).click());
  }

  homeGroups(): Record<string, string[]> {
    return Object.fromEntries(
      [...this.view.querySelectorAll('section')].map((section) => [
        section.getAttribute('aria-label') ?? '',
        [...section.querySelectorAll<HTMLElement>('[data-home-project]')].map(
          (row) => row.dataset.homeProject ?? ''
        )
      ])
    );
  }

  listedProjects(): string[] {
    return [...this.host.querySelectorAll<HTMLElement>('.projects [data-project]')].map(
      (entry) => entry.dataset.project ?? ''
    );
  }

  async chooseInSidebar(order: string): Promise<void> {
    const select = this.find('.projects select') as HTMLSelectElement;
    await act(async () => {
      select.value = order;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  standard(): { fileKeys: string[]; statuses: string[] } | null {
    const page = this.view.querySelector('.standard');
    const read = (name: string) =>
      [...(page?.querySelectorAll(`[data-${name}]`) ?? [])].map(
        (row) => row.getAttribute(`data-${name}`) ?? ''
      );
    return page && { fileKeys: read('file-key'), statuses: read('status') };
  }

  get text(): string {
    return this.view.textContent ?? '';
  }

  linksInView(): string[] {
    return [...this.view.querySelectorAll('a')].map((link) => link.href);
  }

  epics(): string[] {
    return [...this.view.querySelectorAll<HTMLElement>('[data-epic]')].map(
      (row) => row.dataset.epic ?? ''
    );
  }

  async clickEpic(uid: string): Promise<void> {
    await act(async () => this.find(`.view [data-epic="${uid}"]`).click());
  }

  async clickButton(name: string): Promise<void> {
    const button = [...this.host.querySelectorAll('button')].find((candidate) =>
      [candidate.textContent?.trim(), candidate.getAttribute('aria-label')].includes(name)
    );
    if (!button) throw new Error(`No button "${name}"`);
    await act(async () => button.click());
  }

  async pressKey(key: string, options: KeyboardEventInit = {}): Promise<void> {
    await act(async () => {
      (document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
      );
    });
  }

  async addFolder(path: string, place = '.folder__menu'): Promise<void> {
    await this.typeIn(`${place} .folder-form input`, path);
    await act(async () => {
      (this.find(`${place} .folder-form`) as HTMLFormElement).requestSubmit();
    });
  }

  listedFolders(): string[] {
    return [...this.host.querySelectorAll<HTMLElement>('[data-folder]')].map(
      (row) => row.textContent ?? ''
    );
  }

  get folderError(): string | null {
    return this.host.querySelector('.folder-form__error')?.textContent ?? null;
  }

  async typeInJump(text: string): Promise<void> {
    await this.typeIn('.palette input', text);
  }

  private async typeIn(selector: string, text: string): Promise<void> {
    const input = this.find(selector) as HTMLInputElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    await act(async () => {
      setValue?.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  async goBack(): Promise<void> {
    await act(async () => {
      const arrived = new Promise((resolve) =>
        window.addEventListener('popstate', resolve, { once: true })
      );
      window.history.back();
      await arrived;
    });
  }

  async receiveUpdate(
    snapshot: WorkspaceSnapshot,
    events: RealtimeTransitionEvent[] = []
  ): Promise<void> {
    await act(async () => this.push({ type: 'snapshot.update', snapshot, events }));
  }

  private find(selector: string): HTMLElement {
    const element = this.host.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`Nothing on the page matches ${selector}`);
    return element;
  }
}
