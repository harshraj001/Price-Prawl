import { rupees, showDay } from '../../../shared/days';
import type { Product, Verdict } from '../../../shared/types';
import { compare, daysInWords, ENOUGH_DAYS } from '../../../shared/verdict';

/** Below this share of days, a lower price is so rare that waiting for it may take months. */
const RARE = 0.04;

/** The sentence below the answer: what it's based on, in plain words. */
export function Why({ item, verdict, name }: { item: Product; verdict: Verdict; name: string }) {
  const { best, days, low, usual, cheaper } = verdict;
  if (verdict.answer === 'unsure')
    return verdict.old && verdict.seen ? (
      <>
        Nobody has recorded its price since {showDay(verdict.seen, true)}, so {name} can't judge today's.
      </>
    ) : item.source === 'shop' ? (
      <>
        {item.shopName} doesn't publish old prices.{' '}
        {days > 1
          ? `${name} has ${days} days of them so far and needs ${ENOUGH_DAYS} to judge. Track it, and none are missed.`
          : `${name} starts keeping them today, so track it and the answer gets better every day.`}
      </>
    ) : (
      <>
        {days === 0
          ? 'Nobody recorded a price in the last six months.'
          : `There ${days === 1 ? 'is only 1 day' : `are only ${days} days`} of prices in the last six months.`}{' '}
        {name} won't guess from that.
      </>
    );
  if (verdict.answer === 'else')
    return (
      <>
        {best!.shop} sells it new for <b>{rupees(best!.price)}</b>. That's {rupees(item.price - best!.price)} less than{' '}
        {item.shopName}.
      </>
    );
  if (verdict.answer === 'buy')
    return compare(usual!, item.price) === 'more' ? (
      <>
        This is{' '}
        {item.price <= low! ? 'the lowest price' : `within ${rupees(item.price - low! + 1)} of the lowest price`} in six
        months. It usually sells for <b>{rupees(usual!)}</b>.
      </>
    ) : (
      <>
        {item.price <= low!
          ? "It hasn't been cheaper in six months."
          : `It's within ${rupees(item.price - low! + 1)} of the lowest price in six months.`}{' '}
        The price hardly moves, so there's little to wait for.
      </>
    );
  if (!item.inStock)
    return (
      <>
        It's sold out at {item.shopName} right now.{' '}
        {cheaper > 0 && (
          <>
            It has been as low as <b>{rupees(low!)}</b> in the last six months.
          </>
        )}
      </>
    );
  const all = daysInWords(days, verdict.gaps);
  if (cheaper <= days * RARE)
    return (
      <>
        It was cheaper than this on only {cheaper} of {all}, {cheaper === 1 ? 'at' : 'as low as'} <b>{rupees(low!)}</b>.
        That could be a long wait.
      </>
    );
  return (
    <>
      It was cheaper than this on {cheaper} of {all}, and went as low as <b>{rupees(low!)}</b>.
    </>
  );
}
