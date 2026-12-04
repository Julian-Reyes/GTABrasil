// Bits the HUD and the phone share: the rush flame, cargo names, clock and distance text.

/** The rush orders' flame. */
export function Flame({ size = 14 }) {
  return <svg className="flame" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 1.5c.6 4-3.2 5.6-4.9 9-1.9 3.8-.4 9.7 4.9 11.9 5.4-1 8.2-5.6 7-10.7-.6-2.6-2.2-4.1-3.2-5.6-.2 2.2-1 3.4-2.2 4-.3-3.6-.5-6.2-1.6-8.6z" fill="#ff7a1a" />
    <path d="M12.2 10.5c-.9 2.3-3.4 3.6-3 6.9.3 2.3 1.6 3.9 3 4.5 2.3-.5 3.8-2.6 3.4-5-.3-1.6-1.3-2.4-2-3.4-.3 1.1-.7 1.6-1.3 1.9-.1-1.7.3-3.3-.1-4.9z" fill="#ffd23a" />
  </svg>
}

export const CARGO_LABEL = { fragile: 'Marmita', drinks: 'Bebidas', pizza: 'Pizza', frozen: 'Açaí', parcel: 'Remédios', groceries: 'Compras' }
export const clockText = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
export const distanceText = (metres) => metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`
export const percent = (factor) => factor === 1 ? 'standard pay' : `pay ${factor > 1 ? '+' : '−'}${Math.round(Math.abs(factor - 1) * 100)}%`
