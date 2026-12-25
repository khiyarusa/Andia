import { fa } from '../i18n/fa';
import { Icon } from './Icon';

export type DeviceSize = 'small' | 'medium' | 'large';

export function StageToolbar({
  device,
  onDevice,
  landscape,
  onRotate,
  previewTheme,
  onPreviewTheme,
  largeFont,
  onLargeFont,
  safeArea,
  onSafeArea,
}: {
  device: DeviceSize;
  onDevice: (d: DeviceSize) => void;
  landscape: boolean;
  onRotate: () => void;
  previewTheme: 'light' | 'dark';
  onPreviewTheme: () => void;
  largeFont: boolean;
  onLargeFont: () => void;
  safeArea: boolean;
  onSafeArea: () => void;
}) {
  const devices: { id: DeviceSize; icon: 'small' | 'medium' | 'large'; label: string }[] = [
    { id: 'small', icon: 'small', label: fa.toolbar.small },
    { id: 'medium', icon: 'medium', label: fa.toolbar.medium },
    { id: 'large', icon: 'large', label: fa.toolbar.large },
  ];

  return (
    <div className="stage-toolbar glass" role="toolbar" aria-label="کنترل‌های پیش‌نمایش">
      <div className="tool-group" role="group" aria-label={fa.toolbar.device}>
        {devices.map((d) => (
          <button
            key={d.id}
            type="button"
            className={device === d.id ? 'tool-btn active' : 'tool-btn'}
            aria-pressed={device === d.id}
            title={d.label}
            aria-label={d.label}
            onClick={() => onDevice(d.id)}
            data-testid={`device-${d.id}`}
          >
            <Icon name={d.icon} size={17} />
          </button>
        ))}
      </div>
      <span className="tool-sep" aria-hidden="true" />
      <div className="tool-group">
        <button
          type="button"
          className={landscape ? 'tool-btn active' : 'tool-btn'}
          aria-pressed={landscape}
          title={fa.toolbar.rotate}
          aria-label={fa.toolbar.rotate}
          onClick={onRotate}
          data-testid="rotate"
        >
          <Icon name="rotate" size={17} />
        </button>
        <button
          type="button"
          className="tool-btn"
          title={fa.toolbar.theme}
          aria-label={fa.toolbar.theme}
          onClick={onPreviewTheme}
          data-testid="preview-theme"
        >
          <Icon name={previewTheme === 'light' ? 'moon' : 'sun'} size={17} />
        </button>
        <button
          type="button"
          className={largeFont ? 'tool-btn active' : 'tool-btn'}
          aria-pressed={largeFont}
          title={fa.toolbar.font}
          aria-label={fa.toolbar.font}
          onClick={onLargeFont}
          data-testid="large-font"
        >
          <Icon name="textSize" size={17} />
        </button>
        <button
          type="button"
          className={safeArea ? 'tool-btn active' : 'tool-btn'}
          aria-pressed={safeArea}
          title={fa.toolbar.safeArea}
          aria-label={fa.toolbar.safeArea}
          onClick={onSafeArea}
          data-testid="safe-area"
        >
          <Icon name="safeArea" size={17} />
        </button>
      </div>
    </div>
  );
}
