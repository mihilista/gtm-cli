import { describe, it, expect } from 'vitest';
import { auditContainer, metaEventsOf, summarize } from '../src/gtm/audit.js';

const metaTag = (name: string, html: string, consentStatus = 'NEEDED') => ({
  name,
  type: 'html',
  consentSettings: { consentStatus },
  parameter: [{ key: 'html', value: html }],
});

const ga4Event = (name: string, eventName: string) => ({
  name,
  type: 'gaawe',
  parameter: [{ key: 'eventName', value: eventName }],
});

const consentVar = { name: 'DLV - consent_marketing', type: 'v' };

describe('metaEventsOf', () => {
  it('extracts track and trackCustom calls', () => {
    const tag = metaTag(
      'Meta',
      "fbq('track', 'Lead'); fbq('trackCustom', 'FooBar');",
    );
    expect(metaEventsOf(tag)).toEqual([
      { method: 'track', event: 'Lead' },
      { method: 'trackCustom', event: 'FooBar' },
    ]);
  });

  it('returns nothing for non-html tags', () => {
    expect(metaEventsOf({ name: 'GA4', type: 'googtag' })).toEqual([]);
  });
});

describe('consent-gating check', () => {
  it('flags a marketing tag left NOT_NEEDED when consent infra exists', () => {
    const findings = auditContainer({
      tags: [
        metaTag('Meta Pixel - Base', "fbq('track','PageView')", 'NOT_NEEDED'),
      ],
      triggers: [],
      variables: [consentVar],
      builtInVariables: [],
    });
    const f = findings.find((x) => x.check === 'consent-gating');
    expect(f?.severity).toBe('error');
  });

  it('does not flag when consent mode is not in use at all', () => {
    const findings = auditContainer({
      tags: [
        metaTag('Meta Pixel - Base', "fbq('track','PageView')", 'NOT_NEEDED'),
      ],
      triggers: [],
      variables: [],
      builtInVariables: [],
    });
    expect(findings.some((x) => x.check === 'consent-gating')).toBe(false);
  });
});

describe('consent-consistency check', () => {
  it('flags mixed consent statuses across Meta tags', () => {
    const findings = auditContainer({
      tags: [
        metaTag('Meta Pixel - Base', "fbq('track','PageView')", 'NEEDED'),
        metaTag('Meta Pixel - Lead', "fbq('track','Lead')", 'NOT_NEEDED'),
      ],
      triggers: [],
      variables: [consentVar],
      builtInVariables: [],
    });
    expect(findings.some((x) => x.check === 'consent-consistency')).toBe(true);
  });
});

describe('event-parity check', () => {
  it('flags a Meta conversion with no GA4 counterpart', () => {
    const findings = auditContainer({
      tags: [
        metaTag('Meta Pixel - Base', "fbq('track','PageView')"),
        metaTag('Meta Pixel - Lead', "fbq('track','Lead')"),
        ga4Event('GA4 - page_view', 'page_view'),
      ],
      triggers: [],
      variables: [consentVar],
      builtInVariables: [],
    });
    const f = findings.find((x) => x.check === 'event-parity');
    expect(f?.entity).toBe('Lead');
  });

  it('is satisfied when GA4 has a matching event (case-insensitive)', () => {
    const findings = auditContainer({
      tags: [
        metaTag('Meta Pixel - Lead', "fbq('track','Lead')"),
        ga4Event('GA4 - lead', 'lead'),
      ],
      triggers: [],
      variables: [consentVar],
      builtInVariables: [],
    });
    expect(findings.some((x) => x.check === 'event-parity')).toBe(false);
  });
});

describe('meta-standard-event check', () => {
  it('flags fbq track of a non-standard event', () => {
    const findings = auditContainer({
      tags: [metaTag('Meta Pixel - X', "fbq('track','BookNow')")],
      triggers: [],
      variables: [],
      builtInVariables: [],
    });
    expect(findings.some((x) => x.check === 'meta-standard-event')).toBe(true);
  });

  it('accepts standard events', () => {
    const findings = auditContainer({
      tags: [metaTag('Meta Pixel - X', "fbq('track','Purchase')")],
      triggers: [],
      variables: [],
      builtInVariables: [],
    });
    expect(findings.some((x) => x.check === 'meta-standard-event')).toBe(false);
  });
});

describe('summarize', () => {
  it('counts by severity', () => {
    expect(
      summarize([
        { check: 'a', severity: 'error', message: '' },
        { check: 'b', severity: 'warning', message: '' },
        { check: 'c', severity: 'warning', message: '' },
      ]),
    ).toEqual({ error: 1, warning: 2, info: 0 });
  });
});
