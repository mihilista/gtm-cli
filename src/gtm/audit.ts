/**
 * Pure best-practice checks over a container's entities. Designed to be
 * conservative (few false positives) and grounded in the GTM setups this tool
 * produces: GA4 + Meta Pixel with GDPR consent mode. Each check returns zero or
 * more findings; the command layer aggregates and sets the exit code.
 */

export type Severity = 'error' | 'warning' | 'info';

export interface Finding {
  check: string;
  severity: Severity;
  message: string;
  entity?: string;
}

export interface AuditInput {
  tags: Array<Record<string, unknown>>;
  triggers: Array<Record<string, unknown>>;
  variables: Array<Record<string, unknown>>;
  builtInVariables: Array<Record<string, unknown>>;
}

/** Meta (Facebook) Pixel standard events. Anything else should be trackCustom. */
export const META_STANDARD_EVENTS = new Set([
  'PageView',
  'ViewContent',
  'Search',
  'AddToCart',
  'AddToWishlist',
  'InitiateCheckout',
  'AddPaymentInfo',
  'Purchase',
  'Lead',
  'CompleteRegistration',
  'Contact',
  'CustomizeProduct',
  'Donate',
  'FindLocation',
  'Schedule',
  'StartTrial',
  'SubmitApplication',
  'Subscribe',
]);

/** Conversion-intent events worth keeping at parity across GA4 and Meta. */
const CONVERSION_EVENTS = new Set([
  'Lead',
  'Contact',
  'CompleteRegistration',
  'Purchase',
  'Schedule',
  'SubmitApplication',
  'Subscribe',
  'InitiateCheckout',
]);

type Tag = Record<string, unknown>;

interface ParamLike {
  key?: string;
  value?: string;
}

function getParam(tag: Tag, key: string): string | undefined {
  const params = tag.parameter as ParamLike[] | undefined;
  return params?.find((p) => p.key === key)?.value;
}

function tagName(tag: Tag): string {
  return (tag.name as string) ?? '(unnamed tag)';
}

/** Normalized for comparison: live API returns camelCase, export JSON uppercase. */
function consentStatus(tag: Tag): string {
  return rawConsentStatus(tag).toUpperCase().replace(/_/g, '');
}

/** Original consentStatus string for display (or "unset"). */
function rawConsentStatus(tag: Tag): string {
  const cs = tag.consentSettings as { consentStatus?: string } | undefined;
  return cs?.consentStatus ?? 'unset';
}

function tagHtml(tag: Tag): string {
  return tag.type === 'html' ? (getParam(tag, 'html') ?? '') : '';
}

