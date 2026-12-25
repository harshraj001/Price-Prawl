import { describe, expect, it } from 'vitest';
import { sized } from '../../src/shared/pictures';

describe('asking a shop for a smaller picture', () => {
  it.each([
    ['https://m.media-amazon.com/images/I/61hREAztxbL._SX522_.jpg', '/images/I/61hREAztxbL._SL400_.jpg'],
    ['https://m.media-amazon.com/images/I/61hREAztxbL.jpg', '/images/I/61hREAztxbL._SL400_.jpg'],
    [
      'https://m.media-amazon.com/images/I/71l-K+gE%2BL._AC_AIweblab13,T4_SF1358,1390_PQ60_.jpg?aicid=detailPage',
      '/images/I/71l-K+gE%2BL._SL400_.jpg',
    ],
    ['https://images-eu.ssl-images-amazon.com/images/I/81z._AC_UL2.5_.jpg', '/images/I/81z._SL400_.jpg'],
    ['https://rukminim2.flixcart.com/image/800/1070/xif0q/a/b.jpeg?q=90', '/image/400/400/xif0q/a/b.jpeg?q=90'],
    ['https://assets.myntassets.com/h_720,q_90,w_540/v1/a/b.jpg', '/h_533,q_80,w_400/v1/a/b.jpg'],
    ['https://cdn1.jiomartjcp.com/v2/x/t.resize(w:1540)/y/a.jpg', '/v2/x/t.resize(w:400)/y/a.jpg'],
    [
      'https://www.titan.co.in/on/demandware.static/-/Sites-titan-master-catalog/default/dwa0/images/1.jpg',
      '/dw/image/v2/BKDD_PRD/on/demandware.static/-/Sites-titan-master-catalog/default/dwa0/images/1.jpg?sw=400&sh=400',
    ],
    ['https://cdn.shopify.com/s/files/1/2/a.jpg?v=17', '/s/files/1/2/a.jpg?v=17&width=400'],
  ])('%s', (url, end) => {
    expect(sized(url, 400)).toBe(new URL(url).origin + end);
  });
  it('leaves the rest alone', () => {
    for (const url of [
      'https://img.tatacliq.com/a_437Wx649H.jpeg',
      'https://m.media-amazon.com/captcha/x.jpg',
      '',
      'x',
    ])
      expect(sized(url, 400)).toBe(url);
  });
});
