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
  return { close, host };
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
});
