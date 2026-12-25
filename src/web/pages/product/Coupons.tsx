import { DAY, showDay } from '../../../shared/days';
import type { Product } from '../../../shared/types';
import { chime } from '../../lib/joy';
import { toast } from '../../ui/toast';
import { ShopLogo } from '../../ui/ShopLogo';

export function Coupons({ item }: { item: Product }) {
  return (
    <section className="s slim soft">
      <div className="wrap">
        <h2 className="mid signed">
          <ShopLogo of={item.shopName} px={44} />
          Codes for {item.shopName}
        </h2>
        <p className="lead">Shared by other shoppers. We can't promise they work on this product.</p>
        <ul className="coupons">
          {item.coupons.map((coupon) => (
            <li key={coupon.code}>
              <button
                type="button"
                onClick={() =>
                  void navigator.clipboard.writeText(coupon.code).then(
                    () => {
                      toast(`${coupon.code} copied`);
                      chime('tap');
                    },
                    () => toast(coupon.code),
                  )
                }
              >
                <b className="num">{coupon.code}</b>
                <span>Copy</span>
              </button>
              <p>
                {coupon.title}
                {coupon.ends && coupon.ends - Date.now() < 60 * DAY
                  ? `. Until ${showDay(Math.floor(coupon.ends / DAY))}`
                  : ''}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