function isMetaPixel(tag: Tag): boolean {
  return /fbq\s*\(/.test(tagHtml(tag));
}

const GOOGLE_ADS_TYPES = new Set(['gclidw', 'awct', 'sp', 'flc']);
function isGoogleAds(tag: Tag): boolean {
  return GOOGLE_ADS_TYPES.has(tag.type as string);
}

function isMarketingTag(tag: Tag): boolean {
  return isMetaPixel(tag) || isGoogleAds(tag);
}

/** Extract `fbq('track'|'trackCustom', 'Event')` calls from a Meta tag's HTML. */
export function metaEventsOf(
  tag: Tag,
): Array<{ method: string; event: string }> {
  const html = tagHtml(tag);
  const out: Array<{ method: string; event: string }> = [];
  const re = /fbq\s*\(\s*['"](track|trackCustom)['"]\s*,\s*['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    out.push({ method: m[1] as string, event: m[2] as string });
  }
  return out;
}

/** GA4 event name from a GA4 event tag (type `gaawe`). */
function ga4EventOf(tag: Tag): string | undefined {
  if (tag.type !== 'gaawe') return undefined;
  return getParam(tag, 'eventName');
}

/** Heuristic: is consent mode in play anywhere in this container? */
function hasConsentInfra(input: AuditInput): boolean {
  const consentRe = /consent/i;
  if (input.tags.some((t) => consentStatus(t) === 'NEEDED')) return true;
  if (input.variables.some((v) => consentRe.test((v.name as string) ?? '')))
    return true;
  if (input.triggers.some((t) => consentRe.test((t.name as string) ?? '')))
    return true;
  return false;
}

// ----------------------------------------------------------------- checks

function checkConsentGating(input: AuditInput): Finding[] {
  if (!hasConsentInfra(input)) return [];
  const findings: Finding[] = [];
  for (const tag of input.tags) {
    if (isMarketingTag(tag) && consentStatus(tag) !== 'NEEDED') {
      findings.push({
        check: 'consent-gating',
        severity: 'error',
        entity: tagName(tag),
        message: `Marketing tag is not gated on consent (consentStatus=${rawConsentStatus(tag)}). Set it to NEEDED with the relevant ad_* consent types.`,
      });
    }
  }
  return findings;
}

function checkConsentConsistency(input: AuditInput): Finding[] {
  const findings: Finding[] = [];
  const groups: Array<{ label: string; pred: (t: Tag) => boolean }> = [
    { label: 'Meta Pixel', pred: isMetaPixel },
    { label: 'Google Ads', pred: isGoogleAds },
  ];
  for (const { label, pred } of groups) {
    const group = input.tags.filter(pred);
    const normalized = new Set(group.map((t) => consentStatus(t)));
    if (group.length > 1 && normalized.size > 1) {
      const shown = [...new Set(group.map((t) => rawConsentStatus(t)))];
      findings.push({
        check: 'consent-consistency',
        severity: 'warning',
        message: `${label} tags have inconsistent consentSettings (${shown.join(', ')}). They should be uniform.`,
      });
    }
  }
  return findings;
}

function checkEventParity(input: AuditInput): Finding[] {
  const findings: Finding[] = [];
  const metaEvents = new Set<string>();
  for (const tag of input.tags) {
    for (const { event } of metaEventsOf(tag)) metaEvents.add(event);
  }
  const ga4Events = new Set<string>();
  for (const tag of input.tags) {
    const e = ga4EventOf(tag);
    if (e) ga4Events.add(e.toLowerCase());
  }
  // Only bother when both vendors are actually present.
  const hasMeta = input.tags.some(isMetaPixel);
  const hasGa4 = input.tags.some(
    (t) => t.type === 'gaawe' || t.type === 'googtag',
  );
  if (!hasMeta || !hasGa4) return findings;

  for (const event of metaEvents) {
    if (!CONVERSION_EVENTS.has(event)) continue;
    if (!ga4Events.has(event.toLowerCase())) {
      findings.push({
        check: 'event-parity',
        severity: 'warning',
        entity: event,
        message: `Conversion "${event}" is tracked in Meta but has no matching GA4 event tag.`,
      });
    }
  }
  return findings;
}

function checkMetaStandardEvents(input: AuditInput): Finding[] {
  const findings: Finding[] = [];
  for (const tag of input.tags) {
    for (const { method, event } of metaEventsOf(tag)) {
      if (method === 'track' && !META_STANDARD_EVENTS.has(event)) {
        findings.push({
          check: 'meta-standard-event',
          severity: 'warning',
          entity: tagName(tag),
          message: `fbq('track', '${event}') uses a non-standard event name. Use a standard event or fbq('trackCustom', ...).`,
        });
      }
    }
  }
  return findings;
}

function checkNamingConvention(input: AuditInput): Finding[] {
  // Convention used by this tool: "<PREFIX> - <rest>" (e.g. "GA4 - Base",
  // "DLV - consent_marketing", "CE - Lead"). Only flag the minority when a
  // clear majority of a type already follows it, to avoid noise.
  const findings: Finding[] = [];
  const sep = / - /;
  const groups: Array<{ label: string; items: Tag[] }> = [
    { label: 'variable', items: input.variables },
    { label: 'trigger', items: input.triggers },
  ];
  for (const { label, items } of groups) {
    if (items.length < 3) continue;
    const named = items.filter((i) => sep.test((i.name as string) ?? ''));
    if (named.length / items.length < 0.6) continue; // no dominant convention
    for (const item of items) {
      const name = (item.name as string) ?? '';
      if (!sep.test(name)) {
        findings.push({
          check: 'naming-convention',
          severity: 'info',
          entity: name || `(unnamed ${label})`,
          message: `${label} "${name}" does not follow the "<PREFIX> - <name>" convention used by its siblings.`,
        });
      }
    }
  }
  return findings;
}

const CHECKS = [
  checkConsentGating,
  checkConsentConsistency,
  checkEventParity,
  checkMetaStandardEvents,
  checkNamingConvention,
];

export function auditContainer(input: AuditInput): Finding[] {
  return CHECKS.flatMap((check) => check(input));
}

export function summarize(findings: Finding[]): Record<Severity, number> {
  return {
    error: findings.filter((f) => f.severity === 'error').length,
    warning: findings.filter((f) => f.severity === 'warning').length,
    info: findings.filter((f) => f.severity === 'info').length,
  };
}
