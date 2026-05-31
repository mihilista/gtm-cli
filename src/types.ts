/**
 * Minimal structural types for the bits of a GTM container export JSON we read.
 * The export is much richer than this; index signatures let unknown fields pass
 * through `pick()` untouched without forcing us to model the entire schema.
 */

export interface GtmBuiltInVariable {
  type: string;
  name?: string;
}

export interface GtmVariable {
  name: string;
  type: string;
  [key: string]: unknown;
}

export interface GtmTrigger {
  /** Placeholder id in the export; the API assigns the real one on create. */
  triggerId?: string;
  name: string;
  type: string;
  [key: string]: unknown;
}

export interface GtmTag {
  name: string;
  type: string;
  firingTriggerId?: string[];
  blockingTriggerId?: string[];
  [key: string]: unknown;
}

export interface GtmContainer {
  name?: string;
  usageContext?: string[];
}

export interface GtmContainerVersion {
  container?: GtmContainer;
  tag?: GtmTag[];
  trigger?: GtmTrigger[];
  variable?: GtmVariable[];
  builtInVariable?: GtmBuiltInVariable[];
}

export interface GtmExport {
  containerVersion?: GtmContainerVersion;
}
