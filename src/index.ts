import { Command } from 'commander';
import { getTagManager } from './client.js';
import { CliError, describeApiError } from './errors.js';
import { listAccounts } from './commands/accounts.js';
import { dumpAccount } from './commands/dump.js';
import { pushContainer } from './commands/push.js';

const VERSION = '0.1.0';

function printJson(value: unknown): void {
  process.stdout.write(JSON.stringify(value, null, 2) + '\n');
}

const program = new Command();

program
  .name('gtm-cli')
  .description(
    'List accounts, audit-dump live container config, and push a GTM export ' +
      'JSON into a real container via the Tag Manager API v2 (OAuth).',
  )
  .version(VERSION, '-v, --version', 'output the version number');

program
  .command('accounts')
  .description('list the GTM accounts you can access (read-only)')
  .action(async () => {
    const tm = await getTagManager();
    printJson(await listAccounts(tm));
  });

program
  .command('dump')
  .description("read-only audit dump of an account's live container config")
  .requiredOption(
    '-a, --account <idOrName>',
    'account id, exact name, or name substring',
  )
  .action(async (opts: { account: string }) => {
    const tm = await getTagManager();
    printJson(await dumpAccount(tm, opts.account));
  });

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
