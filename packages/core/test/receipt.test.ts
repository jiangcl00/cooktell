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
      ['beef', 1, 'pack'], ['onion', 10, 'lb'], ['milk', 1, expect.any(String)], ['shrimp', 2, 'lb'], ['broccoli', 1, 'head'], ['bread', 1, expect.stringMatching(/bag|pack/)],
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

describe('photos of curled receipts (as recognized)', () => {
  it('Costco: prices on the wrong line, slashes read as ones, a stray column of Es', () => {
    const photo = `SELF-CHECKOUT
82 Member 100000000000
18141 TUNA ROLL
EEE 2007898 LEMON CAKE 14.13
1751817 SOURDOUGH 18.89
0000388222 11751817 5.00-
1462714 KS ORE A2 PR 19.39
9.89
EEEEE 山 0000388300 11906134 3.00-
637598 KS CAGE FREE 3.29
637598 KS CAGE FREE 3.29
1906134 LAMB ROLLS 13.99
E 1906134 4 LAMB ROLLS 13.99
1906134 LAMB ROLLS
4.00-A
EEE 0000388300 11906184 3.00-
0000388300 /1906134 13.99
2675229 TIDE PODS 3.00-
0000387502 1 26752 C 19.99 A
11153 ST LOUI: RIB 34.19
SUBTOTAL 159.52`;
    expect(read(photo)).toEqual([
      ['Tuna roll', 1, null], ['Lemon cake', 1, null], ['bread', 1, 'bag'], ['milk', 1, 'bottle'], ['egg', 24, 'pcs'], ['lamb_rolls', 3, 'box'], ['pork_ribs', 1, 'pack'],
    ]);
  });
  it('puts back lost gaps between words, and a zero read as the letter O', () => {
    expect(read('COSTCO WHOLESALE\nE 1136340 ATLSALMON 28.71 E\nE 782796 ORG WHLMLK 11.99 E\nE 9211 YELLOW ONION 1OLB 6.49 E\nE 123456 CHEESECAKE 9.99 E')).toEqual([
      ['salmon', 1, 'pack'], ['milk', 1, 'bottle'], ['onion', 10, 'lb'], ['Cheesecake', 1, null],
    ]);
  });
  it('knows A2 milk whatever became of ORG', () => {
    expect(read('COSTCO WHOLESALE\n1462714 KS OR A2 PR 14.39\n1462714 KS ORG A2 PR 14.39')).toEqual([['milk', 2, 'bottle']]);
  });
  it('T&T: headings, sale marks, bottle deposits, a price above its name', () => {
    const photo = `1 MAIN ST SAN JOSE CA 95100
San Jose Store
GROCERY FP$2.69
CHEF CHILI SAUCE P$5.49
FP $4.99
BEAUTY MARINADE SPICY
(SALE) ROSE BLACK TEA FP $1.18
Battle depasit $0.05
$0.05
Bottle deposit
(SAILL) ROSE BLACK TEA FP $1.79
F00D
ROASTED LAMB RIBS
0.90 1b @ $16.99/1b P$15.29 T
MEAT
CHICKEN HEART
1.17 1b@ $2.48/1b FP $2.91
TRUNATURAL CUT PORKFEET BONEIN FP $8.88
PRODUCE
PEELED GARLIC FP $4.99
(SALE) SHANGHAI BOK CHOY SPROUT
1.13 1b@$2.28/1b
RED CHILI FP $2.58
FP $3.99
KING OYSTER HUSHROOM FP $3.99
SUB TOTAL $76.10`;
    expect(read(photo)).toEqual([
      ['Chef chili sauce', 1, null], ['Beauty marinade spicy', 1, null], ['Rose black tea', 2, null], ['Roasted lamb ribs', 0.9, 'lb'], ['chicken_heart', 1.17, 'lb'],
      ['pork_trotter', 1, 'pack'], ['garlic', 1, 'pack'], ['bok_choy', 1.13, 'lb'], ['chili', 1, 'pack'], ['king_oyster', 1, 'pack'],
    ]);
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
      ['carrot', 1, 'pcs'], ['orange', 11, 'pcs'], ['peach', 4.43, 'lb'], ['shiitake', 1, 'pack'], ['Orange juice', 1, null], ['chicken_breast', 1, 'pack'],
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
