// A planner's or venue's brand on guest and supplier pages
export type Brand = { name: string; word: string; color: string | null; logo_url: string | null; white_label: boolean };

// text on the brand colour: ink on light colours, white on dark ones (WCAG relative luminance)
export function onColor(hex: string) {
  const n = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (!n) return '#000';
  const [r, g, b] = [0, 2, 4].map(i => { const c = parseInt(n.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000' : '#fff';
}
export const brandStyle = (b?: Brand | null) => b?.color ? { background: b.color, borderColor: b.color, color: onColor(b.color) } : undefined;

export function BrandBar({ brand }: { brand: Brand }) {
  return <div className="brand-bar" style={brandStyle(brand)}>
    {brand.logo_url && <img src={brand.logo_url} alt="" /* the name is right beside it */ />}
    <span>{brand.word} <b>{brand.name}</b></span>
  </div>;
}
export const MadeWith = () => <a className="note" href="/" lang="en" style={{ justifySelf: 'center', textAlign: 'center' }}>Made with Toast Roll</a>;
