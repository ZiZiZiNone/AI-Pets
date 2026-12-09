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
  const minutes = host.querySelector<HTMLInputElement>('input[title="自定义分钟数 (1~180m)"]');
  if (!minutes) throw new Error('缺少自定义分钟数输入框');
  const setMinutes = (value: string) => {
    minutes.value = value;
    minutes.dispatchEvent(new Event('input', { bubbles: true }));
  };
  return { app, button, store, setMinutes, display: () => host.textContent ?? '' };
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

  it('无效时长有提示，不会悄悄启动另一段计时', async () => {
    for (const value of ['', '0', '181', '1.5']) {
      tab.setMinutes(value);
      await nextTick();
      const start = tab.button('🔥');
      expect(start.disabled).toBe(true);
      expect(tab.display()).toContain('请输入 1 到 180 的整数');
      start.click();
      await nextTick();
      expect(tab.display()).not.toContain('⏸ 暂停');
    }

    tab.button('5m 小憩').click();
    await nextTick();
    expect(tab.display()).toContain('05:00');
  });

  it('允许两个边界值，并显示实际启动的时长', async () => {
    for (const [value, clock] of [['1', '01:00'], ['180', '180:00']]) {
      tab.setMinutes(value);
      await nextTick();
      const start = tab.button(`${value}m 专注`);
      expect(start.disabled).toBe(false);
      start.click();
      await nextTick();
      expect(tab.display()).toContain(clock);
    }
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
