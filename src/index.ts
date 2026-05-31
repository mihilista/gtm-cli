import { Command } from 'commander';
import { getTagManager } from './client.js';
import { CliError, describeApiError } from './errors.js';
import { listAccounts } from './commands/accounts.js';
import { dumpAccount } from './commands/dump.js';
import { listContainers } from './commands/containers.js';
import { pushContainer } from './commands/push.js';
import { exportContainer } from './commands/export.js';
import { diffContainer } from './commands/diff.js';
import { auditAccount } from './commands/audit.js';
import { publishVersion } from './commands/publish.js';
import { login, logout, whoami } from './commands/auth.js';

const VERSION = '0.2.0';

function printJson(value: unknown): void {
  process.stdout.write(JSON.stringify(value, null, 2) + '\n');
}

const program = new Command();

program
  .name('gtm-cli')
  .description(
    'A small CLI for Google Tag Manager: list/audit/export container config ' +
      'and push or publish via the Tag Manager API v2 (OAuth).',
  )
  .version(VERSION, '-v, --version', 'output the version number');

// ---------------------------------------------------------------- read-only

program
  .command('accounts')
  .description('list the GTM accounts you can access (read-only)')
  .action(async () => {
    const tm = await getTagManager();
    printJson(await listAccounts(tm));
  });

program
  .command('containers')
  .description('list the containers under an account (read-only)')
  .requiredOption('-a, --account <idOrName>', 'account id, name, or substring')
  .action(async (opts: { account: string }) => {
    const tm = await getTagManager();
    printJson(await listContainers(tm, opts.account));
  });

program
  .command('dump')
  .description("read-only audit dump of an account's live container config")
  .requiredOption('-a, --account <idOrName>', 'account id, name, or substring')
  .action(async (opts: { account: string }) => {
    const tm = await getTagManager();
    printJson(await dumpAccount(tm, opts.account));
  });

program
  .command('export')
  .description('reconstruct a container as GTM export JSON (backup/round-trip)')
  .requiredOption('-a, --account <idOrName>', 'account id, name, or substring')
  .requiredOption(
    '-c, --container <idOrName>',
    'container public id (GTM-XXXX), id, name, or substring',
  )
  .option(
    '-r, --ref <ref>',
    'live (default), workspace, or a version id',
    'live',
  )
  .action(async (opts: { account: string; container: string; ref: string }) => {
    const tm = await getTagManager();
    const now = new Date().toISOString();
    printJson(
      await exportContainer(
        tm,
        { account: opts.account, container: opts.container, ref: opts.ref },
        now,
      ),
    );
  });

program
  .command('diff')
  .description(
    'diff a container between two refs (live/workspace/version/file)',
  )
  .requiredOption('-a, --account <idOrName>', 'account id, name, or substring')
  .requiredOption(
    '-c, --container <idOrName>',
    'container public id, id, or name',
  )
  .option(
    '--from <ref>',
    'base ref: live (default), workspace, <versionId>, file:<path>',
  )
  .option(
    '--to <ref>',
    'target ref: workspace (default), live, <versionId>, file:<path>',
  )
  .option('--exit-code', 'exit 1 if there are any differences', false)
  .action(
    async (opts: {
      account: string;
      container: string;
      from?: string;
      to?: string;
      exitCode: boolean;
    }) => {
      const tm = await getTagManager();
      const result = await diffContainer(tm, {
        account: opts.account,
        container: opts.container,
        from: opts.from,
        to: opts.to,
      });
      printJson(result);
      if (opts.exitCode && result.diff.hasChanges) process.exit(1);
    },
  );

program
  .command('audit')
  .description('run best-practice checks across an account (read-only)')
  .requiredOption('-a, --account <idOrName>', 'account id, name, or substring')
  .option('--strict', 'fail (exit 1) on warnings too, not just errors', false)
  .action(async (opts: { account: string; strict: boolean }) => {
    const tm = await getTagManager();
    const result = await auditAccount(tm, {
      account: opts.account,
      strict: opts.strict,
    });
    printJson(result);
    if (!result.ok) process.exit(1);
  });

// ---------------------------------------------------------------- mutating

program
  .command('push')
  .description(
    'create a container from a GTM export JSON and cut an unpublished version',
  )
  .requiredOption('-f, --file <path>', 'path to the GTM export JSON')
  .requiredOption(
    '-a, --account <id>',
    'account id to create the container under (run `accounts` to list)',
  )
  .option(
    '-n, --container-name <name>',
    'override the container name (defaults to the name in the JSON)',
  )
  .option('-V, --version-name <name>', 'name for the created container version')
  .action(
    async (opts: {
      file: string;
      account: string;
      containerName?: string;
      versionName?: string;
    }) => {
      const tm = await getTagManager();
      printJson(
        await pushContainer(tm, {
          file: opts.file,
          account: opts.account,
          containerName: opts.containerName,
          versionName: opts.versionName,
        }),
      );
    },
  );

program
  .command('publish')
  .description('publish a container version LIVE (requires --confirm)')
  .requiredOption('-a, --account <idOrName>', 'account id, name, or substring')
  .requiredOption(
    '-c, --container <idOrName>',
    'container public id, id, or name',
  )
  .requiredOption('--version-id <id>', 'container version id to publish')
  .option(
    '--confirm',
    'actually publish (this affects production traffic)',
    false,
  )
  .action(
    async (opts: {
      account: string;
      container: string;
      versionId: string;
      confirm: boolean;
    }) => {
      const tm = await getTagManager();
      printJson(
        await publishVersion(tm, {
          account: opts.account,
          container: opts.container,
          version: opts.versionId,
          confirm: opts.confirm,
        }),
      );
    },
  );

// ---------------------------------------------------------------- auth

program
  .command('login')
  .description('run a fresh OAuth consent flow and cache the token')
  .action(async () => {
    printJson(await login());
  });

program
  .command('logout')
  .description('delete cached token(s) so the next command re-authenticates')
  .action(async () => {
    printJson(await logout());
  });

program
  .command('whoami')
  .description('show which cached token is in use and what it can reach')
  .action(async () => {
    printJson(await whoami());
  });

async function main(): Promise<void> {
  await program.parseAsync(process.argv);
}

main().catch((err: unknown) => {
  if (err instanceof CliError) {
    process.stderr.write(`\n✗ ${err.message}\n\n`);
  } else {
    process.stderr.write(
      `\n✗ Tag Manager API error: ${describeApiError(err)}\n\n`,
    );
  }
  process.exit(1);
});
