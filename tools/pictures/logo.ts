import { LOGO } from '../../src/web/ui/Logo';

/** The logo as an icon: `tile` rounds the corners, `room` is the space around the cat, and `small` leaves out what a tiny icon can't show. */
export function logo({ tile = 17, room = 0, small = false, plain = false } = {}): string {
  const cat = `<path fill-rule="evenodd" d="${LOGO.cat}${small ? LOGO.nose : ''}"/>`,
    more = `<path d="${LOGO.pupils}"/><path fill="${LOGO.coral}" d="${LOGO.nose}"/>`,
    size = (64 - room * 2) / 64;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${
    plain ? '' : `<rect width="64" height="64" rx="${tile}" fill="${LOGO.marigold}"/>`
  }<g fill="${plain ? '#fff' : LOGO.ink}" transform="translate(${room} ${room}) scale(${size})">${cat}${small || plain ? '' : more}</g></svg>`;
}
