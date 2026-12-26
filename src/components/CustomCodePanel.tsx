import { useState } from 'react';
import type { CustomComponent, CustomFile, ProjectIr } from '../ir/types';
import {
  CUSTOM_CAPABILITIES,
  buildCustomFile,
  customCapability,
  customContract,
  minimalPermissions,
  validateCustomComponent,
  validateCustomFile,
} from '../custom/custom';
import { Icon } from './Icon';

export function CustomCodePanel({
  ir,
  onAddFile,
  onRemoveFile,
  onAddComponent,
  onRemoveComponent,
}: {
  ir: ProjectIr;
  onAddFile: (file: CustomFile) => void;
  onRemoveFile: (id: string) => void;
  onAddComponent: (component: CustomComponent) => void;
  onRemoveComponent: (id: string) => void;
}) {
  const [name, setName] = useState('CustomCard');
  const [capability, setCapability] = useState('none');
  const [description, setDescription] = useState('کارت سفارشی Compose');
  const [code, setCode] = useState(
    '@Composable\nfun CustomCard(modifier: Modifier = Modifier) {\n    Card(modifier = modifier) {\n        Text("سلام از کد سفارشی")\n    }\n}',
  );
  const [errors, setErrors] = useState<string[]>([]);
  const [compName, setCompName] = useState('کارت سفارشی');
  const [composable, setComposable] = useState('CustomCard');
  const [fileId, setFileId] = useState('');
  const [stateKey, setStateKey] = useState('');
  const [tableId, setTableId] = useState('');
  const [compErrors, setCompErrors] = useState<string[]>([]);

  const files = ir.custom?.files ?? [];
  const components = ir.custom?.components ?? [];
  const contract = customContract(ir);
  const stateNames = [
    ...ir.logic.appState.map((s) => s.name),
    ...ir.pages.flatMap((p) => p.state.map((s) => s.name)),
  ];

  const submitFile = () => {
    const draft = buildCustomFile(name, capability, code, description, files.length);
    const issues = validateCustomFile(draft);
    setErrors(issues);
    if (issues.length) return;
    onAddFile(draft);
    setErrors([]);
  };

  const submitComponent = () => {
    const targetFile = fileId || files[0]?.id || '';
    const comp: CustomComponent = {
      id: `cc_${components.length + 1}`,
      name: compName.trim(),
      fileId: targetFile,
      composable: composable.trim(),
      stateKey: stateKey || null,
      tableId: tableId || null,
    };
    const issues = validateCustomComponent(comp, ir);
    if (issues.length) {
      setCompErrors(issues);
      return;
    }
    onAddComponent(comp);
    setCompErrors([]);
  };

  return (
    <section className="library-group custom-panel" data-testid="custom-panel">
      <h4>کد سفارشی Kotlin/Compose و جزء سفارشی</h4>
      <p className="library-intro">
        هر فرار محدود Kotlin/Compose یک فایل جدا و قابل برگشت است؛ مجوز کمینه اعلام می‌شود، WebView و مفسر
        مجاز نیست و بازتولید کد فایل دست‌نویس تو را پاک نمی‌کند.
      </p>
      <div className="custom-summary" data-testid="custom-summary">
        {contract.files} فایل · {contract.components} جزء · مجوزها: {contract.permissions.length ? contract.permissions.join('، ') : 'بدون مجوز اضافه'}
      </div>

      <div className="custom-form">
        <label className="insp-field">
          <span className="insp-label">نام فایل انگلیسی</span>
          <input className="insp-input" dir="ltr" value={name} onChange={(e) => setName(e.target.value)} data-testid="custom-file-name" />
        </label>
        <label className="insp-field">
          <span className="insp-label">قابلیت و مجوز کمینه</span>
          <select
            className="insp-input insp-select"
            value={capability}
            onChange={(e) => setCapability(e.target.value)}
            data-testid="custom-capability"
          >
            {CUSTOM_CAPABILITIES.map((c) => (
              <option key={c.kind} value={c.kind}>
                {c.label} {c.permissions.length ? `(${c.permissions.length} مجوز)` : '(بدون مجوز)'}
              </option>
            ))}
          </select>
        </label>
        <p className="insp-note">
          {customCapability(capability)?.note} مجوز: {minimalPermissions(capability).join('، ') || 'هیچ'}
        </p>
        <label className="insp-field">
          <span className="insp-label">توضیح انسانی</span>
          <input className="insp-input" value={description} onChange={(e) => setDescription(e.target.value)} data-testid="custom-description" />
        </label>
        <label className="insp-field">
          <span className="insp-label">کد Kotlin/Compose (بدون خط package)</span>
          <textarea
            className="insp-input custom-code-input"
            dir="ltr"
            rows={7}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            data-testid="custom-code"
          />
        </label>
        <div className="key-actions">
          <button type="button" className="mini-btn" onClick={submitFile} data-testid="custom-add-file">
            <Icon name="plus" size={14} />
            افزودن فایل سفارشی
          </button>
        </div>
        {errors.length > 0 && (
          <ul className="custom-errors" data-testid="custom-errors">
            {errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        )}
      </div>

      {files.length > 0 && (
        <ul className="custom-list" data-testid="custom-file-list">
          {files.map((f) => (
            <li key={f.id} className="custom-item">
              <div>
                <strong dir="ltr">{f.fileName}</strong>
                <small>
                  {customCapability(f.capability)?.label ?? f.capability} · {f.permissions.length ? f.permissions.join('، ') : 'بدون مجوز'}
                </small>
                <small>{f.description}</small>
              </div>
              <button type="button" className="mini-btn danger" onClick={() => onRemoveFile(f.id)} data-testid={`custom-remove-${f.id}`}>
                حذف
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="custom-form">
        <h5>جزء سفارشی قابل استفاده‌ی دوباره</h5>
        <label className="insp-field">
          <span className="insp-label">فایل کد</span>
          <select
            className="insp-input insp-select"
            value={fileId || files[0]?.id || ''}
            onChange={(e) => setFileId(e.target.value)}
            data-testid="custom-component-file"
          >
            {files.length === 0 && <option value="">اول یک فایل کد بساز</option>}
            {files.map((f) => (
              <option key={f.id} value={f.id}>
                {f.fileName}
              </option>
            ))}
          </select>
        </label>
        <div className="custom-row">
          <label className="insp-field">
            <span className="insp-label">نام جزء</span>
            <input className="insp-input" value={compName} onChange={(e) => setCompName(e.target.value)} data-testid="custom-component-name" />
          </label>
          <label className="insp-field">
            <span className="insp-label">نام تابع Compose</span>
            <input className="insp-input" dir="ltr" value={composable} onChange={(e) => setComposable(e.target.value)} data-testid="custom-component-composable" />
          </label>
        </div>
        <div className="custom-row">
          <label className="insp-field">
            <span className="insp-label">اتصال به استیت (اختیاری)</span>
            <select className="insp-input insp-select" value={stateKey} onChange={(e) => setStateKey(e.target.value)} data-testid="custom-component-state">
              <option value="">بدون اتصال</option>
              {stateNames.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="insp-field">
            <span className="insp-label">اتصال به جدول (اختیاری)</span>
            <select className="insp-input insp-select" value={tableId} onChange={(e) => setTableId(e.target.value)} data-testid="custom-component-table">
              <option value="">بدون اتصال</option>
              {ir.data.tables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.displayName || t.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="key-actions">
          <button type="button" className="mini-btn" onClick={submitComponent} disabled={files.length === 0} data-testid="custom-add-component">
            <Icon name="plus" size={14} />
            افزودن جزء سفارشی
          </button>
        </div>
        {compErrors.length > 0 && (
          <ul className="custom-errors" data-testid="custom-component-errors">
            {compErrors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        )}
      </div>

      {components.length > 0 && (
        <ul className="custom-list" data-testid="custom-component-list">
          {components.map((c) => (
            <li key={c.id} className="custom-item">
              <div>
                <strong>{c.name}</strong>
                <small dir="ltr">{c.composable}()</small>
                <small>
                  {c.stateKey ? `استیت ${c.stateKey}` : 'بدون استیت'} · {c.tableId ? `جدول ${c.tableId}` : 'بدون جدول'}
                </small>
              </div>
              <button type="button" className="mini-btn danger" onClick={() => onRemoveComponent(c.id)} data-testid={`custom-remove-component-${c.id}`}>
                حذف
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
