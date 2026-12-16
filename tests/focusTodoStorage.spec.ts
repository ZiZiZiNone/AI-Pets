import { createPinia } from 'pinia';
import { createApp, nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FocusTodoTab from '@/companion/FocusTodoTab.vue';
import { useCareStore } from '@/store/careStore';

const hosts: Array<() => void> = [];
function openPanel() {
  const host = document.createElement('div');
  const pinia = createPinia();
  const app = createApp(FocusTodoTab);
  app.use(pinia);
  app.mount(host);
  const store = useCareStore(pinia);
  store.bindPresenter({ schedule: () => {}, audioPrefs: () => ({ dnd: true, volume: 0, petName: '测试' }) });
  const close = () => {
    store.disposeCareSync();
    app.unmount();
    hosts.splice(hosts.indexOf(close), 1);
  };
  hosts.push(close);
  return { close, host, store };
}

function addTask(host: HTMLElement, title: string) {
  const input = host.querySelector<HTMLInputElement>('input[placeholder*="待办事项"]')!;
  input.value = title;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
}

afterEach(() => {
  while (hosts.length) hosts[0]();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('待办保存', () => {
  it('正常添加的待办关闭重开后仍在', async () => {
    const first = openPanel();
    addTask(first.host, '整理便签');
    await nextTick();
    expect(first.host.textContent).toContain('整理便签');
    first.close();
    expect(openPanel().host.textContent).toContain('整理便签');
  });

  it('保存失败时不能让页面上的待办看起来已经保存', async () => {
    const panel = openPanel();
    const write = Storage.prototype.setItem;
    const failure = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage, key, value,
    ) {
      if (key === 'desktop_pet_todos_v2') throw new DOMException('Test storage is full', 'QuotaExceededError');
      write.call(this, key, value);
    });
    addTask(panel.host, '无法落盘的便签');
    await nextTick();
    expect(panel.host.textContent).toContain('无法落盘的便签');
    const warning = panel.host.querySelector('[role="status"]');
    expect(warning?.textContent ?? '缺少状态提示').toContain('待办未保存');
    expect(warning?.textContent ?? '缺少状态提示').toContain('关闭后可能丢失');
    const retry = [...panel.host.querySelectorAll('button')].find((b) => b.textContent?.includes('重试保存'));
    expect(retry).toBeDefined();
    retry?.click();
    await nextTick();
    expect(panel.host.querySelector('[role="status"]')).not.toBeNull();
    failure.mockRestore();
    retry?.click();
    await nextTick();
    expect(panel.host.querySelector('[role="status"]')).toBeNull();
    panel.close();
    expect(openPanel().host.textContent).toContain('无法落盘的便签');
  });
  it('另一面板只接收已保存的待办，重试成功后再同步', async () => {
    const writer = openPanel();
    const reader = openPanel();
    writer.store.initCareSync(false);
    reader.store.initCareSync(false);
    const original = Storage.prototype.setItem;
    const failure = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage, key, value,
    ) {
      if (key === 'desktop_pet_todos_v2') throw new DOMException('Test storage is full', 'QuotaExceededError');
      original.call(this, key, value);
    });
    addTask(writer.host, '双面板便签');
    const label = writer.host.querySelector<HTMLInputElement>('.pomo-task-input')!;
    label.value = '同步顺序确认';
    label.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => expect(reader.host.querySelector<HTMLInputElement>('.pomo-task-input')?.value)
      .toBe('同步顺序确认'));
    expect(writer.host.textContent).toContain('待办未保存');
    expect(reader.host.textContent).not.toContain('双面板便签');
    failure.mockRestore();
    [...writer.host.querySelectorAll('button')].find((button) => button.textContent?.includes('重试保存'))!.click();
    await vi.waitFor(() => expect(reader.host.textContent).toContain('双面板便签'));
    expect(writer.host.textContent).not.toContain('待办未保存');
    expect(openPanel().host.textContent).toContain('双面板便签');
  });
  it('保留本地待重试编辑和另一面板已经保存的编辑', async () => {
    const writer = openPanel();
    const peer = openPanel();
    writer.store.initCareSync(false);
    peer.store.initCareSync(false);
    const original = Storage.prototype.setItem;
    const failure = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage, key, value,
    ) {
      if (key === 'desktop_pet_todos_v2') throw new DOMException('Test storage is full', 'QuotaExceededError');
      original.call(this, key, value);
    });
    addTask(writer.host, '本地待重试');
    await nextTick();
    expect(writer.host.textContent).toContain('待办未保存');
    failure.mockRestore();

    addTask(peer.host, '另一面板已保存');
    await vi.waitFor(() => expect(writer.host.textContent).toContain('另一面板已保存'));
    expect(writer.host.textContent).toContain('本地待重试');
    expect(localStorage.getItem('desktop_pet_todos_v2')).toContain('另一面板已保存');
    expect(localStorage.getItem('desktop_pet_todos_v2')).not.toContain('本地待重试');

    [...writer.host.querySelectorAll('button')].find((b) => b.textContent?.includes('重试保存'))!.click();
    await vi.waitFor(() => expect(peer.host.textContent).toContain('本地待重试'));
    expect(peer.host.textContent).toContain('另一面板已保存');
    writer.close();
    peer.close();
    const reopened = openPanel().host;
    expect(reopened.textContent).toContain('本地待重试');
    expect(reopened.textContent).toContain('另一面板已保存');
  });
});
