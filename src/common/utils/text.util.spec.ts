import { applyPercent, percentOff, toPaise, toRupees } from './money.util';
import { escapeHtml, isIndianMobile, maskEmail, maskPhone, normalizePhone, slugify } from './text.util';

describe('text utils', () => {
  it('normalizes Indian phone numbers', () => {
    expect(normalizePhone('+91 98765-43210')).toBe('9876543210');
    expect(isIndianMobile('+91 98765 43210')).toBe(true);
    expect(isIndianMobile('12345')).toBe(false);
  });

  it('masks contact details', () => {
    expect(maskPhone('9876543210')).toBe('******3210');
    expect(maskEmail('priya@example.com')).toBe('pr***@example.com');
  });

  it('slugifies names', () => {
    expect(slugify('Rose Petal & Gold Leaf Coasters!')).toBe('rose-petal-gold-leaf-coasters');
  });

  it('escapes HTML', () => {
    expect(escapeHtml('<b onclick="x">Hi</b>')).toBe('&lt;b onclick=&quot;x&quot;&gt;Hi&lt;/b&gt;');
  });
});

describe('money utils', () => {
  it('converts between rupees and paise without float drift', () => {
    expect(toPaise(799.99)).toBe(79_999);
    expect(toRupees(79_999)).toBe(799.99);
  });

  it('applies and derives percentages', () => {
    expect(applyPercent(79_900, 25)).toBe(59_925);
    expect(percentOff(79_900, 59_900)).toBe(25);
    expect(percentOff(79_900, 79_900)).toBe(0);
  });
});
