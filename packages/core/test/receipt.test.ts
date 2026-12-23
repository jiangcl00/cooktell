import { describe, expect, it } from 'vitest';
import { boxesToLines, convert, looksLikeReceipt, parseItemLine, parseReceipt } from '../src';

const read = (s: string) => parseReceipt(s).map((p) => [p.key ?? p.name, p.qty, p.unit]);

describe('Costco', () => {
  const R = `COSTCO WHOLESALE
RICHMOND, CA #482
150 LAWRENCE STATION RD
MEMBER #303014002001
E 1068083 KS ORG EGGS 24CT 7.99 E
E 3923 ORG BANANAS 1.99 E
0000378216 / 1068083 2.00-
2 @ 8.99
E 10509 STRAWBERRIES 17.98 E
E 87745 BNLS CK BRST 21.34 E
E 1136340 ATL SALMON 28.71 E
512515 PAPER TOWEL 19.99 A
E 30669 GRD BEEF 88/12 23.10
E 9211 YELLOW ONIONS 10 LB 6.49 E
E 782796 ORG WHL MLK 11.99 E
E 455123 FZN SHRIMP 2 LB 15.99 E
RRR>Y 1.50
E 512599 AVOCADOS 6.99 E
E 18600 BROCCOLI FLRT 5.49 E
E 77001 SOURDOUGH 6.99 E
E 512599 AVOCADOS 6.99-E
SUBTOTAL 150.00
TAX 1.80
**** TOTAL 151.80
VISA 151.80`;
  it('reads item numbers, amounts above the item, coupons and returns', () => {
    expect(looksLikeReceipt(R)).toBe(true);
    expect(read(R)).toEqual([
      ['egg', 24, 'pcs'], ['banana', 1, 'pcs'], ['strawberry', 2, 'box'], ['chicken_breast', 1, 'pack'], ['salmon', 1, 'pack'],
      ['Paper towel', 1, null], ['beef', 1, 'pack'], ['onion', 10, 'lb'], ['milk', 1, expect.any(String)], ['shrimp', 2, 'lb'], ['broccoli', 1, 'head'], ['bread', 1, expect.stringMatching(/bag|pack/)],
    ]);
    expect(parseReceipt(R).find((p) => p.key === 'shrimp')!.location).toBe('freezer');
  });
  it('knows the amount when the @ was read as a zero', () => {
    expect(read('COSTCO WHOLESALE\n2 0 8.99\nE 10509 STRAWBERRIES 17.98 E\nE 3923 BANANAS 1.99 E')).toEqual([['strawberry', 2, 'box'], ['banana', 1, 'pcs']]);
  });
  it('reads a blurred photo (as recognized)', () => {
    const photo = 'COSTCO WHOLESALE\nICHMOND，CA#482\nMEMBER 4303014002001\n2日8.99\n10509 GROWER BUNCH 17.987\n10509 GROWER BUNCH 8.99T\n10509 GROWER BUNCH 8.99 T\n8.99 T\n10509 GROWER BUNCH\n65336 ROSE BOUQUET 12.991\n65336 ROSE BOUQUET 12.99\n8.25% TAX RATE 9.15\n120.04';
    expect(read(photo)).toEqual([['Grower bunch', 5, null], ['Rose bouquet', 2, null]]);
  });
});

describe('Walmart', () => {
  it('reads codes behind the name, weights below it and voided entries (as recognized from a photo)', () => {
    const photo = `Thank you! ID #:7QDDMH15V8C
WM Supercenter
816-632-9900 Mgr. ASHELY
2000 N WALNUT ST
CAMERON MO 64429
ST# 00109 0P# 009047 TE# 47 TR# 07721
SR CRM 0NION 851562007050 F 2.83Y
** VOIDED ENTRY **
QTIPS 300 CT 305210179000
BANANAS 000000040110KF
2.21 1b. 1ib./0.46 1.02 R
CASHEW R/S 078742362690 F 4.96 R
GV BANANA CH 078742363170 F 4.98 R
FLAVORED TEA 007231000189 F 2.67 Y
FLAVORED TEA 007231000189 F 2.67 Y
ORG ČÁRROTS068113109120 F 2:84R
BULK ORANGES 000000003107KF
11 AT1 FOR 0.68 7.48 R
PEACHES 000000004044KF
WAS 1.78/1b YOU SAVED 0.80
4.431b@11b /0.98 4.34 Y
HUSHROOMS 003710267602
ORANGE JUICE 007874211700 F 2.14 Y
BNLS CK BRST 026163800903 F 9.03 Y
SUBTOTAL 29.47
VISA TEND 31.53`;
    expect(read(photo)).toEqual([
      ['Sr cream onion', 1, null], ['banana', 2.21, 'lb'], ['Cashew r/s', 1, null], ['Banana ch', 1, null], ['Flavored tea', 2, null],
      ['carrot', 1, 'pcs'], ['orange', 11, 'pcs'], ['peach', 4.43, 'lb'], ['shiitake', 1, 'pcs'], ['Orange juice', 1, null], ['chicken_breast', 1, 'pack'],
    ]);
  });
});

it('puts pieces of a tilted photo back into lines', () => {
  const box = (text: string, x: number, y: number, w: number) => {
    const s = 0.12; // about 7 degrees
    return { text, poly: [[x, y + x * s], [x + w, y + (x + w) * s], [x + w - 2, y + (x + w) * s + 20], [x - 2, y + x * s + 20]] as Array<[number, number]> };
  };
  expect(boxesToLines([box('1.99', 400, 0, 40), box('2.99', 400, 30, 40), box('MILK', 10, 30, 80), box('E 3923', 5, 0, 60), box('BANANAS', 90, 0, 90)])).toEqual(['E 3923 BANANAS 1.99', 'MILK 2.99']);
});

it('knows pounds and ounces', () => {
  expect(parseItemLine('牛肉 2磅')).toMatchObject({ key: 'beef', qty: 2, unit: 'lb' });
  expect(parseItemLine('1.5 lb pork')).toMatchObject({ key: 'pork', qty: 1.5, unit: 'lb' });
  expect(convert(1, 'lb', 'oz')).toBeCloseTo(16, 1);
  expect(convert(2, 'lb', 'g')).toBeCloseTo(907, 0);
});
