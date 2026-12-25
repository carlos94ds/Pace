import { LANGUAGES } from '@pace/shared';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Tree = { [key: string]: string | Tree };

const NAMESPACES = ['common', 'privacy'];

function keys(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([k, v]) =>
    typeof v === 'string' ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`),
  );
}

function load(lng: string, ns: string): Tree {
  return JSON.parse(readFileSync(new URL(`../locales/${lng}/${ns}.json`, import.meta.url), 'utf8'));
}

describe.each(NAMESPACES)('translations: %s', (ns) => {
  const reference = keys(load('en', ns)).sort();

  it.each(LANGUAGES)('%s has exactly the same keys as English', (lng) => {
    expect(keys(load(lng, ns)).sort()).toEqual(reference);
  });
});
