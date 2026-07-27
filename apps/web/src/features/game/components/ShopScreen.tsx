import { SHOP_CATALOG, type ShopItemId, type ShopWishBias } from '@dungeon-fog/shared';

interface Props {
  open: boolean;
  gold: number;
  loading: boolean;
  onClose: () => void;
  onBuy: (itemId: ShopItemId, wishBias?: ShopWishBias) => void;
}

export function ShopScreen({ open, gold, loading, onClose, onBuy }: Props) {
  if (!open) return null;

  const byCat = SHOP_CATALOG.reduce<Record<string, typeof SHOP_CATALOG[number][]>>(
    (acc, item) => {
      (acc[item.cat] ||= []).push(item);
      return acc;
    },
    {},
  );

  return (
    <div className="shop-screen is-open" role="dialog" aria-label="Boutique">
      <div className="shop-panel">
        <div className="shop-head">
          <div>
            <h2>Boutique du donjon</h2>
            <p>
              Or disponible : <strong>{gold}</strong>◇
            </p>
          </div>
          <button type="button" className="btn-action btn-ghost" onClick={onClose} disabled={loading}>
            Fermer
          </button>
        </div>

        <div className="shop-list">
          {Object.entries(byCat).map(([cat, items]) => (
            <div key={cat} className="shop-cat">
              <h3>{cat}</h3>
              <div className="shop-grid">
                {items.map((item) => {
                  const afford = gold >= item.cost;
                  if (item.id === 'wish') {
                    return (
                      <article key={item.id} className="shop-card">
                        <div className="shop-card-top">
                          <span className="shop-emoji">{item.emoji}</span>
                          <div>
                            <h4>{item.name}</h4>
                            <p>{item.desc}</p>
                          </div>
                        </div>
                        <div className="shop-wish-actions">
                          <button
                            type="button"
                            className={`shop-buy btn-action ${afford ? 'btn-loot' : 'btn-ghost'}`}
                            disabled={!afford || loading}
                            onClick={() => onBuy('wish', 'TREASURE')}
                          >
                            {afford ? `Trésor · ${item.cost}◇` : `Il faut ${item.cost}◇`}
                          </button>
                          <button
                            type="button"
                            className={`shop-buy btn-action ${afford ? 'btn-continue' : 'btn-ghost'}`}
                            disabled={!afford || loading}
                            onClick={() => onBuy('wish', 'HEAL')}
                          >
                            {afford ? `Soin · ${item.cost}◇` : `Il faut ${item.cost}◇`}
                          </button>
                        </div>
                      </article>
                    );
                  }

                  return (
                    <article key={item.id} className="shop-card">
                      <div className="shop-card-top">
                        <span className="shop-emoji">{item.emoji}</span>
                        <div>
                          <h4>{item.name}</h4>
                          <p>{item.desc}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`shop-buy btn-action ${afford ? 'btn-loot' : 'btn-ghost'}`}
                        disabled={!afford || loading}
                        onClick={() => onBuy(item.id)}
                      >
                        {afford ? `Acheter · ${item.cost}◇` : `Il faut ${item.cost}◇`}
                      </button>
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
