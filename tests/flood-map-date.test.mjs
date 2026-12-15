import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReportDate, reportNumber, mapDateLabel, mapDateLong, mapAgeYears, mapAgeNote, shortDate } from '../src/analysis/floodMapDate.js';
import { floodSourceDetail } from '../src/ui/display.js';

const MH = { report: 'MH-90-05', raw: '1990-09-01', year: 1990, month: 9, ha: 56.39 };
const TODAY = new Date(2026, 11, 14); // 14 Dec 2026

test('Date_rapport parsing: real dates only, nothing inferred', () => {
  assert.deepEqual(parseReportDate('1990-09-01'), { year: 1990, month: 9 });
  assert.deepEqual(parseReportDate('2006'), { year: 2006, month: null });
  for (const v of ['so', '<Null>', '', null, undefined, '06/2004', '1890-01-01']) assert.equal(parseReportDate(v), null, String(v));
});

test('per-lot label: year + report, or "Map date unknown"', () => {
  assert.equal(mapDateLabel([MH]), 'Flood map dated 1990 (report MH-90-05)');
  assert.equal(mapDateLabel([MH, { ...MH, raw: '1990-09-01' }]), 'Flood map dated 1990 (report MH-90-05)');
  assert.equal(
    mapDateLabel([MH, { report: 'PDCC 16-018', raw: '2005-01-01', year: 2005, month: 1 }]),
    'Flood maps dated 1990–2005 (reports MH-90-05, PDCC 16-018)'
  );
  assert.equal(mapDateLabel([{ report: 'so', raw: 'so', year: null, month: null }]), 'Map date unknown');
  assert.equal(mapDateLabel([]), 'Map date unknown');
  assert.equal(mapDateLabel(undefined), 'Map date unknown');
  assert.equal(mapDateLabel([MH, { report: null, raw: '<Null>', year: null }]), 'Flood map dated 1990 (report MH-90-05); some map dates unknown');
});

test('report screen keeps the month', () => {
  assert.equal(mapDateLong([MH]), 'September 1990 (report MH-90-05)');
  assert.equal(mapDateLong([{ report: 'X', year: 2006, month: null }]), '2006 (report X)');
  assert.equal(mapDateLong([]), 'Map date unknown');
});

test('map age from the current date, flagged when over 20 years', () => {
  assert.equal(mapAgeYears([MH], TODAY), 36);
  assert.equal(mapAgeYears([MH], new Date(2026, 7, 31)), 35); // before September: not yet 36
  assert.equal(
    mapAgeNote([MH], TODAY),
    'Flood map is 36 years old. New-generation maps are being published gradually and may change this result.'
  );
  // the newest overlapping map decides
  assert.equal(mapAgeYears([MH, { report: 'B', year: 2012, month: 5 }], TODAY), 14);
  assert.equal(mapAgeNote([MH, { report: 'B', year: 2012, month: 5 }], TODAY), null);
  assert.equal(mapAgeNote([{ report: 'C', year: 2006, month: 12 }], TODAY), null); // exactly 20: not "more than"
  assert.equal(mapAgeNote([{ report: 'C', year: 2006, month: 11 }], TODAY), null); // 20 years 1 month: 20 whole years
  assert.match(mapAgeNote([{ report: 'C', year: 2005, month: 12 }], TODAY), /21 years old/);
  assert.equal(mapAgeNote([{ report: 'so', year: null }], TODAY), null); // unknown date: no age claim
});

test('file date and source detail (tooltip / report)', () => {
  assert.equal(shortDate('2022-07-28'), '28 Jul 2022');
  assert.equal(shortDate(null), null);
  assert.equal(floodSourceDetail({ sourceAccess: 'local copy', sourceFileDate: '2022-07-28' }), 'Local copy of the BDZI database, file dated 28 Jul 2022');
  assert.equal(floodSourceDetail({ sourceAccess: 'live service' }), 'Live ministry map service');
  assert.equal(floodSourceDetail({ sourceAccess: null }), null);
});

test('placeholder report numbers are dropped, not shown', () => {
  for (const v of ['<Null>', 'null', 'so', 'SO', '', '  ', null, undefined]) assert.equal(reportNumber(v), null, String(v));
  assert.equal(reportNumber(' MH-90-05 '), 'MH-90-05');
  // Châteauguay, lot 5 266 086: two LAPP studies without a report number
  assert.equal(
    mapDateLabel([{ report: null, raw: '2014-02-01', year: 2014, month: 2 }, { report: null, raw: '2016-04-01', year: 2016, month: 4 }]),
    'Flood maps dated 2014–2016'
  );
});
