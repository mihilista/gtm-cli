import type { TagManager } from '../client.js';
import { fail } from '../errors.js';
import { resolveAccount } from './accounts.js';
import { resolveContainer } from './containers.js';

export interface PublishOptions {
  account: string;
  container: string;
  version: string;
  confirm: boolean;
}

export interface PublishSummary {
  ok: true;
  published: true;
  account: string | null | undefined;
  container: string | null | undefined;
  version: {
    containerVersionId: string | null | undefined;
    name: string | null | undefined;
  };
}

/**
 * Publish an existing container version LIVE. This is the one mutating command
 * that affects production traffic, so it refuses to run without --confirm.
 */
export async function publishVersion(
  tm: TagManager,
  opts: PublishOptions,
): Promise<PublishSummary> {
  if (!opts.confirm) {
    fail(
      'Refusing to publish without --confirm.\n' +
        `This makes version ${opts.version} of container "${opts.container}" LIVE ` +
        'and changes what fires on the real site.\n' +
        'Re-run with --confirm once you have reviewed it in Preview.',
    );
  }

  const account = await resolveAccount(tm, opts.account);
  if (!account.path) fail('Resolved account has no path.');
  const container = await resolveContainer(tm, account.path, opts.container);
  if (!container.path) fail('Resolved container has no path.');

  // versions.publish requires `path` (NOT `parent`): {+path}:publish.
  const res = await tm.accounts.containers.versions.publish({
    path: `${container.path}/versions/${opts.version}`,
  });
  if (res.data.compilerError) {
    fail(
      'Version compiled with errors and was not published. Review it in the GTM UI.',
    );
  }
  const version = res.data.containerVersion;

  return {
    ok: true,
    published: true,
    account: account.name,
    container: container.publicId,
    version: {
      containerVersionId: version?.containerVersionId,
      name: version?.name,
    },
  };
}
