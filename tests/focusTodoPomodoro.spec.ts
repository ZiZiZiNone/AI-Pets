import { createPinia } from 'pinia';
import { createApp, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FocusTodoTab from '@/companion/FocusTodoTab.vue';
import { useCareStore } from '@/store/careStore';

function mountFocusTab() {
  const host = document.createElement('div');
  const pinia = createPinia();
  const app = createApp(FocusTodoTab);
  app.use(pinia);
  app.mount(host);
  const store = useCareStore(pinia);
  store.bindPresenter({
    schedule: () => {},
    audioPrefs: () => ({ dnd: true, volume: 0, petName: '测试' }),
  });
  const button = (label: string) => {
    const match = Array.from(host.querySelectorAll('button')).find((item) =>
      item.textContent?.includes(label)
    );
    if (!match) throw new Error(`缺少按钮：${label}`);
    return match;
  };
  return { app, button, store };
}

describe('专注面板的暂停和继续', () => {
  let tab: ReturnType<typeof mountFocusTab>;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    tab = mountFocusTab();
  });

  afterEach(() => {
    tab.store.disposeCareSync();
    tab.app.unmount();
    vi.useRealTimers();
  });

  it('没有开始计时或已重置时不能继续', async () => {
    expect(tab.button('继续').disabled).toBe(true);
    tab.store.togglePomodoroPause();
    expect(tab.store.pomodoro.running).toBe(false);

    tab.button('25m 专注').click();
    await nextTick();
    tab.button('重置').click();
    await nextTick();

    expect(tab.button('继续').disabled).toBe(true);
    tab.store.togglePomodoroPause();
    expect(tab.store.pomodoro.running).toBe(false);
  });

  it('暂停后可以继续原来的倒计时，但计时结束后不能继续', async () => {
    tab.store.startPomodoro(1);
    await nextTick();
    tab.button('暂停').click();
    await nextTick();
    expect(tab.button('继续').disabled).toBe(false);

    vi.advanceTimersByTime(1000);
    expect(tab.store.pomodoro.remainingSec).toBe(60);
    tab.button('继续').click();
    vi.advanceTimersByTime(1000);
    expect(tab.store.pomodoro.remainingSec).toBe(59);

    vi.advanceTimersByTime(59_000);
    await nextTick();
    expect(tab.store.pomodoro.remainingSec).toBe(0);
    expect(tab.button('继续').disabled).toBe(true);
  });
});
