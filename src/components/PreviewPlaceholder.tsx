import { fa } from '../i18n/fa';
import { Icon } from './Icon';

export function PreviewPlaceholder() {
  return (
    <div className="pv-app" dir="rtl" data-testid="preview-placeholder">
      <div className="pv-topline">
        <span className="pv-shop-avatar" aria-hidden="true">
          <Icon name="shop" size={16} />
        </span>
        <span className="pv-shop-name">{fa.project.name}</span>
      </div>

      <div className="pv-hero">
        <span className="pv-eyebrow">{fa.preview.eyebrow}</span>
        <h2>{fa.preview.title}</h2>
        <p>{fa.preview.subtitle}</p>
        <button type="button" className="pv-cta">
          {fa.preview.cta}
          <Icon name="arrowBack" size={15} />
        </button>
        <span className="pv-hero-orb orb-a" aria-hidden="true" />
        <span className="pv-hero-orb orb-b" aria-hidden="true" />
      </div>

      <div className="pv-section-head">
        <strong>{fa.preview.popular}</strong>
        <span>{fa.preview.seeAll}</span>
      </div>
      <div className="pv-products">
        <article className="pv-product">
          <div className="pv-product-img">
            <img src="/products/tea.png" alt={fa.preview.tea} />
          </div>
          <strong>{fa.preview.tea}</strong>
          <span className="pv-price">{fa.preview.teaPrice}</span>
        </article>
        <article className="pv-product">
          <div className="pv-product-img">
            <img src="/products/honey.png" alt={fa.preview.honey} />
          </div>
          <strong>{fa.preview.honey}</strong>
          <span className="pv-price">{fa.preview.honeyPrice}</span>
        </article>
      </div>

      <div className="pv-perk">
        <span className="pv-perk-icon" aria-hidden="true">
          <Icon name="sparkles" size={14} />
        </span>
        {fa.preview.perk}
      </div>

      <nav className="pv-bottom-nav" aria-label="ناوبری برنامه">
        <span className="pv-nav-item active">
          <Icon name="home" size={18} />
          {fa.preview.navHome}
        </span>
        <span className="pv-nav-item">
          <Icon name="shop" size={18} />
          {fa.preview.navProducts}
        </span>
        <span className="pv-nav-item pv-cart-item">
          <span className="pv-badge">{fa.preview.cartBadge}</span>
          <Icon name="cart" size={18} />
          {fa.preview.navCart}
        </span>
      </nav>
    </div>
  );
}
