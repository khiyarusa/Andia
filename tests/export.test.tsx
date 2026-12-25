import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { buildStoreZip, crc32 } from '../src/lib/zip';

vi.mock('../src/editor/MonacoPanel', () => ({
  default: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog" aria-label="ویرایشگر کد">
      <button type="button" onClick={onClose}>
        بستن
      </button>
    </div>
  ),
}));

function referenceCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

describe('پنل خروجی و بیلد', () => {
  it('کد Kotlin تولیدشده را نشان می‌دهد، فایل عوض می‌کند، کپی و دانلود می‌کند', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:andia');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    render(<App />);
    await user.click(screen.getByTestId('open-export'));
    const dialog = await screen.findByTestId('export-dialog');
    expect(dialog).toHaveAttribute('role', 'dialog');
    expect(screen.getByTestId('export-code-panel')).toBeInTheDocument();
    expect(screen.getByTestId('code-view').textContent).toContain('fun HomeScreen(state: AppState)');
    expect(screen.getByTestId('code-view').textContent).toContain('stringResource(R.string.home_title)');

    await user.click(screen.getByTestId('source-file-Theme.kt'));
    expect(screen.getByTestId('code-view').textContent).toContain('data class AndiaPalette');
    expect(screen.getByTestId('code-view').textContent).toContain('val LightPalette = AndiaPalette(');

    await user.click(screen.getByTestId('copy-code'));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('data class AndiaPalette'));
    expect(await screen.findByTestId('export-toast')).toHaveTextContent('کپی شد');

    await user.click(screen.getByTestId('download-source'));
    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('export-toast')).toHaveTextContent('کد منبع آماده شد');
    revokeUrl.mockRestore();
    createUrl.mockRestore();
    clickSpy.mockRestore();

    await user.click(screen.getByTestId('export-close'));
    expect(screen.queryByTestId('export-dialog')).not.toBeInTheDocument();
  });

  it('گزارش واقعی APK و Doctor را نشان می‌دهد و دانلود APK دارد', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId('open-export'));
    await user.click(screen.getByTestId('export-tab-apk'));
    const panel = screen.getByTestId('export-apk-panel');
    expect(panel).toHaveTextContent('فروشگاه نمونه');
    expect(within(panel).getByTestId('apk-size').textContent).toMatch(/مگابایت/);
    expect(within(panel).getByTestId('apk-permissions')).toHaveTextContent('بدون مجوز اضافه');
    expect(panel).toHaveTextContent('تست‌شده روی شبیه‌ساز');
    expect(panel).toHaveTextContent('اجرای اول بدون کرش');
    expect(panel).toHaveTextContent('مسیر خرید تا ثبت سفارش');
    expect(panel).toHaveTextContent('ir.andia.shop');
    expect(panel).toHaveTextContent('1.0.0');
    const apkLink = within(panel).getByTestId('download-apk');
    expect(apkLink).toHaveAttribute('href', '/andia-shop-debug.apk');
    expect(apkLink).toHaveAttribute('download', 'andia-shop-debug.apk');

    await user.click(screen.getByTestId('export-tab-doctor'));
    const doctor = screen.getByTestId('export-doctor-panel');
    expect(doctor).toHaveTextContent('JDK 17');
    expect(doctor).toHaveTextContent('Gradle 9.8.1');
    expect(doctor).toHaveTextContent('Android SDK');
    expect(doctor).toHaveTextContent('Build Tools 36.0.0');
    expect(doctor).toHaveTextContent('بدون رضایت تو هیچ دانلودی شروع نمی‌شود');
    expect(screen.getByTestId('doctor-jdk')).toHaveTextContent('JDK 17');
    expect(screen.getByTestId('doctor-gradle')).toHaveTextContent('9.8.1');
    expect(screen.getByTestId('doctor-platform36')).toHaveTextContent('37.2');

    await user.click(screen.getByTestId('export-tab-code'));
    expect(screen.getByTestId('export-code-panel')).toBeInTheDocument();
  });

  it('ZIP کد منبع ساختار معتبر دارد و CRC32 با مرجع بیت‌به‌بیت یکی است', () => {
    expect(crc32(new TextEncoder().encode('hello'))).toBe(0x3610a686);
    expect(crc32(new Uint8Array())).toBe(0);

    let seed = 0x12345678;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed;
    };
    let checked = 0;
    for (let caseIndex = 0; caseIndex < 512; caseIndex += 1) {
      const length = random() % 70;
      const bytes = Uint8Array.from({ length }, () => random() & 0xff);
      expect(crc32(bytes)).toBe(referenceCrc32(bytes));
      checked += 1;
    }
    expect(checked).toBe(512);

    const files = [
      { path: 'app/src/main/java/ir/andia/shop/generated/Screens.kt', content: 'package ir.andia.shop.generated\n\n// صفحه‌ها' },
      { path: 'README.md', content: 'سلام دنیا\n' },
      ...Array.from({ length: 24 }, (_, i) => ({
        path: `app/src/main/java/ir/andia/shop/generated/File${i}.kt`,
        content: `// فایل ${i}\nval value${i} = "${'x'.repeat(i * 7)}"\n`,
      })),
    ];
    const zip = buildStoreZip(files);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const decoder = new TextDecoder();
    let offset = 0;
    const entries: { path: string; data: Uint8Array; crc: number }[] = [];
    while (offset + 4 <= zip.byteLength && view.getUint32(offset, true) === 0x04034b50) {
      expect(view.getUint16(offset + 6, true) & 0x0800).toBe(0x0800);
      const crc = view.getUint32(offset + 14, true);
      const size = view.getUint32(offset + 18, true);
      const nameLength = view.getUint16(offset + 26, true);
      const extraLength = view.getUint16(offset + 28, true);
      const nameStart = offset + 30;
      const path = decoder.decode(zip.slice(nameStart, nameStart + nameLength));
      const dataStart = nameStart + nameLength + extraLength;
      const data = zip.slice(dataStart, dataStart + size);
      expect(crc).toBe(crc32(data));
      entries.push({ path, data, crc });
      offset = dataStart + size;
    }
    expect(entries.map((entry) => entry.path)).toEqual(files.map((file) => file.path));
    for (let i = 0; i < files.length; i += 1) {
      expect(decoder.decode(entries[i].data)).toBe(files[i].content);
      expect(entries[i].crc).toBe(referenceCrc32(new TextEncoder().encode(files[i].content)));
    }
    expect(view.getUint32(offset, true)).toBe(0x02014b50);
    expect(view.getUint32(zip.byteLength - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(zip.byteLength - 12, true)).toBe(files.length);
  });
});
