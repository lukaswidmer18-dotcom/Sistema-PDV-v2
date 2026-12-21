import { describe, expect, it } from "vitest";
import { IOS_NOTICE_TEXT, markIosNoticeShown, shouldShowIosNotice } from "../src/ios-notice";
import { createMemoryStorage } from "../src/promoter-drafts";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
const IPAD_AS_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
const DESKTOP_MAC = IPAD_AS_MAC;

describe("aviso do iPhone: o envio só acontece com o app aberto", () => {
  it("aparece no iPhone e no iPad (que se apresenta como Mac, com toque), uma vez", () => {
    const storage = createMemoryStorage();
    expect(shouldShowIosNotice({ userAgent: IPHONE, maxTouchPoints: 5, storage })).toBe(true);
    expect(shouldShowIosNotice({ userAgent: IPAD_AS_MAC, maxTouchPoints: 5, storage })).toBe(true);
    markIosNoticeShown(storage);
    expect(shouldShowIosNotice({ userAgent: IPHONE, maxTouchPoints: 5, storage })).toBe(false);
  });

  it("não aparece no Android nem em Mac sem toque", () => {
    const storage = createMemoryStorage();
    expect(shouldShowIosNotice({ userAgent: ANDROID, maxTouchPoints: 5, storage })).toBe(false);
    expect(shouldShowIosNotice({ userAgent: DESKTOP_MAC, maxTouchPoints: 0, storage })).toBe(false);
  });

  it("sem armazenamento para lembrar, não insiste: não mostra", () => {
    const broken = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("bloqueado"); }, removeItem: () => undefined };
    expect(shouldShowIosNotice({ userAgent: IPHONE, maxTouchPoints: 5, storage: broken })).toBe(false);
  });

  it("o texto fala do app aberto e da fila", () => {
    expect(IOS_NOTICE_TEXT).toMatch(/iPhone/);
    expect(IOS_NOTICE_TEXT).toMatch(/aberto/);
  });
});
