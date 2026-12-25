import { rupees, showDay } from '../../../shared/days';
import type { Product, Verdict } from '../../../shared/types';
import { compare, daysInWords, ENOUGH_DAYS, RARE, span } from '../../../shared/verdict';

/** Between its lowest and its highest, a price that hardly moves differs by this much at most. */
const STEADY = 1.05;

/** The sentence below the answer: what it's based on, in plain words. */
export function Why({
  item,
  verdict,
  doubted,
  name,
}: {
  item: Product;
  verdict: Verdict;
  doubted: boolean;
  name: string;
}) {
  const { best, days, low, high, usual, cheaper } = verdict;
  if (doubted)
    return (
      <>
        This price just fell by more than 60%. That's more often a mistake than a sale, so {name} wants to see it twice.
        Look again in about 15 minutes.
      </>
    );
  if (verdict.answer === 'unsure')
    return verdict.old && verdict.seen ? (
      <>
        Nobody has recorded its price since {showDay(verdict.seen, true)}, so {name} can't judge today's.
      </>
    ) : item.source === 'shop' ? (
      <>
        {item.shopName} doesn't publish old prices.{' '}
        {days > 1
          ? `${name} has ${days} days of them so far and needs ${ENOUGH_DAYS} to judge. Watch it, and none are missed.`
          : `${name} starts keeping them today, so watch it and the answer gets better every day.`}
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
  const all = daysInWords(days, verdict.gaps),
    rarely = (
      <>
        only {cheaper} of {all}, {cheaper === 1 ? 'at' : 'as low as'} <b>{rupees(low!)}</b>
      </>
    );
  if (verdict.answer === 'buy') {
    if (cheaper)
      return (
        <>
          It usually sells for <b>{rupees(usual!)}</b>, so this is {rupees(usual! - item.price)} less. It was cheaper on{' '}
          {rarely}. Waiting for that could take months.
        </>
      );
    const lowest =
      item.price <= low!
        ? `This is the lowest price in ${span(days)}.`
        : `This is only ${rupees(item.price - low!)} more than the lowest price in ${span(days)}.`;
    return compare(usual!, item.price) === 'more' ? (
      <>
        {lowest} It usually sells for <b>{rupees(usual!)}</b>.
      </>
    ) : high! <= low! * STEADY ? (
      <>{lowest} The price hardly moves, so there's little to wait for.</>
    ) : (
      <>
        {lowest} It's also about the usual price, though it has been as high as <b>{rupees(high!)}</b>.
      </>
    );
  }
  if (!item.inStock)
    return (
      <>
        It's sold out at {item.shopName} right now.{' '}
        {cheaper > 0 && (
          <>
            It has been as low as <b>{rupees(low!)}</b> in the last {span(days)}.
          </>
        )}
      </>
    );
  if (cheaper <= days * RARE)
    return <>This is about its usual price. It was cheaper on {rarely}, so that could be a long wait.</>;
  return (
    <>
      It was cheaper than this on {cheaper} of {all}, and went as low as <b>{rupees(low!)}</b>.
    </>
  );
}
