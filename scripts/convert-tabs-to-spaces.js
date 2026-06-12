#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import { glob } from 'glob';
import ignore from 'ignore';

/**
 * Parse command line arguments
 */
function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    dryRun: false,
    spaces: 2,
    verbose: false,
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.json', '.yaml', '.yml', '.css', '.scss', '.md'],
    root: process.cwd()
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--verbose') {
      options.verbose = true;
    } else if (arg === '--spaces' && args[i + 1]) {
      options.spaces = parseInt(args[i + 1], 10);
      i++;
    } else if (arg === '--extensions' && args[i + 1]) {
      options.extensions = args[i + 1].split(',').map(ext => ext.trim());
      i++;
    } else if (arg === '--root' && args[i + 1]) {
      options.root = args[i + 1];
      i++;
    }
  }

  return options;
}

/**
 * Load .gitignore rules
 */
function loadGitignore(root) {
  const gitignorePath = path.join(root, '.gitignore');

  if (!fs.existsSync(gitignorePath)) {
    return ignore();
  }

  const gitignoreContent = fs.readFileSync(gitignorePath, 'utf-8');
  return ignore().add(gitignoreContent);
}

/**
 * Collect files to process
 */
async function collectFiles(options, ig) {
  const files = [];

  // Create glob pattern for all target extensions
  const patterns = options.extensions.map(ext => `**/*${ext}`);

  const matchedFiles = await glob(patterns, {
    cwd: options.root,
    absolute: true,
    dot: false,
    nodir: true
  });

  // Filter out gitignored files
  for (const file of matchedFiles) {
    const relativePath = path.relative(options.root, file);
    if (!ig.ignores(relativePath)) {
      files.push(file);
    }
  }

  return files;
}

/**
 * Convert tabs to spaces in file content
 */
function convertTabsToSpaces(content, spaces) {
  const spaceStr = ' '.repeat(spaces);
  return content.replace(/\t/g, spaceStr);
}

/**
 * Count tab characters in content
 */
function countTabs(content) {
  return (content.match(/\t/g) || []).length;
}

/**
 * Process a single file
 */
function processFile(filePath, options, stats) {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const tabCount = countTabs(content);

    if (tabCount === 0) {
      if (options.verbose) {
        console.log(`  ✓ ${path.relative(options.root, filePath)}: no tabs`);
      }
      return;
    }

    const converted = convertTabsToSpaces(content, options.spaces);

    stats.filesWithTabs++;
    stats.totalTabs += tabCount;

    if (options.dryRun) {
      stats.filesChanged++;
      if (options.verbose) {
        console.log(`  • ${path.relative(options.root, filePath)}: ${tabCount} tabs → spaces (dry-run)`);
      }
    } else {
      fs.writeFileSync(filePath, converted, 'utf-8');
      stats.filesChanged++;
      if (options.verbose) {
        console.log(`  ✓ ${path.relative(options.root, filePath)}: ${tabCount} tabs → spaces`);
      }
    }
  } catch (error) {
    stats.errors++;
    console.error(`  ✗ Error processing ${path.relative(options.root, filePath)}: ${error.message}`);
  }
}

/**
 * Main execution
 */
async function main() {
  const options = parseArgs();

  console.log('Tab to Space Conversion Script');
  console.log('================================\n');
  console.log(`Options:`);
  console.log(`  Root directory: ${options.root}`);
  console.log(`  Spaces per tab: ${options.spaces}`);
  console.log(`  Extensions: ${options.extensions.join(', ')}`);
  console.log(`  Mode: ${options.dryRun ? 'DRY-RUN' : 'WRITE'}`);
  console.log('');

  // Load .gitignore
  const ig = loadGitignore(options.root);
  console.log(`Loaded .gitignore rules\n`);

  // Collect files
  console.log('Scanning files...');
  const files = await collectFiles(options, ig);
  console.log(`Found ${files.length} files to process\n`);

  // Process files
  const stats = {
    totalFiles: files.length,
    filesWithTabs: 0,
    filesChanged: 0,
    totalTabs: 0,
    errors: 0
  };

  console.log('Processing files:');
  for (const file of files) {
    processFile(file, options, stats);
  }

  // Print summary
  console.log('\n================================');
  console.log('Summary:');
  console.log(`  Total files scanned: ${stats.totalFiles}`);
  console.log(`  Files with tabs: ${stats.filesWithTabs}`);
  console.log(`  Files changed: ${stats.filesChanged}`);
  console.log(`  Total tabs converted: ${stats.totalTabs}`);
  if (stats.errors > 0) {
    console.log(`  Errors: ${stats.errors}`);
  }
  console.log('================================\n');

  if (options.dryRun) {
    console.log('DRY-RUN MODE: No files were modified.');
    console.log('Run without --dry-run to apply changes.\n');
  } else {
    console.log('Conversion complete!');
  }

  // Exit with error code if there were errors
  process.exit(stats.errors > 0 ? 1 : 0);
}

// Run main function
main().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});