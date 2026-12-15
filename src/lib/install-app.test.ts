import { describe, expect, it } from "vitest";
import { detectPlatform, dismissedRecently, installPath, isInAppBrowser } from "./install-app";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPAD_DESKTOP_MODE =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const INSTAGRAM = `${IPHONE} Instagram 360.0.0.0`;
const FIREFOX_PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";

describe("instalar como app", () => {
  it("reconhece o aparelho", () => {
    expect(detectPlatform(IPHONE)).toBe("ios");
    expect(detectPlatform(IPAD_DESKTOP_MODE, 5)).toBe("ios");
    expect(detectPlatform(IPAD_DESKTOP_MODE, 0)).toBe("desktop");
    expect(detectPlatform(ANDROID_CHROME)).toBe("android");
    expect(detectPlatform(FIREFOX_PC)).toBe("desktop");
  });

  it("reconhece navegador de dentro de app", () => {
    expect(isInAppBrowser(INSTAGRAM)).toBe(true);
    expect(isInAppBrowser(IPHONE)).toBe(false);
    expect(isInAppBrowser(ANDROID_CHROME)).toBe(false);
  });

  it("escolhe o caminho certo", () => {
    expect(installPath({ ua: ANDROID_CHROME, canPrompt: true })).toBe("prompt");
    expect(installPath({ ua: ANDROID_CHROME, canPrompt: false })).toBe("manual");
    expect(installPath({ ua: IPHONE, canPrompt: false })).toBe("ios");
    expect(installPath({ ua: INSTAGRAM, canPrompt: false })).toBe("in-app");
    expect(installPath({ ua: FIREFOX_PC, canPrompt: false })).toBe("manual");
  });

  it("o Agora não vale por 30 dias", () => {
    const now = Date.UTC(2026, 11, 15);
    expect(dismissedRecently(null, now)).toBe(false);
    expect(dismissedRecently("lixo", now)).toBe(false);
    expect(dismissedRecently(String(now - 29 * 86_400_000), now)).toBe(true);
    expect(dismissedRecently(String(now - 31 * 86_400_000), now)).toBe(false);
  });
});
