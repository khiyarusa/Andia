import type { CSSProperties, ReactNode } from 'react';
import { fa } from '../i18n/fa';

export type DeviceSize = 'small' | 'medium' | 'large';

const screenSizes: Record<DeviceSize, { width: number; height: number }> = {
  small: { width: 310, height: 650 },
  medium: { width: 346, height: 708 },
  large: { width: 378, height: 772 },
};

export function PhoneFrame({
  device,
  landscape,
  largeFont,
  safeArea,
  previewTheme,
  children,
}: {
  device: DeviceSize;
  landscape: boolean;
  largeFont: boolean;
  safeArea: boolean;
  previewTheme: 'light' | 'dark';
  children: ReactNode;
}) {
  const size = screenSizes[device];
  const width = landscape ? size.height : size.width;
  const height = landscape ? size.width : size.height;
  const style = {
    '--screen-w': `${width}px`,
    '--screen-h': `${height}px`,
  } as CSSProperties;

  return (
    <section
      className="phone-frame"
      style={style}
      aria-label={fa.a11y.phonePreview}
      data-testid="phone-frame"
      data-device={device}
      data-orientation={landscape ? 'landscape' : 'portrait'}
      data-preview-theme={previewTheme}
      data-large-font={largeFont ? 'true' : 'false'}
    >
      <div className="phone-screen">
        <div className="phone-statusbar" aria-hidden="true">
          <span>{fa.preview.statusTime}</span>
          <span className="status-icons">
            <i className="sig" />
            <i className="wifi" />
            <i className="batt" />
          </span>
        </div>
        <div className="phone-notch" aria-hidden="true" />
        {safeArea && (
          <div className="safe-area-overlay" aria-hidden="true">
            <span className="safe-top" />
            <span className="safe-bottom" />
          </div>
        )}
        <div className="phone-content">{children}</div>
      </div>
    </section>
  );
}
